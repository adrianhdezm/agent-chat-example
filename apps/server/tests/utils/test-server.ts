import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { createApp } from '../../src/app.ts';
import { LiveThreadRegistry } from '../../src/real-time/live-thread-registry.ts';
import { createSocketServer } from '../../src/socket-server.ts';
import { ThreadStore } from '../../src/storage/thread-store.ts';
import { type FakeAgent, fakeStarter } from './fake-agent.ts';

export interface TestServer {
  readonly baseUrl: string;
  readonly wsUrl: string;
  readonly store: ThreadStore;
  readonly agents: FakeAgent[];
  readonly close: () => Promise<void>;
}

/** The real app and WebSocket server on an ephemeral port, with fake agents. */
export async function startTestServer(): Promise<TestServer> {
  const { agents, startAgent } = fakeStarter();
  const store = new ThreadStore();
  const liveThreadRegistry = new LiveThreadRegistry(store, startAgent);
  const server = createServer(createApp({ store, liveThreadRegistry }));
  const wss = createSocketServer(server, liveThreadRegistry);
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
      liveThreadRegistry.closeAll();
      for (const client of wss.clients) {
        client.terminate();
      }
      wss.close();
      await new Promise((resolve) => server.close(resolve));
    }
  };
}
