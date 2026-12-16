import { describe, expect, it, vi } from 'vitest';

import type { ServerEvent } from '@agent-chat/protocol';

import type { StartAgent } from '../../../src/models/agent.model.ts';
import { LiveThread } from '../../../src/real-time/live-thread.ts';
import { ThreadStore } from '../../../src/storage/thread-store.ts';
import { fakeStarter } from '../../utils/fake-agent.ts';

function setUp(start?: StartAgent) {
  const store = new ThreadStore();
  const thread = store.createThread();
  const { agents, startAgent } = fakeStarter();
  const liveThread = new LiveThread(thread.id, store, start ?? startAgent);
  const events: ServerEvent[] = [];
  liveThread.subscribe((event) => events.push(event));
  return { agents, threadId: thread.id, events, liveThread, store };
}

describe('live-thread', () => {
  it('starts no agent until the first message', () => {
    const { agents, liveThread } = setUp();
    expect(agents).toHaveLength(0);

    liveThread.send('hi');

    expect(agents[0]?.sent).toEqual(['hi']);
  });

  it('passes every message to the same agent, also while it is working', () => {
    const { agents, liveThread } = setUp();

    liveThread.send('one');
    liveThread.send('two');

    expect(agents).toHaveLength(1);
    expect(agents[0]?.sent).toEqual(['one', 'two']);
  });

  it('sends what the agent does, and keeps only what was said', async () => {
    // Arrange
    const { agents, threadId, events, liveThread, store } = setUp();
    liveThread.send('list files');

    // Act
    agents[0]?.emit(
      { type: 'tool_use', toolName: 'Bash', toolInput: { command: 'ls' } },
      { type: 'text', text: 'None.' },
      { type: 'turn_ended', outcome: 'completed' }
    );
    await vi.waitFor(() => {
      expect(events.at(-1)?.type).toBe('turn_ended');
    });

    // Assert
    expect(events).toEqual([
      { type: 'history', threadId, messages: [], isWorking: false },
      { type: 'user_message', threadId, content: 'list files' },
      { type: 'tool_use', threadId, toolName: 'Bash', toolInput: { command: 'ls' } },
      { type: 'assistant_message', threadId, content: 'None.' },
      { type: 'turn_ended', threadId, outcome: 'completed' }
    ]);
    expect(store.getMessages(threadId)).toMatchObject([
      { role: 'user', content: 'list files' },
      { role: 'assistant', content: 'None.' }
    ]);
  });

  it('tells who opens the thread whether the agent is working', async () => {
    // Arrange
    const { agents, events, liveThread } = setUp();
    const isWorking = (): boolean | undefined => {
      const opened: ServerEvent[] = [];
      const subscriber = (event: ServerEvent): void => {
        opened.push(event);
      };
      liveThread.subscribe(subscriber);
      liveThread.unsubscribe(subscriber);
      return opened[0]?.type === 'history' ? opened[0].isWorking : undefined;
    };
    const lastEventIs = (type: ServerEvent['type']) =>
      vi.waitFor(() => {
        expect(events.at(-1)?.type).toBe(type);
      });

    // Act
    const before = isWorking();
    liveThread.send('one');
    const asked = isWorking();
    agents[0]?.emit({ type: 'turn_ended', outcome: 'completed' });
    await lastEventIs('turn_ended');
    const answered = isWorking();
    liveThread.send('two');
    agents[0]?.close();
    await lastEventIs('error');
    const dead = isWorking();

    // Assert
    expect({ before, asked, answered, dead }).toEqual({ before: false, asked: true, answered: false, dead: false });
  });

  it('stops the agent only while it is working', async () => {
    // Arrange
    const { agents, threadId, events, liveThread } = setUp();
    await liveThread.stop();
    liveThread.send('one');

    // Act
    await liveThread.stop();
    agents[0]?.emit({ type: 'text', text: 'As far as I' }, { type: 'turn_ended', outcome: 'stopped' });
    await vi.waitFor(() => {
      expect(events.at(-1)).toEqual({ type: 'turn_ended', threadId, outcome: 'stopped' });
    });
    await liveThread.stop();

    // Assert
    expect(agents[0]?.interrupts).toBe(1);
    expect(agents[0]?.isClosed).toBe(false);
  });

  it('says so when the agent cannot be stopped', async () => {
    // Arrange
    const { agents, threadId, events, liveThread } = setUp();
    liveThread.send('one');
    const agent = agents[0];
    if (agent) {
      agent.interrupt = () => Promise.reject(new Error('no answer'));
    }

    // Act
    await liveThread.stop();

    // Assert
    expect(events.at(-1)).toEqual({ type: 'error', threadId, message: 'The agent could not be stopped' });
  });

  it('says so when the agent dies, and starts another with the next message', async () => {
    // Arrange
    const { agents, threadId, events, liveThread } = setUp();
    liveThread.send('one');

    // Act
    agents[0]?.close();
    await vi.waitFor(() => {
      expect(events.at(-1)).toMatchObject({ type: 'error', threadId });
    });
    liveThread.send('two');

    // Assert
    expect(agents[1]?.sent).toEqual(['two']);
  });

  it('says so when the agent cannot start', () => {
    const { threadId, events, liveThread } = setUp(() => {
      throw new Error('no binary');
    });

    liveThread.send('hi');

    expect(events.at(-1)).toEqual({ type: 'error', threadId, message: 'The agent could not be started' });
  });
});
