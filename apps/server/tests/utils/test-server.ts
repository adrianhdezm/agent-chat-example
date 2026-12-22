import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { AgentService } from '../../src/agent/agent.service.ts';
import { createApp } from '../../src/platform/http/app.ts';
import { createSocketServer } from '../../src/platform/socket/socket-server.ts';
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
    threads: threadService,
    connections
  } = startThreadServices(daos, choice, fakeWorkspace(removedFolders));
  const agentService = new AgentService(daos.agentDao, threadService);
  const context = { db: daos.db, harnesses: choice, agentService, threadService, threadRegistry, connections };
  const server = createServer(createApp(context));
  const wss = createSocketServer(server, context);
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
