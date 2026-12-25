import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import type { HarnessId } from '@cortex/protocol';

import { AccessTokenController } from '../../src/access-token/access-token.controller.ts';
import { AgentController } from '../../src/agent/agent.controller.ts';
import { HarnessController } from '../../src/harness/harness.controller.ts';
import { McpRelayController } from '../../src/mcp-server/mcp-relay.controller.ts';
import { McpRelayService } from '../../src/mcp-server/mcp-relay.service.ts';
import { McpServerController } from '../../src/mcp-server/mcp-server.controller.ts';
import { DatabaseHealth } from '../../src/platform/database/database.health.ts';
import { createApp } from '../../src/platform/transport/http/app.factory.ts';
import { closeSocketServer } from '../../src/platform/transport/socket/close-socket-server.ts';
import { createSocketServer } from '../../src/platform/transport/socket/socket-server.factory.ts';
import { FolderController } from '../../src/project/folder.controller.ts';
import { FolderService } from '../../src/project/folder.service.ts';
import { ProjectController } from '../../src/project/project.controller.ts';
import { RepositoryController } from '../../src/project/repository.controller.ts';
import { SkillController } from '../../src/skill/skill.controller.ts';
import { GitToolsController } from '../../src/thread/git-tools.controller.ts';
import { ThreadFileController } from '../../src/thread/thread-file.controller.ts';
import { ThreadRepositoryController } from '../../src/thread/thread-repository.controller.ts';
import { ThreadController } from '../../src/thread/thread.controller.ts';
import { ThreadGateway } from '../../src/thread/thread.gateway.ts';
import { WorkspaceService } from '../../src/thread/workspace.service.ts';
import { type FakeHarnessSession, type FakeLogin, fakeHarnesses } from './fake-harness.ts';
import { fakeWorkspace } from './fake-workspace.ts';
import { type TestDb, createTestDb } from './test-db.ts';
import type { TestRepositories } from './test-repositories.ts';
import { startThreadServices } from './thread-services.ts';

export interface TestServer {
  readonly baseUrl: string;
  readonly wsUrl: string;
  readonly daos: TestDb;
  readonly agents: FakeHarnessSession[];
  readonly logins: Record<HarnessId, FakeLogin>;
  readonly services: Omit<ReturnType<typeof startThreadServices>, 'close'>;
  /** The folders of threads that were removed, when there are no repositories. */
  readonly removedFolders: string[];
  readonly close: () => Promise<void>;
}

/** The real app and WebSocket server on an ephemeral port, with a database in memory and fake agents. */
export async function startTestServer(repositories?: TestRepositories): Promise<TestServer> {
  const daos = createTestDb();
  const { agents, harnesses, logins } = fakeHarnesses(daos.db, (threadId, servers) => mcpRelayService.open(threadId, servers));
  const removedFolders: string[] = [];
  // Worktrees need real folders.
  const workspaceService = repositories ? new WorkspaceService(repositories.agentFolders[0] ?? '') : fakeWorkspace(removedFolders);
  const services = startThreadServices(daos, { harnessService: harnesses, workspaceService, repositories });
  const {
    agentService,
    skillService,
    accessTokenService,
    mcpServerService,
    projectService,
    repositoryService,
    pullRequestService,
    worktreeService,
    threads: threadService,
    fileService,
    connections
  } = services;
  const mcpRelayService = new McpRelayService({
    // The sessions are fakes: a test asks where it knows the server to be.
    origin: '',
    mcpServerService,
    hasServer: (threadId, mcpServerId) => threadService.hasMcpServer(threadId, mcpServerId),
    tokenValue: (tokenId) => accessTokenService.valueOf(tokenId),
    onFailure: (threadId, message) => {
      threadService.tellMcpServerFailed(threadId, message);
    }
  });
  threadService.onThreadsChange(() => {
    connections.broadcast({ type: 'threads_changed' });
  });
  agentService.onAgentsChange(() => {
    mcpRelayService.recheck();
    connections.broadcast({ type: 'agents_changed' });
  });
  harnesses.onHarnessesChange(() => {
    connections.broadcast({ type: 'harnesses_changed' });
    connections.broadcast({ type: 'threads_changed' });
  });
  skillService.onSkillsChange(() => {
    connections.broadcast({ type: 'skills_changed' });
  });
  accessTokenService.onAccessTokensChange(() => {
    connections.broadcast({ type: 'access_tokens_changed' });
  });
  mcpServerService.onMcpServersChange(() => {
    mcpRelayService.recheck();
    connections.broadcast({ type: 'mcp_servers_changed' });
  });
  projectService.onProjectsChange(() => {
    connections.broadcast({ type: 'projects_changed' });
  });
  repositoryService.onRepositoriesChange(() => {
    connections.broadcast({ type: 'projects_changed' });
  });
  // As `main.ts` has it start, but for the watch: a test says when a login is tried again.
  await harnesses.check();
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
      new ThreadController(threadService),
      new ThreadRepositoryController(threadService, worktreeService, pullRequestService)
    ],
    // The first is at an address of the second's.
    rawControllers: [
      new GitToolsController(worktreeService, pullRequestService, mcpRelayService),
      new McpRelayController(mcpRelayService),
      new ThreadFileController(fileService)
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
    logins,
    services,
    removedFolders,
    close: async () => {
      await services.close();
      closeSocketServer(wss);
      await new Promise((resolve) => server.close(resolve));
      daos.close();
    }
  };
}
