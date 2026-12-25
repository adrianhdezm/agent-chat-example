import { randomBytes } from 'node:crypto';

import type { Effort, ModelId, ServerEvent } from '@cortex/protocol';

import { AccessTokenService } from '../../src/access-token/access-token.service.ts';
import { BUILT_IN_AGENT_ID } from '../../src/agent/agent.constants.ts';
import { AgentService } from '../../src/agent/agent.service.ts';
import type { HarnessService } from '../../src/harness/harness.service.ts';
import { McpServerService } from '../../src/mcp-server/mcp-server.service.ts';
import { SecretBox } from '../../src/platform/lib/secret-box.ts';
import { Connections } from '../../src/platform/transport/socket/connections.ts';
import { GitService } from '../../src/project/git.service.ts';
import { GithubService } from '../../src/project/github.service.ts';
import { ProjectService } from '../../src/project/project.service.ts';
import { RepositoryService } from '../../src/project/repository.service.ts';
import { SkillService } from '../../src/skill/skill.service.ts';
import { PullRequestService } from '../../src/thread/pull-request.service.ts';
import { SetupService } from '../../src/thread/setup.service.ts';
import { ThreadFileService } from '../../src/thread/thread-file.service.ts';
import { ThreadService } from '../../src/thread/thread.service.ts';
import type { Workspace } from '../../src/thread/workspace.service.ts';
import { WorktreeService } from '../../src/thread/worktree.service.ts';
import type { TestDb } from './test-db.ts';
import type { TestRepositories } from './test-repositories.ts';

/** Receives every event of the thread it is subscribed to. */
export type Subscriber = (event: ServerEvent) => void;

/** A live thread as a client drives it: what `ThreadGateway` does with it, without a socket. */
export class TestThread {
  readonly #threadId: string;
  readonly #threads: ThreadService;
  readonly #connections: Connections;
  readonly #connectionIds = new Map<Subscriber, string>();

  constructor(threadId: string, { threads, connections }: { threads: ThreadService; connections: Connections }) {
    this.#threadId = threadId;
    this.#threads = threads;
    this.#connections = connections;
  }

  get status(): string {
    return this.#threads.get(this.#threadId).status;
  }

  /** Calls the listener each time the list of threads may have changed, its status among it. */
  onStatusChange(listener: () => void): void {
    this.#threads.onThreadsChange(listener);
  }

  /** With `isLooking` false, the client's page is out of sight as it opens the thread. */
  subscribe(subscriber: Subscriber, isLooking = true): void {
    const connectionId = crypto.randomUUID();
    this.#connectionIds.set(subscriber, connectionId);
    this.#connections.add(connectionId, subscriber);
    this.#threads.subscribe(this.#threadId, connectionId, isLooking);
  }

  /** The page of the subscriber goes out of sight, or is back. */
  look(subscriber: Subscriber, isLooking: boolean): void {
    const connectionId = this.#connectionIds.get(subscriber);
    if (connectionId !== undefined) {
      this.#threads.look(this.#threadId, connectionId, isLooking);
    }
  }

  unsubscribe(subscriber: Subscriber): void {
    const connectionId = this.#connectionIds.get(subscriber);
    if (connectionId !== undefined) {
      this.#threads.unsubscribe(this.#threadId, connectionId);
      this.#connections.remove(connectionId);
    }
  }

  /** `rewindTo` is the message of the user's that this one takes the place of. */
  send(
    content: string,
    {
      commandId = crypto.randomUUID(),
      ...choice
    }: { commandId?: string; agentId?: string; model?: ModelId; effort?: Effort; rewindTo?: string; fileIds?: string[] } = {}
  ): void {
    this.#threads.send(this.#threadId, { content, commandId, ...choice });
  }

  rewind(messageId: string): void {
    this.#threads.rewind(this.#threadId, messageId);
  }

  updateSkills(): void {
    this.#threads.updateSkills(this.#threadId);
  }

  /** `sendId` is the `commandId` of the `send` whose message waits. */
  sendNow(sendId: string): void {
    this.#threads.sendNow(this.#threadId, sendId);
  }

