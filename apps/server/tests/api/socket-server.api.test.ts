import { once } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';

import { skillSchema, threadSchema } from '@cortex/protocol';

import { BUILT_IN_AGENT_ID } from '../../src/agent/agent.constants.ts';
import { turnEnded } from '../utils/fake-harness.ts';
import { TestClient } from '../utils/test-client.ts';
import { seedThread } from '../utils/test-db.ts';
import { type TestServer, startTestServer } from '../utils/test-server.ts';

describe('socket-server', () => {
  let server: TestServer;
  beforeEach(async () => {
    server = await startTestServer();
  });
  afterEach(() => server.close());

  it('puts a thread with the agent its first message chooses, and refuses another one after', async () => {
    // Arrange
    const { id: threadId } = seedThread(server.daos);
    const client = await TestClient.connect(server.wsUrl);

    // Act
    client.send({ type: 'subscribe', threadId });
    client.send({ type: 'send', threadId, content: 'one', agentId: BUILT_IN_AGENT_ID.codex });
    await vi.waitFor(() => {
      expect(server.agents).toHaveLength(1);
    });
    server.agents[0]?.emit(turnEnded());
    await vi.waitFor(() => {
      expect(client.ofType('turn_ended')).toHaveLength(1);
    });
    const refused = client.send({ type: 'send', threadId, content: 'two', agentId: BUILT_IN_AGENT_ID.claude });
    client.send({ type: 'send', threadId, content: 'three', agentId: BUILT_IN_AGENT_ID.codex });
    await vi.waitFor(() => {
      expect(server.agents[0]?.sent).toEqual(['one', 'three']);
    });

    // Assert
    expect(server.agents.map(({ harness }) => harness)).toEqual(['codex']);
    expect(server.daos.threadDao.get({ id: threadId })?.harness).toBe('codex');
    expect(client.ofType('command_rejected')).toEqual([
      {
        type: 'command_rejected',
        threadId,
        commandId: refused,
        reason: 'This thread is with Codex, which cannot change once something has been said in it.'
      }
    ]);
    expect(client.ofType('threads_changed').length).toBeGreaterThan(0);
  });

  it('sends a turn to every client on the thread, and what was said to one that joins later', async () => {
    // Arrange
    const { id: threadId } = seedThread(server.daos);
    const [sender, watcher] = await Promise.all([TestClient.connect(server.wsUrl), TestClient.connect(server.wsUrl)]);
    watcher.send({ type: 'subscribe', threadId });
    await vi.waitFor(() => {
      expect(watcher.ofType('subscribed')).toHaveLength(1);
    });

    // Act
    sender.send({ type: 'subscribe', threadId });
    sender.send({ type: 'send', threadId, content: 'list files' });
    await vi.waitFor(() => {
      expect(server.agents).toHaveLength(1);
    });
    server.agents[0]?.emit(
      { type: 'tool_started', toolUseId: 't1', toolName: 'bash', nativeToolName: 'Bash', toolInput: { command: 'ls' } },
      { type: 'text', text: 'None.' },
      turnEnded()
    );

    // Assert
    for (const client of [sender, watcher]) {
      await vi.waitFor(() => {
        expect(client.ofType('turn_ended')).toEqual([
          {
            type: 'turn_ended',
            threadId,
            outcome: 'completed',
            durationMs: 1000,
            inputTokens: 1200,
            cachedInputTokens: 900,
            cacheWriteInputTokens: 200,
            outputTokens: 30,
            seq: 4
          }
        ]);
      });
      const types = client.events.map(({ type }) => type).filter((type) => type !== 'threads_changed');
      expect(types.slice(-5)).toEqual(['message_added', 'turn_started', 'tool_started', 'message_added', 'turn_ended']);
    }
    const late = await TestClient.connect(server.wsUrl);
    late.send({ type: 'subscribe', threadId });
    await vi.waitFor(() => {
      expect(late.ofType('subscribed')[0]).toMatchObject({
        messages: [
          { role: 'user', seq: 1 },
          { role: 'assistant', seq: 3 }
        ],
        turns: [{ outcome: 'completed', outputTokens: 30, seq: 4 }],
        toolCalls: [{ toolName: 'bash', toolInput: { command: 'ls' }, status: 'running', seq: 2 }]
      });
    });
  });

  it('stops sending a thread to a client that opened another', async () => {
    // Arrange
    const first = seedThread(server.daos);
    const second = seedThread(server.daos);
    const client = await TestClient.connect(server.wsUrl);
    client.send({ type: 'subscribe', threadId: first.id });
    client.send({ type: 'send', threadId: first.id, content: 'hi' });
    client.send({ type: 'subscribe', threadId: second.id });
    await vi.waitFor(() => {
      expect(client.ofType('subscribed')).toHaveLength(2);
    });

    // Act
    server.agents[0]?.emit({ type: 'text', text: 'late answer' });
    await vi.waitFor(() => {
      expect(server.daos.threadMessageDao.listByThread({ threadId: first.id })).toHaveLength(2);
    });
    client.send({ type: 'subscribe', threadId: second.id });
    await vi.waitFor(() => {
      expect(client.ofType('subscribed')).toHaveLength(3);
    });

    // Assert
    expect(client.ofType('message_added').map(({ message }) => message.role)).toEqual(['user']);
  });

  it('interrupts the agent when a client asks to stop, once its turn has begun', async () => {
    // Arrange
    const { id: threadId } = seedThread(server.daos);
    const client = await TestClient.connect(server.wsUrl);

    // Act
    client.send({ type: 'subscribe', threadId });
    client.send({ type: 'send', threadId, content: 'hi' });
    client.send({ type: 'stop', threadId });
    await vi.waitFor(() => {
      expect(server.agents).toHaveLength(1);
    });
    const interruptsBefore = server.agents[0]?.interrupts;
    server.agents[0]?.emit({ type: 'turn_started' });

    // Assert
    expect(interruptsBefore).toBe(0);
    await vi.waitFor(() => {
      expect(server.agents[0]?.interrupts).toBe(1);
    });
  });

  it('has a turn that ends while nobody looks wait to be seen, until a client looks', async () => {
    // Arrange
    const { id: threadId } = seedThread(server.daos);
    const client = await TestClient.connect(server.wsUrl);
    const status = async () => threadSchema.array().parse(await (await fetch(`${server.baseUrl}/api/threads`)).json())[0]?.status;
    const finishTurn = async (count: number) => {
      client.send({ type: 'send', threadId, content: 'hi' });
      await vi.waitFor(() => {
        expect(server.agents[0]?.sent).toHaveLength(count);
      });
      server.agents[0]?.emit(turnEnded());
      await vi.waitFor(() => {
        expect(client.ofType('turn_ended')).toHaveLength(count);
      });
    };

    // Act and assert
    client.send({ type: 'subscribe', threadId, isLooking: false });
    await finishTurn(1);
    expect(await status()).toBe('finished');

    client.send({ type: 'look', threadId, isLooking: true });
    await vi.waitFor(async () => {
      expect(await status()).toBe('waiting');
    });
    await finishTurn(2);
    expect(await status()).toBe('waiting');
  });

  it('stops the agent when its thread is deleted mid-turn, and tells the clients on it', async () => {
    // Arrange
    const { id: threadId } = seedThread(server.daos);
    const client = await TestClient.connect(server.wsUrl);
    client.send({ type: 'subscribe', threadId });
    client.send({ type: 'send', threadId, content: 'hi' });
    await vi.waitFor(() => {
      expect(server.agents).toHaveLength(1);
    });

    // Act
    await fetch(`${server.baseUrl}/api/threads/${threadId}`, { method: 'DELETE' });

    // Assert
    expect(server.agents[0]?.isClosed).toBe(true);
    await vi.waitFor(() => {
      expect(client.ofType('thread_deleted')).toEqual([{ type: 'thread_deleted', threadId }]);
    });
  });

  it('tells every client when a thread is created, works, waits again and is deleted', async () => {
    // Arrange
    const [client, other] = await Promise.all([TestClient.connect(server.wsUrl), TestClient.connect(server.wsUrl)]);
    const changes = (count: number) =>
      vi.waitFor(() => {
        expect(other.events.map(({ type }) => type)).toEqual(['connected', ...Array<string>(count).fill('threads_changed')]);
      });
    const list = async () => threadSchema.array().parse(await (await fetch(`${server.baseUrl}/api/threads`)).json());

    // Act
    const created = threadSchema.parse(await (await fetch(`${server.baseUrl}/api/threads`, { method: 'POST' })).json());
    await changes(1);
    client.send({ type: 'subscribe', threadId: created.id });
    client.send({ type: 'send', threadId: created.id, content: 'hi' });
    await changes(2);
    const working = await list();
    server.agents[0]?.emit(turnEnded());
    await changes(3);
    const waiting = await list();
    await fetch(`${server.baseUrl}/api/threads/${created.id}`, { method: 'DELETE' });
    await changes(4);

    // Assert
    expect(created.status).toBe('waiting');
    expect(working).toMatchObject([{ id: created.id, title: 'hi', status: 'working' }]);
    expect(waiting).toMatchObject([{ id: created.id, status: 'waiting', usage: { outputTokens: 30 } }]);
  });

  it('gives back the id of a send with its message, whether it waits or not', async () => {
    // Arrange
    const { id: threadId } = seedThread(server.daos);
    const client = await TestClient.connect(server.wsUrl);

    // Act
    client.send({ type: 'subscribe', threadId });
    const first = client.send({ type: 'send', threadId, content: 'one' });
    await vi.waitFor(() => {
      expect(server.agents).toHaveLength(1);
    });
    const second = client.send({ type: 'send', threadId, content: 'two' });
    await vi.waitFor(() => {
      expect(client.ofType('message_queued')).toHaveLength(1);
    });
    server.agents[0]?.emit(turnEnded());

    // Assert
    await vi.waitFor(() => {
      expect(client.ofType('message_added').map(({ message }) => message.commandId)).toEqual([first, second]);
    });
    expect(client.ofType('message_queued')).toMatchObject([{ content: 'two', commandId: second }]);
  });

  it('has a message that waits go now, and takes another out of the queue, for every client on the thread', async () => {
    // Arrange
    const { id: threadId } = seedThread(server.daos);
    const [client, other] = await Promise.all([TestClient.connect(server.wsUrl), TestClient.connect(server.wsUrl)]);
    client.send({ type: 'subscribe', threadId });
    other.send({ type: 'subscribe', threadId });
    await vi.waitFor(() => {
      expect(other.ofType('subscribed')).toHaveLength(1);
    });
    client.send({ type: 'send', threadId, content: 'one' });
    await vi.waitFor(() => {
      expect(server.agents).toHaveLength(1);
    });
    server.agents[0]?.emit({ type: 'tool_started', toolUseId: 't1', toolName: 'bash', nativeToolName: 'Bash', toolInput: {} });
    const two = client.send({ type: 'send', threadId, content: 'two' });
    const three = client.send({ type: 'send', threadId, content: 'three' });
    await vi.waitFor(() => {
      expect(other.ofType('message_queued')).toHaveLength(2);
    });

    // Act
    client.send({ type: 'send_now', threadId, sendId: three });
    client.send({ type: 'unqueue', threadId, sendId: two });

    // Assert
    await vi.waitFor(() => {
      expect(other.ofType('queue_changed')).toEqual([{ type: 'queue_changed', threadId, queuedMessages: [] }]);
    });
    expect(server.agents[0]?.sent).toEqual(['one', 'three']);
    expect(other.ofType('message_added').map(({ message }) => message.commandId)).toContain(three);
    expect(client.ofType('command_rejected')).toEqual([]);
  });

  it('rewinds a thread for every client on it, and has a message take the place of the one it names', async () => {
    // Arrange
    const { id: threadId } = seedThread(server.daos);
    const [client, other] = await Promise.all([TestClient.connect(server.wsUrl), TestClient.connect(server.wsUrl)]);
    client.send({ type: 'subscribe', threadId });
    other.send({ type: 'subscribe', threadId });
    await vi.waitFor(() => {
      expect(other.ofType('subscribed')).toHaveLength(1);
    });
    for (const [index, content] of ['one', 'two'].entries()) {
      client.send({ type: 'send', threadId, content });
      await vi.waitFor(() => {
        expect(server.agents[0]?.sent).toHaveLength(index + 1);
      });
      server.agents[0]?.emit({ type: 'text', text: `Reply to ${content}` }, turnEnded());
      await vi.waitFor(() => {
        expect(other.ofType('turn_ended')).toHaveLength(index + 1);
      });
    }
    const [first, second] = client.ofType('message_added').filter(({ message }) => message.role === 'user');

    // Act
    client.send({ type: 'rewind', threadId, messageId: second?.message.id ?? '' });
    await vi.waitFor(() => {
      expect(other.ofType('subscribed')).toHaveLength(2);
    });
    client.send({ type: 'send', threadId, content: 'one, corrected', rewindTo: first?.message.id });

    // Assert
    await vi.waitFor(() => {
      expect(server.agents[1]?.sent).toEqual(['one, corrected']);
    });
    const told = other.ofType('subscribed').map(({ messages }) => messages.map(({ content }) => content));
    expect(told).toEqual([[], ['one', 'Reply to one'], []]);
    expect(server.daos.threadMessageDao.listByThread({ threadId }).map(({ content }) => content)).toEqual(['one, corrected']);
  });

  it('refuses to rewind while the agent works, a thread the client does not follow, and to a message that is gone', async () => {
    // Arrange
    const [followed, other] = [seedThread(server.daos), seedThread(server.daos)];
    const client = await TestClient.connect(server.wsUrl);
    client.send({ type: 'subscribe', threadId: followed.id });
    const messageId = crypto.randomUUID();

    // Act
    const elsewhere = client.send({ type: 'rewind', threadId: other.id, messageId });
    const gone = client.send({ type: 'rewind', threadId: followed.id, messageId });
    client.send({ type: 'send', threadId: followed.id, content: 'hi' });
    const working = client.send({ type: 'rewind', threadId: followed.id, messageId });

    // Assert
    await vi.waitFor(() => {
      expect(client.ofType('command_rejected')).toEqual([
        { type: 'command_rejected', threadId: other.id, commandId: elsewhere, reason: 'Open this thread before you send to it.' },
        { type: 'command_rejected', threadId: followed.id, commandId: gone, reason: 'That message is no longer in this thread.' },
        {
          type: 'command_rejected',
          threadId: followed.id,
          commandId: working,
          reason: 'The agent is working. Stop it, or wait for it, then rewind.'
        }
      ]);
    });
    expect(client.ofType('subscribed')).toHaveLength(1);
  });

  it('has the followed thread take the skills of its agent again, and tells every client that the list changed', async () => {
    // Arrange: the skill is the agent's only once the first turn is over.
    const { id: threadId } = seedThread(server.daos);
    const [client, other] = await Promise.all([TestClient.connect(server.wsUrl), TestClient.connect(server.wsUrl)]);
    client.send({ type: 'subscribe', threadId });
    client.send({ type: 'send', threadId, content: 'hi' });
    await vi.waitFor(() => {
      expect(server.agents[0]?.sent).toEqual(['hi']);
    });
    server.agents[0]?.emit(turnEnded());
    await vi.waitFor(() => {
      expect(client.ofType('turn_ended')).toHaveLength(1);
    });
    const request = async (method: string, path: string, body?: object) => {
      const headers = { 'Content-Type': 'application/json' };
      const response = await fetch(`${server.baseUrl}/api${path}`, { method, headers, ...(body && { body: JSON.stringify(body) }) });
      return response.json();
    };
    const said = { description: 'Writes release notes.', instructions: 'Group them.', files: [], invocableBy: 'anyone' };
    const skill = skillSchema.parse(await request('POST', '/skills', { name: 'release-notes', ...said }));
    const threadNow = async () =>
      threadSchema
        .array()
        .parse(await request('GET', '/threads'))
        .find(({ id }) => id === threadId);
    await request('PATCH', `/agents/${BUILT_IN_AGENT_ID.claude}`, { skillIds: [skill.id] });
    expect((await threadNow())?.skills).toEqual([]);
    const changes = other.ofType('threads_changed').length;

    // Act
    client.send({ type: 'update_skills', threadId });

    // Assert
    await vi.waitFor(() => {
      expect(other.ofType('threads_changed').length).toBeGreaterThan(changes);
    });
    expect((await threadNow())?.skills).toMatchObject([{ id: skill.id, version: 1, name: 'release-notes' }]);
  });

  it('refuses to update the skills of a thread before its first message, and while its agent works', async () => {
    // Arrange
    const { id: threadId } = seedThread(server.daos);
    const client = await TestClient.connect(server.wsUrl);
    client.send({ type: 'subscribe', threadId });

    // Act
    const early = client.send({ type: 'update_skills', threadId });
    client.send({ type: 'send', threadId, content: 'hi' });
    const working = client.send({ type: 'update_skills', threadId });

    // Assert
    await vi.waitFor(() => {
      expect(client.ofType('command_rejected').map(({ commandId, reason }) => [commandId, reason])).toEqual([
        [early, 'This thread has no messages yet. It takes the skills of its agent with the first one.'],
        [working, 'The agent is working. Stop it, or wait for it, then update the skills.']
      ]);
    });
  });

  it('refuses a command for a thread the client does not follow, and runs nothing', async () => {
    // Arrange
    const [followed, other] = [seedThread(server.daos), seedThread(server.daos)];
    const client = await TestClient.connect(server.wsUrl);
    client.send({ type: 'subscribe', threadId: followed.id });

    // Act
    const send = client.send({ type: 'send', threadId: other.id, content: 'hi' });
    const stop = client.send({ type: 'stop', threadId: other.id });
    const sendNow = client.send({ type: 'send_now', threadId: other.id, sendId: send });
    const unqueue = client.send({ type: 'unqueue', threadId: other.id, sendId: send });

    // Assert
    const reason = 'Open this thread before you send to it.';
    await vi.waitFor(() => {
      expect(client.ofType('command_rejected')).toEqual(
        [send, stop, sendNow, unqueue].map((commandId) => ({ type: 'command_rejected', threadId: other.id, commandId, reason }))
      );
    });
    expect(server.agents).toHaveLength(0);
    expect(client.ofType('subscribed').map(({ threadId }) => threadId)).toEqual([followed.id]);
  });

  it('rejects a command it cannot read or whose thread it cannot find, and stays connected', async () => {
    // Arrange
    const client = await TestClient.connect(server.wsUrl);
    const threadId = '7d8f7a52-5f0e-4d5e-9a3b-0c5f2d1e8a11';

    // Act
    client.sendRaw('{');
    const commandId = client.send({ type: 'subscribe', threadId });

    // Assert
    await vi.waitFor(() => {
      expect(client.ofType('command_rejected')).toEqual([
        { type: 'command_rejected', threadId: null, commandId: null, reason: 'Invalid message' },
        { type: 'command_rejected', threadId, commandId, reason: 'This thread is gone. Start a new one to go on.' }
      ]);
    });
  });

  it('says a thread is gone also to a client that follows another, which goes on with that one', async () => {
    // Arrange
    const [followed, gone] = [seedThread(server.daos), seedThread(server.daos)];
    server.daos.threadDao.delete({ id: gone.id });
    const client = await TestClient.connect(server.wsUrl);
    client.send({ type: 'subscribe', threadId: followed.id });

    // Act
    const subscribe = client.send({ type: 'subscribe', threadId: gone.id });
    const send = client.send({ type: 'send', threadId: gone.id, content: 'hi' });
    client.send({ type: 'send', threadId: followed.id, content: 'still here' });

    // Assert
    await vi.waitFor(() => {
      expect(server.agents[0]?.sent).toEqual(['still here']);
    });
    const reason = 'This thread is gone. Start a new one to go on.';
    expect(client.ofType('command_rejected')).toEqual([
      { type: 'command_rejected', threadId: gone.id, commandId: subscribe, reason },
      { type: 'command_rejected', threadId: gone.id, commandId: send, reason }
    ]);
  });

  it('refuses a connection from another site', async () => {
    const socket = new WebSocket(server.wsUrl, { origin: 'https://evil.example' });

    const [error] = (await once(socket, 'error')) as [Error];

    expect(error.message).toContain('401');
  });
});
