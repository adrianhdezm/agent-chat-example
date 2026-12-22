import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { addAgentRoutes } from '../../src/agent/agent.routes.ts';
import { addHarnessRoutes } from '../../src/harness/harness.routes.ts';
import { createApp } from '../../src/platform/http/app.ts';
import { addHealthRoutes } from '../../src/platform/http/health.routes.ts';
import { createSocketServer } from '../../src/platform/socket/socket-server.ts';
import { ThreadCommands } from '../../src/thread/thread.commands.ts';
import { addThreadRoutes } from '../../src/thread/thread.routes.ts';
import { type FakeHarnessSession, fakeChoice } from './fake-harness.ts';
import { fakeWorkspace } from './fake-workspace.ts';
import { type TestDb, createTestDb } from './test-db.ts';
import { startThreadServices } from './thread-services.ts';

export interface TestServer {
  readonly baseUrl: string;
  readonly wsUrl: string;
  readonly daos: TestDb;
  readonly agents: FakeHarnessSession[];
  /** The folders of threads that were removed. */
  readonly removedFolders: string[];
  readonly close: () => Promise<void>;
}

/** The real app and WebSocket server on an ephemeral port, with a database in memory and fake agents. */
export async function startTestServer(): Promise<TestServer> {
  const { agents, choice } = fakeChoice();
  const daos = createTestDb();
  const removedFolders: string[] = [];
  const {
    registry: threadRegistry,
    agentService,
    threads: threadService,
    connections
  } = startThreadServices(daos, choice, fakeWorkspace(removedFolders));
  threadRegistry.on('threads_changed', () => {
    connections.tellAll({ type: 'threads_changed' });
  });
  agentService.onAgentsChange(() => {
    connections.tellAll({ type: 'agents_changed' });
  });
  const app = createApp((routes) => {
    addHealthRoutes(routes, daos.db);
    addHarnessRoutes(routes, choice);
    addAgentRoutes(routes, agentService);
    addThreadRoutes(routes, threadService);
  });
  const server = createServer(app);
  const wss = createSocketServer(server, {
    connections,
    commands: new ThreadCommands({ threads: threadService, registry: threadRegistry })
  });
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const host = `127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  return {
    baseUrl: `http://${host}`,
    wsUrl: `ws://${host}/ws`,
    daos,
    agents,
    removedFolders,
    close: async () => {
      threadRegistry.send({ type: 'close' });
      for (const client of wss.clients) {
        client.terminate();
      }
      wss.close();
      await new Promise((resolve) => server.close(resolve));
      daos.close();
    }
  };
}
