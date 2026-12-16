import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { createApp } from '../../src/app.ts';
import { LiveThreadRegistry } from '../../src/real-time/live-thread-registry.ts';
import { createSocketServer } from '../../src/socket-server.ts';
import { type FakeAgentSession, fakeHarness } from './fake-agent.ts';
import { type TestDb, createTestDb } from './test-db.ts';

export interface TestServer {
  readonly baseUrl: string;
  readonly wsUrl: string;
  readonly daos: TestDb;
  readonly agents: FakeAgentSession[];
  readonly close: () => Promise<void>;
}

/** The real app and WebSocket server on an ephemeral port, with a database in memory and fake agents. */
export async function startTestServer(): Promise<TestServer> {
  const { agents, harness } = fakeHarness();
  const daos = createTestDb();
  const liveThreadRegistry = new LiveThreadRegistry(daos, harness);
  const server = createServer(createApp({ ...daos, liveThreadRegistry }));
  const wss = createSocketServer(server, liveThreadRegistry);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const host = `127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  return {
    baseUrl: `http://${host}`,
    wsUrl: `ws://${host}/ws`,
    daos,
    agents,
    close: async () => {
      liveThreadRegistry.closeAll();
      for (const client of wss.clients) {
        client.terminate();
      }
      wss.close();
      await new Promise((resolve) => server.close(resolve));
      daos.close();
    }
  };
}
