import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { AccessTokenController } from '../../src/access-token/access-token.controller.ts';
import { AccessTokenService } from '../../src/access-token/access-token.service.ts';
import { AgentController } from '../../src/agent/agent.controller.ts';
import { HarnessController } from '../../src/harness/harness.controller.ts';
import { McpServerController } from '../../src/mcp-server/mcp-server.controller.ts';
import { McpServerService } from '../../src/mcp-server/mcp-server.service.ts';
import { DatabaseHealth } from '../../src/platform/database/database.health.ts';
import { SecretBox } from '../../src/platform/lib/secret-box.ts';
import { createApp } from '../../src/platform/transport/http/app.factory.ts';
import { closeSocketServer } from '../../src/platform/transport/socket/close-socket-server.ts';
import { createSocketServer } from '../../src/platform/transport/socket/socket-server.factory.ts';
import { FolderController } from '../../src/project/folder.controller.ts';
import { FolderService } from '../../src/project/folder.service.ts';
import { ProjectController } from '../../src/project/project.controller.ts';
import { RepositoryController } from '../../src/project/repository.controller.ts';
import { SkillController } from '../../src/skill/skill.controller.ts';
import { ThreadController } from '../../src/thread/thread.controller.ts';
import { ThreadGateway } from '../../src/thread/thread.gateway.ts';
import { type FakeHarnessSession, fakeHarnesses } from './fake-harness.ts';
import { fakeWorkspace } from './fake-workspace.ts';
import { type TestDb, createTestDb } from './test-db.ts';
import type { TestRepositories } from './test-repositories.ts';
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
export async function startTestServer(repositories?: TestRepositories): Promise<TestServer> {
  const { agents, harnesses } = fakeHarnesses();
  const daos = createTestDb();
  const removedFolders: string[] = [];
  const services = startThreadServices(daos, {
    harnessService: harnesses,
    workspaceService: fakeWorkspace(removedFolders),
    repositories
  });
  const { agentService, skillService, projectService, repositoryService, threads: threadService, connections } = services;
  threadService.onThreadsChange(() => {
    connections.broadcast({ type: 'threads_changed' });
  });
  agentService.onAgentsChange(() => {
    connections.broadcast({ type: 'agents_changed' });
  });
  skillService.onSkillsChange(() => {
    connections.broadcast({ type: 'skills_changed' });
  });
  const accessTokenService = new AccessTokenService(daos.db, {
    secretBox: new SecretBox(randomBytes(32)),
    beforeDelete: (tokenId) => {
      mcpServerService.forgetToken(tokenId);
    }
  });
  const mcpServerService = new McpServerService(daos.db, { hasToken: (tokenId) => accessTokenService.find(tokenId) !== null });
  accessTokenService.onAccessTokensChange(() => {
    connections.broadcast({ type: 'access_tokens_changed' });
  });
  mcpServerService.onMcpServersChange(() => {
    connections.broadcast({ type: 'mcp_servers_changed' });
  });
  projectService.onProjectsChange(() => {
    connections.broadcast({ type: 'projects_changed' });
  });
  repositoryService.onRepositoriesChange(() => {
    connections.broadcast({ type: 'projects_changed' });
  });
  const app = createApp({
    controllers: [
      new HarnessController(harnesses),
      new AgentController(agentService),
      new SkillController(skillService),
      new AccessTokenController(accessTokenService),
      new McpServerController(mcpServerService),
      new ProjectController(projectService),
      new RepositoryController(repositoryService),
      new FolderController(new FolderService()),
      new ThreadController(threadService)
    ],
    healthIndicators: [new DatabaseHealth(daos.db)]
  });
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
      await services.close();
      closeSocketServer(wss);
      await new Promise((resolve) => server.close(resolve));
      daos.close();
    }
  };
}
