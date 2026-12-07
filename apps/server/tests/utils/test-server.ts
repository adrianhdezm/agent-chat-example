import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { createApp } from '../../src/app.ts';
import { TaskSessions } from '../../src/task/task-sessions.ts';
import { createTaskSocket } from '../../src/task/task-socket.ts';
import { TaskStore } from '../../src/task/task-store.ts';
import { type FakeAgent, fakeStarter } from './fake-agent.ts';

export interface TestServer {
  readonly baseUrl: string;
  readonly wsUrl: string;
  readonly store: TaskStore;
  readonly agents: FakeAgent[];
  readonly close: () => Promise<void>;
}

/** The real app and WebSocket server on an ephemeral port, with fake agents. */
export async function startTestServer(): Promise<TestServer> {
  const { agents, startAgent } = fakeStarter();
  const store = new TaskStore();
  const sessions = new TaskSessions(store, startAgent);
  const server = createServer(createApp({ store, sessions }));
  const wss = createTaskSocket(server, sessions);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const host = `127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  return {
    baseUrl: `http://${host}`,
    wsUrl: `ws://${host}/ws`,
    store,
    agents,
    close: async () => {
      sessions.closeAll();
      for (const client of wss.clients) {
        client.terminate();
      }
      wss.close();
      await new Promise((resolve) => server.close(resolve));
    }
  };
}
