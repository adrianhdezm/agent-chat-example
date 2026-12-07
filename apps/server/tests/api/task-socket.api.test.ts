import { once } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';

import { TestClient } from '../utils/test-client.ts';
import { type TestServer, startTestServer } from '../utils/test-server.ts';

describe('task socket', () => {
  let server: TestServer;
  beforeEach(async () => {
    server = await startTestServer();
  });
  afterEach(() => server.close());

  it('streams a turn to every client on the task, and replays it, tool calls included', async () => {
    // Arrange
    const { id: taskId } = server.store.createTask();
    const [sender, watcher] = await Promise.all([TestClient.connect(server.wsUrl), TestClient.connect(server.wsUrl)]);
    watcher.send({ type: 'subscribe', taskId });
    await vi.waitFor(() => {
      expect(watcher.ofType('history')).toHaveLength(1);
    });

    // Act
    sender.send({ type: 'send', taskId, content: 'list files' });
    await vi.waitFor(() => {
      expect(server.agents).toHaveLength(1);
    });
    server.agents[0]?.emit(
      { type: 'tool_start', toolUseId: 't1', toolName: 'Bash', toolInput: { command: 'ls' } },
      { type: 'tool_end', toolUseId: 't1', status: 'done', output: 'a.txt' },
      { type: 'text', text: 'None.' },
      { type: 'turn_end', sessionId: 'sdk-1', error: null }
    );

    // Assert
    for (const client of [sender, watcher]) {
      await vi.waitFor(() => {
        expect(client.ofType('result')).toEqual([{ type: 'result', taskId, error: null }]);
      });
      expect(client.ofType('message').map(({ message }) => message.role)).toEqual(['user', 'tool_use', 'assistant']);
    }
    const late = await TestClient.connect(server.wsUrl);
    late.send({ type: 'subscribe', taskId });
    await vi.waitFor(() => {
      expect(late.ofType('history')[0]).toMatchObject({
        isRunning: false,
        messages: [{ role: 'user' }, { role: 'tool_use', status: 'done', output: 'a.txt' }, { role: 'assistant' }]
      });
    });
  });

  it('stops sending a task to a client that opened another', async () => {
    // Arrange
    const first = server.store.createTask();
    const second = server.store.createTask();
    const client = await TestClient.connect(server.wsUrl);
    client.send({ type: 'send', taskId: first.id, content: 'hi' });
    client.send({ type: 'subscribe', taskId: second.id });
    await vi.waitFor(() => {
      expect(client.ofType('history')).toHaveLength(2);
    });

    // Act
    server.agents[0]?.emit({ type: 'text', text: 'late answer' });
    await vi.waitFor(() => {
      expect(server.store.getMessages(first.id)).toHaveLength(2);
    });
    client.send({ type: 'subscribe', taskId: second.id });
    await vi.waitFor(() => {
      expect(client.ofType('history')).toHaveLength(3);
    });

    // Assert
    expect(client.ofType('message').map(({ message }) => message.role)).toEqual(['user']);
  });

  it('passes a stop on to the agent', async () => {
    // Arrange
    const { id: taskId } = server.store.createTask();
    const client = await TestClient.connect(server.wsUrl);
    client.send({ type: 'send', taskId, content: 'hi' });

    // Act
    client.send({ type: 'stop', taskId });

    // Assert
    await vi.waitFor(() => {
      expect(server.agents[0]?.stopCount).toBe(1);
    });
  });

  it('stops the agent when its task is deleted mid-turn', async () => {
    // Arrange
    const { id: taskId } = server.store.createTask();
    const client = await TestClient.connect(server.wsUrl);
    client.send({ type: 'send', taskId, content: 'hi' });
    await vi.waitFor(() => {
      expect(server.agents).toHaveLength(1);
    });

    // Act
    await fetch(`${server.baseUrl}/api/tasks/${taskId}`, { method: 'DELETE' });

    // Assert
    expect(server.agents[0]?.isClosed).toBe(true);
    await vi.waitFor(() => {
      expect(client.ofType('error')).toEqual([{ type: 'error', taskId, message: 'This task was closed' }]);
    });
  });

  it('answers what it cannot read or find with an error, and stays connected', async () => {
    // Arrange
    const client = await TestClient.connect(server.wsUrl);
    const taskId = '7d8f7a52-5f0e-4d5e-9a3b-0c5f2d1e8a11';

    // Act
    client.sendRaw('{');
    client.send({ type: 'subscribe', taskId });

    // Assert
    await vi.waitFor(() => {
      expect(client.ofType('error')).toEqual([
        { type: 'error', taskId: null, message: 'Invalid message' },
        { type: 'error', taskId, message: 'Task not found' }
      ]);
    });
  });

  it('refuses a connection from another site', async () => {
    const socket = new WebSocket(server.wsUrl, { origin: 'https://evil.example' });

    const [error] = (await once(socket, 'error')) as [Error];

    expect(error.message).toContain('401');
  });
});
