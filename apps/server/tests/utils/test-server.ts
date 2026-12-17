import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { createApp } from '../../src/app.ts';
import { AgentRegistry } from '../../src/real-time/agent-registry.ts';
import { EnvironmentRegistry } from '../../src/real-time/environment-registry.ts';
import { LiveThreadRegistry } from '../../src/real-time/live-thread-registry.ts';
import { createSocketServer } from '../../src/socket-server.ts';
import { type FakeAgentSession, fakeChoice } from './fake-agent.ts';
import { FakePlaces } from './fake-places.ts';
import { type TestDb, createTestDb } from './test-db.ts';

export interface TestServer {
  readonly baseUrl: string;
  readonly wsUrl: string;
  readonly daos: TestDb;
  readonly agents: FakeAgentSession[];
  readonly places: FakePlaces;
  readonly close: () => Promise<void>;
}

/** The real app and WebSocket server on an ephemeral port, with a database in memory and fake agents. */
export async function startTestServer(): Promise<TestServer> {
  const { agents, choice } = fakeChoice();
  const daos = createTestDb();
  const places = new FakePlaces();
  const threadPlaces = places.for(daos);
  const liveThreadRegistry = new LiveThreadRegistry(daos, choice, threadPlaces);
  const agentRegistry = new AgentRegistry(daos.agentDao, liveThreadRegistry);
  const environmentRegistry = new EnvironmentRegistry(daos.environmentDao, { ...threadPlaces, gitHub: places.gitHub, liveThreadRegistry });
  const { workingCopyRegistry } = threadPlaces;
  const registries = { agentRegistry, environmentRegistry, liveThreadRegistry, workingCopyRegistry, gitHub: places.gitHub };
  const server = createServer(createApp({ ...daos, ...registries }));
  const wss = createSocketServer(server, registries);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const host = `127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  return {
    baseUrl: `http://${host}`,
    wsUrl: `ws://${host}/ws`,
    daos,
    agents,
    places,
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
