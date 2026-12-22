import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { AgentController } from '../../src/agent/agent.controller.ts';
import { HarnessController } from '../../src/harness/harness.controller.ts';
import { DatabaseHealth } from '../../src/platform/database/database.health.ts';
import { HealthController } from '../../src/platform/health/health.controller.ts';
import { createApp } from '../../src/platform/http/app.factory.ts';
import { closeSocketServer } from '../../src/platform/socket/close-socket-server.ts';
import { createSocketServer } from '../../src/platform/socket/socket-server.factory.ts';
import { ThreadController } from '../../src/thread/thread.controller.ts';
import { ThreadGateway } from '../../src/thread/thread.gateway.ts';
import { type FakeHarnessSession, fakeHarnesses } from './fake-harness.ts';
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
  const { agents, harnesses } = fakeHarnesses();
  const daos = createTestDb();
  const removedFolders: string[] = [];
  const { agentService, threads: threadService, connections } = startThreadServices(daos, harnesses, fakeWorkspace(removedFolders));
  threadService.onThreadsChange(() => {
    connections.tellAll({ type: 'threads_changed' });
  });
  agentService.onAgentsChange(() => {
    connections.tellAll({ type: 'agents_changed' });
  });
  const app = createApp([
    new HealthController([new DatabaseHealth(daos.db)]),
    new HarnessController(harnesses),
    new AgentController(agentService),
    new ThreadController(threadService)
  ]);
  const server = createServer(app);
  const wss = createSocketServer(server, { connections, gateway: new ThreadGateway(threadService) });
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
      await threadService.close();
      closeSocketServer(wss);
      await new Promise((resolve) => server.close(resolve));
      daos.close();
    }
  };
}
