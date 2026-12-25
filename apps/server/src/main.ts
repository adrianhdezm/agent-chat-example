import { mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { AccessTokenController } from './access-token/access-token.controller.ts';
import { AccessTokenService } from './access-token/access-token.service.ts';
import { AgentController } from './agent/agent.controller.ts';
import { AgentService } from './agent/agent.service.ts';
import { readConfig } from './config.ts';
import { HarnessController } from './harness/harness.controller.ts';
import { HarnessService } from './harness/harness.service.ts';
import { McpRelayController } from './mcp-server/mcp-relay.controller.ts';
import { McpRelayService } from './mcp-server/mcp-relay.service.ts';
import { McpServerController } from './mcp-server/mcp-server.controller.ts';
import { McpServerService } from './mcp-server/mcp-server.service.ts';
import { createDbClient } from './platform/database/client.ts';
import { DatabaseHealth } from './platform/database/database.health.ts';
import { applyMigrations } from './platform/database/migrations.ts';
import { loadKey } from './platform/lib/key-file.ts';
import { SecretBox } from './platform/lib/secret-box.ts';
import { logger } from './platform/logger.ts';
import { createApp } from './platform/transport/http/app.factory.ts';
import { closeServer } from './platform/transport/http/close-server.ts';
import { closeSocketServer } from './platform/transport/socket/close-socket-server.ts';
import { Connections } from './platform/transport/socket/connections.ts';
import { createSocketServer } from './platform/transport/socket/socket-server.factory.ts';
import { HOST } from './platform/transport/transport.constants.ts';
import { FolderController } from './project/folder.controller.ts';
import { FolderService } from './project/folder.service.ts';
import { GitService } from './project/git.service.ts';
import { GithubService } from './project/github.service.ts';
import { ProjectController } from './project/project.controller.ts';
import { ProjectService } from './project/project.service.ts';
import { RepositoryController } from './project/repository.controller.ts';
import { RepositoryService } from './project/repository.service.ts';
import { SkillController } from './skill/skill.controller.ts';
import { SkillService } from './skill/skill.service.ts';
import { GitToolsController } from './thread/git-tools.controller.ts';
import { PullRequestService } from './thread/pull-request.service.ts';
import { SetupService } from './thread/setup.service.ts';
import { ThreadFileController } from './thread/thread-file.controller.ts';
import { ThreadFileService } from './thread/thread-file.service.ts';
import { ThreadRepositoryController } from './thread/thread-repository.controller.ts';
import { ThreadController } from './thread/thread.controller.ts';
import { ThreadGateway } from './thread/thread.gateway.ts';
import { ThreadService } from './thread/thread.service.ts';
import { WorkspaceService } from './thread/workspace.service.ts';
import { WorktreeService } from './thread/worktree.service.ts';

// `pnpm dev` runs the server with `node --watch`, which makes each Node process below it report the files it loads as well. Some fail as
// they do, such as `wrangler`, so no agent and no setup command is to have it. The server has reported its own by now.
delete process.env.WATCH_REPORT_DEPENDENCIES;

const config = readConfig();
const { databaseFile, harnessHome } = config;

mkdirSync(harnessHome.claude, { recursive: true });
mkdirSync(harnessHome.codex, { recursive: true });

mkdirSync(path.dirname(databaseFile), { recursive: true });
const { sqlite, db } = createDbClient(databaseFile);
applyMigrations(db);

// Made before any agent runs, so that none finds its place empty. Without it everything works but the access tokens, which are then refused.
const keyFile = path.join(config.cortexHome, 'secret.key');
let secretBox: SecretBox | null = null;
try {
  secretBox = new SecretBox(loadKey(keyFile));
} catch (err) {
  logger.error({ err }, `No access token can be saved or read: the key in ${keyFile} cannot be used`);
}

const harnessSettings = {
  ...config,
  // The keys, the login of GitHub, the threads, and the folder of the key of the access tokens: a server that ends as it makes the key can leave a copy there.
  appFiles: [
    path.join(config.root, '.env'),
    ...config.githubLogins,
    databaseFile,
    `${databaseFile}-wal`,
    `${databaseFile}-shm`,
    config.cortexHome
  ]
};
const harnessService = HarnessService.fromSettings(db, harnessSettings, (threadId, servers) => mcpRelayService.open(threadId, servers));
logger.info(`Threads work in ${config.workspace}`);
logger.info(`Claude keeps its files in ${harnessHome.claude}, Codex in ${harnessHome.codex}`);

const connections = new Connections();
const skillService = new SkillService(db, {
  // First, so that no agent is left with a skill that is gone. The threads keep what they copied of it.
  beforeDelete: (skillId) => {
    agentService.forgetSkill(skillId);
  }
});
const agentService = new AgentService(db, {
  // First, so that no thread is left with an agent that is gone.
  beforeDelete: (agentId) => {
    threadService.moveToBuiltIn(agentId);
  },
  hasSkill: (skillId) => skillService.find(skillId) !== null,
  hasMcpServer: (mcpServerId) => mcpServerService.find(mcpServerId) !== null
});
const gitService = new GitService();
const githubService = new GithubService();
const repositoryService = new RepositoryService({
  db,
  gitService,
  githubService,
  clonesFolder: config.clones,
  agentFolders: [config.workspace, '/tmp', tmpdir()]
});
repositoryService.start();
const accessTokenService = new AccessTokenService(db, {
  secretBox,
  // First, so that no header is left with a token that is gone.
  beforeDelete: (tokenId) => {
    mcpServerService.forgetToken(tokenId);
  }
});
const mcpServerService = new McpServerService(db, {
  // First, so that no agent is left with a server that is gone.
  beforeDelete: (mcpServerId) => {
    agentService.forgetMcpServer(mcpServerId);
  },
  hasToken: (tokenId) => accessTokenService.find(tokenId) !== null
});
const mcpRelayService = new McpRelayService({
  origin: `http://${HOST}:${String(config.port)}`,
  mcpServerService,
  hasServer: (threadId, mcpServerId) => threadService.hasMcpServer(threadId, mcpServerId),
  tokenValue: (tokenId) => accessTokenService.valueOf(tokenId),
  onFailure: (threadId, message) => {
    threadService.tellMcpServerFailed(threadId, message);
  }
});
const projectService = new ProjectService(db, {
  // First, so that no thread is left in a project that is gone.
  beforeDelete: (projectId) => {
    threadService.deleteOfProject(projectId);
    repositoryService.forgetProject(projectId);
  }
});
const workspaceService = new WorkspaceService(config.workspace);
const worktreeService = new WorktreeService({ db, gitService, repositoryService, workspaceService, setupService: new SetupService() });
const pullRequestService = new PullRequestService({ db, gitService, githubService, worktreeService });
const threadFileService = new ThreadFileService({ db, workspaceService });
const threadService = new ThreadService({
  db,
  agentService,
  skillService,
  mcpServerService,
  projectService,
  harnessService,
  workspaceService,
  worktreeService,
  fileService: threadFileService,
  notify: (connectionId, event) => {
    connections.notify(connectionId, event);
  }
});
threadService.onThreadsChange(() => {
  connections.broadcast({ type: 'threads_changed' });
});
agentService.onAgentsChange(() => {
  // First: an agent that lost a server loses what it was asking of it.
  mcpRelayService.recheck();
  connections.broadcast({ type: 'agents_changed' });
});
harnessService.onHarnessesChange(() => {
  connections.broadcast({ type: 'harnesses_changed' });
  // Those that name no model can be on another now.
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
// They are told with their project.
repositoryService.onRepositoriesChange(() => {
  connections.broadcast({ type: 'projects_changed' });
});
threadFileService.removeLeftOvers();
threadService.start();
harnessService.start();

const app = createApp({
  controllers: [
    new HarnessController(harnessService),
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
    new ThreadFileController(threadFileService)
  ],
  healthIndicators: [new DatabaseHealth(db)],
  webRoot: config.webRoot
});
const server = createServer(app);
const socketServer = createSocketServer(server, { connections, gateway: new ThreadGateway(threadService) });

server.listen(config.port, HOST, () => {
  logger.info(`Server running at http://localhost:${String(config.port)}`);
});

/** Closes the threads and ends the clones, then the servers and the database. */
async function shutDown(): Promise<void> {
  harnessService.close();
  await threadService.close();
  await repositoryService.close();
  closeSocketServer(socketServer);
  await closeServer(server);
  sqlite.close();
}

process.once('SIGINT', () => void shutDown());
process.once('SIGTERM', () => void shutDown());