  unqueue(sendId: string, keepsFiles?: boolean): void {
    this.#threads.unqueue(this.#threadId, sendId, keepsFiles);
  }

  stop(): Promise<void> {
    this.#threads.stop(this.#threadId);
    return Promise.resolve();
  }

  /** As when its agent is deleted. It is with the built-in Claude, and goes on with the same, in a new session. */
  startAnew(): void {
    this.#threads.moveToBuiltIn(BUILT_IN_AGENT_ID.claude);
  }

  delete(): void {
    this.#threads.delete(this.#threadId);
  }
}

type RepositoryPlaces = Pick<TestRepositories, 'clonesFolder' | 'agentFolders' | 'gh'>;

/** With none of its own, a test connects no repository. */
const noRepositories: RepositoryPlaces = { clonesFolder: '/nowhere', agentFolders: ['/'], gh: '/nowhere/gh' };

/** What a test starts the services on: its harnesses, its workspace and where its repositories are. */
export interface TestSurroundings {
  readonly harnessService: HarnessService;
  readonly workspaceService: Workspace;
  readonly repositories?: RepositoryPlaces | undefined;
}

/** The agents, the skills, the MCP servers with their tokens, the projects with their repositories, and the threads, started as `main.ts` starts them. */
export function startThreadServices({ db }: TestDb, { harnessService, workspaceService, repositories = noRepositories }: TestSurroundings) {
  const connections = new Connections();
  const skillService = new SkillService(db, {
    beforeDelete: (skillId) => {
      agentService.forgetSkill(skillId);
    }
  });
  const agentService = new AgentService(db, {
    beforeDelete: (agentId) => {
      threads.moveToBuiltIn(agentId);
    },
    hasSkill: (skillId) => skillService.find(skillId) !== null,
    hasMcpServer: (mcpServerId) => mcpServerService.find(mcpServerId) !== null
  });
  const accessTokenService = new AccessTokenService(db, {
    secretBox: new SecretBox(randomBytes(32)),
    beforeDelete: (tokenId) => {
      mcpServerService.forgetToken(tokenId);
    }
  });
  const mcpServerService = new McpServerService(db, {
    beforeDelete: (mcpServerId) => {
      agentService.forgetMcpServer(mcpServerId);
    },
    hasToken: (tokenId) => accessTokenService.find(tokenId) !== null
  });
  const { gh, clonesFolder, agentFolders } = repositories;
  const gitService = new GitService(gh);
  const githubService = new GithubService(gh);
  const repositoryService = new RepositoryService({ db, gitService, githubService, clonesFolder, agentFolders });
  repositoryService.start();
  const projectService = new ProjectService(db, {
    beforeDelete: (projectId) => {
      threads.deleteOfProject(projectId);
      repositoryService.forgetProject(projectId);
    }
  });
  const worktreeService = new WorktreeService({ db, gitService, repositoryService, workspaceService, setupService: new SetupService() });
  const pullRequestService = new PullRequestService({ db, gitService, githubService, worktreeService });
  const fileService = new ThreadFileService({ db, workspaceService });
  const threads = new ThreadService({
    db,
    agentService,
    skillService,
    mcpServerService,
    projectService,
    harnessService,
    workspaceService,
    worktreeService,
    fileService,
    notify: (connectionId, event) => {
      connections.notify(connectionId, event);
    }
  });
  threads.start();
  // One front for each thread, as a client keeps one connection: it knows the connections it subscribed.
  const fronts = new Map<string, TestThread>();
  return {
    agentService,
    skillService,
    accessTokenService,
    mcpServerService,
    projectService,
    repositoryService,
    worktreeService,
    pullRequestService,
    fileService,
    threads,
    connections,
    close: async () => {
      await threads.close();
      await repositoryService.close();
    },
    open: (threadId: string): TestThread => {
      const front = fronts.get(threadId) ?? new TestThread(threadId, { threads, connections });
      fronts.set(threadId, front);
      return front;
    }
  };
}
