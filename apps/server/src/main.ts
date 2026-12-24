import { mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';

import { AgentController } from './agent/agent.controller.ts';
import { AgentService } from './agent/agent.service.ts';
import { readConfig } from './config.ts';
import { HarnessController } from './harness/harness.controller.ts';
import { HarnessService } from './harness/harness.service.ts';
import { createDbClient } from './platform/database/client.ts';
import { DatabaseHealth } from './platform/database/database.health.ts';
import { applyMigrations } from './platform/database/migrations.ts';
import { logger } from './platform/logger.ts';
import { createApp } from './platform/transport/http/app.factory.ts';
import { closeServer } from './platform/transport/http/close-server.ts';
import { closeSocketServer } from './platform/transport/socket/close-socket-server.ts';
import { Connections } from './platform/transport/socket/connections.ts';
import { createSocketServer } from './platform/transport/socket/socket-server.factory.ts';
import { HOST } from './platform/transport/transport.constants.ts';
import { ProjectController } from './project/project.controller.ts';
import { ProjectService } from './project/project.service.ts';
import { SkillController } from './skill/skill.controller.ts';
import { SkillService } from './skill/skill.service.ts';
import { ThreadController } from './thread/thread.controller.ts';
import { ThreadGateway } from './thread/thread.gateway.ts';
import { ThreadService } from './thread/thread.service.ts';
import { WorkspaceService } from './thread/workspace.service.ts';

const config = readConfig();
const { databaseFile, harnessHome } = config;

mkdirSync(harnessHome.claude, { recursive: true });
mkdirSync(harnessHome.codex, { recursive: true });

mkdirSync(path.dirname(databaseFile), { recursive: true });
const { sqlite, db } = createDbClient(databaseFile);
applyMigrations(db);

const harnessService = HarnessService.fromSettings({
  ...config,
  // The keys, and the threads.
  appFiles: [path.join(config.root, '.env'), databaseFile, `${databaseFile}-wal`, `${databaseFile}-shm`]
});
logger.info(`Harnesses: ${harnessService.list().join(', ')}; new threads run on ${harnessService.defaultHarness}`);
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
  hasSkill: (skillId) => skillService.find(skillId) !== null
});
const projectService = new ProjectService(db, {
  // First, so that no thread is left in a project that is gone.
  beforeDelete: (projectId) => {
    threadService.deleteOfProject(projectId);
  }
});
const threadService = new ThreadService({
  db,
  agentService,
  skillService,
  projectService,
  harnessService,
  workspaceService: new WorkspaceService(config.workspace),
  notify: (connectionId, event) => {
    connections.notify(connectionId, event);
  }
});
threadService.onThreadsChange(() => {
  connections.broadcast({ type: 'threads_changed' });
});
agentService.onAgentsChange(() => {
  connections.broadcast({ type: 'agents_changed' });
});
skillService.onSkillsChange(() => {
  connections.broadcast({ type: 'skills_changed' });
});
projectService.onProjectsChange(() => {
  connections.broadcast({ type: 'projects_changed' });
});
threadService.start();

const app = createApp({
  controllers: [
    new HarnessController(harnessService),
    new AgentController(agentService),
    new SkillController(skillService),
    new ProjectController(projectService),
    new ThreadController(threadService)
  ],
  healthIndicators: [new DatabaseHealth(db)],
  webRoot: config.webRoot
});
const server = createServer(app);
const socketServer = createSocketServer(server, { connections, gateway: new ThreadGateway(threadService) });

server.listen(config.port, HOST, () => {
  logger.info(`Server running at http://localhost:${String(config.port)}`);
});

/** Closes the threads, then the servers and the database. */
async function shutDown(): Promise<void> {
  await threadService.close();
  closeSocketServer(socketServer);
  await closeServer(server);
  sqlite.close();
}

process.once('SIGINT', () => void shutDown());
process.once('SIGTERM', () => void shutDown());
