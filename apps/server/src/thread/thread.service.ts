import { createActor, toPromise } from 'xstate';

import {
  type HarnessId,
  type ModelId,
  type NewThread,
  type RepositoryDiff,
  type SentMessage,
  type ServerEvent,
  type Thread,
  type ThreadMessage,
  type Turn,
  effortOn,
  effortSchema,
  harnessIdSchema
} from '@cortex/protocol';

import type { AgentService } from '../agent/agent.service.ts';
import { NO_TOKENS } from '../harness/harness.constants.ts';
import type { AgentMcpServer, JsonValue, SessionStart } from '../harness/harness.interface.ts';
import type { HarnessService } from '../harness/harness.service.ts';
import type { McpServerService } from '../mcp-server/mcp-server.service.ts';
import type { DbClient } from '../platform/database/client.ts';
import { ConflictError } from '../platform/errors/conflict.error.ts';
import { NotFoundError } from '../platform/errors/not-found.error.ts';
import type { MadeCommit } from '../project/git.service.ts';
import type { ProjectService } from '../project/project.service.ts';
import type { SkillService } from '../skill/skill.service.ts';
import { type ThreadRegistry, createRegistryMachine } from './actors/thread-registry.actor.ts';
import { createThreadMachine } from './actors/thread.actor.ts';
import { type ThreadChoice, chooseFor, effortFor, modelFor, refuseOther } from './helpers/thread-choice.helper.ts';
import { threadStatus } from './helpers/thread-status.helper.ts';
import { titleFrom } from './helpers/thread-title.helper.ts';
import { type ThreadDaos, createThreadDaos } from './storage/thread-daos.factory.ts';
import { toThreadMessage } from './storage/thread-message.mapper.ts';
import type { CreateThreadMessageInput, ThreadMessageModel } from './storage/thread-message.schema.ts';
import { toThreadSkillInput } from './storage/thread-skill.mapper.ts';
import type { ThreadSkillModel, ThreadSkillSummary } from './storage/thread-skill.schema.ts';
import { toThreadToolCall } from './storage/thread-tool-call.mapper.ts';
import { toThreadTurn } from './storage/thread-turn.mapper.ts';
import { toThread, toThreadAgentInput, toTurnModel } from './storage/thread.mapper.ts';
import type { ThreadAgentInput, ThreadModel } from './storage/thread.schema.ts';
import { DEFAULT_TITLE, GIT_TOOLS } from './thread.constants.ts';
import type { Workspace } from './workspace.service.ts';
import type { CommitRequest, WorktreeService } from './worktree.service.ts';

/** What the service of the threads is built with. */
export interface ThreadServiceOptions {
  readonly db: DbClient;
  readonly agentService: AgentService;
  readonly skillService: SkillService;
  readonly mcpServerService: McpServerService;
  readonly projectService: ProjectService;
  readonly harnessService: HarnessService;
  readonly workspaceService: Workspace;
  readonly worktreeService: WorktreeService;
  /** Tells one client what happens in a thread it follows, by the id of its connection. How it reaches the client is not the threads' to know. */
  readonly notify: (connectionId: string, event: ServerEvent) => void;
}

type Event<T extends ServerEvent['type']> = Extract<ServerEvent, { type: T }>;
type ToolStarted = Omit<Event<'tool_started'>, 'type' | 'threadId' | 'seq'>;
type ThreadHistory = Pick<Event<'subscribed'>, 'messages' | 'turns' | 'toolCalls'>;

/** What continues a thread's session: what its harness gave last, and what it gave at the earlier time the thread was rewound to since. */
export type SavedSession = Required<Pick<SessionStart, 'resumeFrom'>> & Pick<SessionStart, 'rewindTo'>;

/** What a `send` gives: the message, what it chooses, and the message of the user's it takes the place of, when it does. */
type Sent = SentMessage & ThreadChoice & { readonly rewindTo?: string | undefined };

/** A message of the user's that its thread can be rewound to, and whether nothing was said before it. */
interface RewindTarget {
  readonly message: ThreadMessageModel;
  readonly isFirst: boolean;
}

/**
 * The threads, saved and live: the only way to read, change or drive one, for the controller, the gateway and the thread machines alike.
 *
 * What the controller and the gateway call refuses what it can by a throw, does its work and tells the registry; the registry, a machine,
 * takes it from there, and says when the list changed. What only a live thread knows, whether its agent works and which agent ends a
 * turn, it reads from the registry. The registry is the service's own: nobody else sends to it.
 *
 * What a thread machine calls, as its turns go, gives back with each write the event that says what was saved, for the machine to
 * tell its clients, so that nobody is told what is not saved.
 */
export class ThreadService {
  readonly #daos: ThreadDaos;
  readonly #agentService: AgentService;
  readonly #skillService: SkillService;
  readonly #mcpServerService: McpServerService;
  readonly #projectService: ProjectService;
  readonly #harnessService: HarnessService;
  readonly #worktreeService: WorktreeService;
  /** The live threads. */
  readonly #registry: ThreadRegistry;

  constructor(options: ThreadServiceOptions) {
    const { db, agentService, skillService, mcpServerService, projectService, harnessService, workspaceService, worktreeService, notify } =
      options;
    this.#daos = createThreadDaos(db);
    this.#agentService = agentService;
    this.#skillService = skillService;
    this.#mcpServerService = mcpServerService;
    this.#projectService = projectService;
    this.#harnessService = harnessService;
    this.#worktreeService = worktreeService;
    // The machines save through this service, which they call only once the registry has started.
    const threadMachine = createThreadMachine({
      threads: this,
      harnesses: harnessService,
      workspace: workspaceService,
      worktrees: worktreeService,
      notify
    });
    this.#registry = createActor(createRegistryMachine({ threadMachine, notify }));
  }

  /** Lets threads go live, and ends the turns that were under way when the server last stopped. Called once, before anyone opens a thread. */
  start(): void {
    this.#registry.start();
    this.#endInterruptedTurns();
    void this.#worktreeService.removeLeftOvers((threadId) => this.find(threadId) !== null);
  }

  /** Keeps what was said and closes every live thread, and settles once the process of each agent has ended, and what is being removed is gone. */
  async close(): Promise<void> {
    this.#registry.send({ type: 'close' });
    await toPromise(this.#registry);
    await this.#harnessService.settled();
    await this.#worktreeService.close();
  }

  /** Calls the listener when the list of threads has changed, or the status of one in it. */
  onThreadsChange(listener: () => void): void {
    this.#registry.on('threads_changed', listener);
  }

  /** Has the client follow the thread: it is sent the thread as it is, also when it follows it already, then every new event. What the agent finished is seen by it, unless its page is out of sight. */
  subscribe(threadId: string, connectionId: string, isLooking = true): void {
    this.requireThread(threadId);
    this.#registry.send({ type: 'subscribe', threadId, connectionId, isLooking });
  }

  /** Says whether the page of a client that follows the thread is in sight by now: what the agent finishes is seen only by one that is. */
  look(threadId: string, connectionId: string, isLooking: boolean): void {
    this.requireThread(threadId);
    this.#registry.send({ type: 'look', threadId, connectionId, isLooking });
  }

  unsubscribe(threadId: string, connectionId: string): void {
    // Once the server stops, the registry is done and nobody is followed.
    if (this.#registry.getSnapshot().status === 'active') {
      this.#registry.send({ type: 'unsubscribe', threadId, connectionId });
    }
  }

  /**
   * Gives the thread's agent a message, which can choose the agent while nothing has been said in the thread, and at any time the
   * model its harness goes on with. With the first one, and with any that changes the model, the thread takes the skills of its
   * agent, as they are by then: the session that runs the other model reads them as it starts. One that takes the place of an
   * earlier one has the thread rewound to that one first. Throws `ConflictError`, which says why, when it cannot; then nothing
   * changes and nothing is sent.
   */
  send(threadId: string, { content, commandId, rewindTo, ...choice }: Sent): void {
    const thread = this.requireThread(threadId);
    const target = rewindTo === undefined ? undefined : this.#rewindTarget(thread, rewindTo);
    const hasMessages = target ? !target.isFirst : this.hasMessages(threadId);
    // All that can refuse comes first: a thread is not rewound for a message it then does not take.
    const chosen = this.#chosen(thread, choice, hasMessages);
    if (target) {
      this.#rewind(thread, target);
    }
    // Before the clients are told the thread changed, so that they read its skills as they are from now on.
    if (!hasMessages || this.#turnModel({ ...thread, ...chosen }) !== this.#turnModel(thread)) {
      this.#takeSkills(threadId, chosen.agentId ?? thread.agentId);
    }
    if (Object.keys(chosen).length > 0) {
      this.#daos.threadDao.update({ id: threadId, ...chosen });
      this.#registry.send({ type: 'thread_updated', threadId });
    }
    this.#registry.send({ type: 'send', threadId, content, commandId });
  }

  /**
   * Takes a message of the user's and everything after it out of the thread, for everyone who follows it and for its agent, whose
   * next session goes on from what was said before. The files the agent changed since stay as they are. Throws `ConflictError`,
   * which says why, while the agent works and for a message the thread no longer has.
   */
  rewind(threadId: string, messageId: string): void {
    const thread = this.requireThread(threadId);
    this.#rewind(thread, this.#rewindTarget(thread, messageId));
  }

  /**
   * Has the thread take the skills of its agent again, as they are by now: its next turn runs in a session that reads those, and
   * knows what was said. Throws `ConflictError`, which says why, while the agent works, as it goes on with those it has, and before
   * the first message, which has the thread take them anyway.
   */
  updateSkills(threadId: string): void {
    const { agentId } = this.requireThread(threadId);
    if (this.#isWorking(threadId)) {
      throw new ConflictError('The agent is working. Stop it, or wait for it, then update the skills.');
    }
    if (!this.hasMessages(threadId)) {
      throw new ConflictError('This thread has no messages yet. It takes the skills of its agent with the first one.');
    }
    this.#takeSkills(threadId, agentId);
    this.#registry.send({ type: 'thread_updated', threadId });
  }

  /**
   * Has a message that waits for the agent's turn to end, named by the id of its `send`, go to the agent in the turn under way:
   * as soon as the agent uses a tool, and as the next turn when that one ends first. One that waits no longer is left as it is.
   */
  sendNow(threadId: string, sendId: string): void {
    this.requireThread(threadId);
    this.#registry.send({ type: 'send_now', threadId, sendId });
  }

  /** Takes a message that waits out of the queue, unsaid. One that waits no longer is left as it is: its turn has started. */
  unqueue(threadId: string, sendId: string): void {
    this.requireThread(threadId);
    this.#registry.send({ type: 'unqueue', threadId, sendId });
  }

  /** Stops the turn under way. Its `turn_ended` tells everyone that it has. */
  stop(threadId: string): void {
    this.requireThread(threadId);
    this.#registry.send({ type: 'stop', threadId });
  }

  /** The thread as it is saved. Throws `ConflictError`, for a client that has it open still, when it is gone. */
  requireThread(threadId: string): ThreadModel {
    const thread = this.find(threadId);
    if (!thread) {
      throw new ConflictError('This thread is gone. Start a new one to go on.');
    }
    return thread;
  }

  /** Every thread, the most recently active first. */
  list(): Thread[] {
    const skills = this.#daos.threadSkillDao.listSummaries();
    const skillsOf = Map.groupBy(skills, ({ threadId }) => threadId);
    return this.#daos.threadDao.listAll().map((thread) => this.#describe(thread, skillsOf.get(thread.id) ?? []));
  }

  /** Throws `NotFoundError` when there is no such thread. */
  get(threadId: string): Thread {
    const thread = this.#daos.threadDao.get({ id: threadId });
    if (!thread) {
      throw new NotFoundError('Thread', threadId);
    }
    return this.#describe(thread);
  }

  /** What the thread changed in each repository it has. Throws `NotFoundError` when there is no such thread. */
  async diff(threadId: string): Promise<RepositoryDiff[]> {
    if (!this.find(threadId)) {
      throw new NotFoundError('Thread', threadId);
    }
    return this.#worktreeService.diffOf(threadId);
  }

  /** Commits what the thread changed in a repository of it, as its agent asks. Throws `ConflictError`, which says why, when it cannot. */
  commit(threadId: string, request: CommitRequest): Promise<MadeCommit> {
    return this.#worktreeService.commit(threadId, request);
  }

  /** The thread as it is saved, with its agent's columns, or `null` when there is no such thread. */
  find(threadId: string): ThreadModel | null {
    return this.#daos.threadDao.get({ id: threadId });
  }

  /** Starts a thread, in a project when one is named. Throws `ConflictError` when that project is gone. */
  create({ title, projectId }: NewThread = {}): Thread {
    if (projectId !== undefined && !this.#projectService.find(projectId)) {
      throw new ConflictError('This project is gone. Start the thread in another one, or outside any.');
    }
    const agent = this.#agentService.builtIn(this.#harnessService.defaultHarness);
    const input = {
      title: title ?? DEFAULT_TITLE,
      hasOwnTitle: title !== undefined,
      projectId: projectId ?? null,
      ...toThreadAgentInput(agent)
    };
    const thread = this.#describe(this.#daos.threadDao.create(input));
    this.#registry.send({ type: 'thread_created', threadId: thread.id });
    return thread;
  }

  /**
   * Gives the thread a title of its own, which no message changes any more, and tells the other clients. Throws `NotFoundError` when
   * there is no such thread.
   */
  rename(threadId: string, title: string): Thread {
    const renamed = this.#daos.threadDao.update({ id: threadId, title, hasOwnTitle: true });
    this.#registry.send({ type: 'thread_updated', threadId });
    return this.#describe(renamed);
  }

  /** Deletes the thread for good, with its files, and stops its agent. Throws `NotFoundError` when there is no such thread. */
  delete(threadId: string): void {
    this.#daos.threadDao.delete({ id: threadId });
    this.#registry.send({ type: 'thread_deleted', threadId });
    void this.#worktreeService.removeAll(threadId);
  }

  /** Deletes the threads of a project for good, as `delete` does with one. */
  deleteOfProject(projectId: string): void {
    const deleted = this.#daos.threadDao.deleteByProject({ projectId });
    for (const threadId of deleted) {
      this.#registry.send({ type: 'thread_deleted', threadId });
      void this.#worktreeService.removeAll(threadId);
    }
  }

  /**
   * Has the threads with an agent go on with the built-in one of their harness, which is not always that of the agent: it may have
   * been changed since. A session would stay the agent it began with, so they start anew, without what was said before.
   */
  moveToBuiltIn(agentId: string): void {
    const moved = harnessIdSchema.options.flatMap((harness) => {
      const builtIn = this.#agentService.builtIn(harness);
      const threadIds = this.#daos.threadDao.replaceAgent({ agentId, harness }, toThreadAgentInput(builtIn));
      // The skills were the agent's too: the thread goes on with those of the one it is with now.
      for (const threadId of threadIds) {
        this.#takeSkills(threadId, builtIn.id);
      }
      return threadIds;
    });
    if (moved.length > 0) {
      this.#registry.send({ type: 'agent_replaced', threadIds: moved });
    }
  }

  /** The skills the thread took of its agent, by name, each as it was then. */
  skillsOf(threadId: string): ThreadSkillModel[] {
    return this.#daos.threadSkillDao.listByThread({ threadId });
  }

  /**
   * Marks that an agent starts in the thread, and gives what it is to be told first when it is the first: every message of the user's
   * so far, as none had an agent, such as one whose repositories could not be had. `null` for a later one.
   */
  beginAgent(threadId: string): string | null {
    if (this.find(threadId)?.hasBegun !== false) {
      return null;
    }
    this.#daos.threadDao.update({ id: threadId, hasBegun: true });
    const messages = this.#daos.threadMessageDao.listByThread({ threadId }).filter(({ role }) => role === 'user');
    return messages.map(({ content }) => content).join('\n\n');
  }

  /**
   * The MCP servers of the thread: those its agent has now, which are nothing of the thread's own. So a thread that has begun has one
   * its agent was given since, from its next turn on. One with repositories also has Cortex's own, `GIT_TOOLS`.
   */
  mcpServersOf(threadId: string): AgentMcpServer[] {
    const agentId = this.find(threadId)?.agentId;
    const ids = (agentId === undefined ? null : this.#agentService.find(agentId))?.mcpServerIds ?? [];
    const servers = ids.flatMap((id) => this.#mcpServerService.find(id) ?? []);
    const own = this.#worktreeService.listOf(threadId).length === 0 ? [] : [GIT_TOOLS];
    return [...servers.map(({ id, name, url }) => ({ id, name, url })), ...own];
  }

  /** Whether the thread may ask the MCP server at this moment. */
  hasMcpServer(threadId: string, mcpServerId: string): boolean {
    return this.mcpServersOf(threadId).some(({ id }) => id === mcpServerId);
  }

  /** Tells everyone who follows the thread why an MCP server could not be asked what its agent wanted. */
  tellMcpServerFailed(threadId: string, message: string): void {
    // Once the server stops, the registry is done and nobody is followed.
    if (this.#registry.getSnapshot().status === 'active') {
      this.#registry.send({ type: 'mcp_server_failed', threadId, message });
    }
  }

  /** What is saved of the thread, as the clients get it: what was said, the turns that ended and the tool calls. */
  history(threadId: string): ThreadHistory {
    const { threadMessageDao, threadTurnDao, threadToolCallDao } = this.#daos;
    return {
      messages: threadMessageDao.listByThread({ threadId }).map(toThreadMessage),
      turns: threadTurnDao.listByThread({ threadId }).map(toThreadTurn),
      toolCalls: threadToolCallDao.listByThread({ threadId }).map(toThreadToolCall)
    };
  }

  hasMessages(threadId: string): boolean {
    return this.#daos.threadMessageDao.hasAny({ threadId });
  }

  /** What continues the agent's session, when it was saved, as its harness takes it to start the next one. */
  savedSession(threadId: string): SavedSession | null {
    const saved = this.#daos.threadSessionDao.get({ threadId });
    if (!saved) {
      return null;
    }
    const { harness, resumeState, rewindTo } = saved;
    return { resumeFrom: { harness, data: resumeState }, ...(rewindTo === null ? {} : { rewindTo: { harness, data: rewindTo } }) };
  }

  /**
   * Saves a message, with the `send` that said it for one of the user's that starts no turn: one that no turn answers, or that was
   * given to the agent in the turn under way. An untitled thread takes its title from the first user message.
   */
  addMessage(threadId: string, role: ThreadMessage['role'], content: string, commandId: string | null = null): Event<'message_added'> {
    return this.#keepMessage({ threadId, role, content, commandId, model: null, effort: null });
  }

  /**
   * Saves the message of the user's whose turn starts, with the model that turn runs on, by name, and the effort the model works
   * with: the thread's by now. And with what continues the agent's session as it is before the turn, which a rewind to this message
   * goes back to: where the session is, or the earlier time it is itself to go back to.
   */
  startMessage(threadId: string, { content, commandId }: SentMessage): Event<'message_added'> {
    const thread = this.find(threadId);
    const model = thread ? this.#turnModel(thread) : null;
    const effort = thread && model ? effortOn(model, effortSchema.safeParse(thread.effort).data ?? null) : null;
    const saved = this.savedSession(threadId);
    const before = saved && saved.resumeFrom.harness === thread?.harness ? (saved.rewindTo ?? saved.resumeFrom) : null;
    return this.#keepMessage({ threadId, role: 'user', content, commandId, model, effort, sessionBefore: before?.data ?? null });
  }

  /** Marks the turn under way, so that one the server is stopped in is known for one when it starts again. */
  startTurn(threadId: string): Event<'turn_started'> {
    this.#daos.threadDao.update({ id: threadId, activeTurnStartedAt: new Date() });
    return { type: 'turn_started', threadId };
  }

  /** Marks the turn over, and seen when someone looks at the thread now. */
  finishWork(threadId: string, isSeen: boolean): void {
    const now = new Date();
    this.#daos.threadDao.update({ id: threadId, lastFinishedAt: now, activeTurnStartedAt: null, ...(isSeen ? { lastSeenAt: now } : {}) });
  }

  /** Saves what the turn took. */
  endTurn(threadId: string, turn: Turn): Event<'turn_ended'> {
    const { seq } = this.#daos.threadTurnDao.create({ threadId, ...turn });
    return { type: 'turn_ended', threadId, ...turn, seq };
  }

  startTool(threadId: string, tool: ToolStarted): Event<'tool_started'> {
    const { seq } = this.#daos.threadToolCallDao.create({ threadId, ...tool });
    return { type: 'tool_started', threadId, ...tool, seq };
  }

  finishTool(threadId: string, toolUseId: string, isError: boolean): Event<'tool_finished'> {
    this.#daos.threadToolCallDao.finish({ threadId, toolUseId, isError });
    return { type: 'tool_finished', threadId, toolUseId, isError };
  }

  /** Marks what the agent finished as seen, when it was not yet. Whether it was not. */
  markSeen(threadId: string): boolean {
    const thread = this.find(threadId);
    if (!thread || threadStatus(thread, false) !== 'finished') {
      return false;
    }
    this.#daos.threadDao.update({ id: threadId, lastSeenAt: new Date() });
    return true;
  }

  saveSession(threadId: string, harness: HarnessId, resumeState: JsonValue): void {
    this.#daos.threadSessionDao.save({ threadId, harness, resumeState });
  }

  /** Forgets what continued the session: the agent goes on without what was said. */
  resetSession(threadId: string, message: string): Event<'agent_reset'> {
    this.#daos.threadSessionDao.delete({ threadId });
    return { type: 'agent_reset', threadId, message };
  }

  #keepMessage(input: CreateThreadMessageInput): Event<'message_added'> {
    const { threadId, role, content } = input;
    const message = this.#daos.threadMessageDao.create(input);
    if (role === 'user' && this.find(threadId)?.hasOwnTitle === false) {
      this.#daos.threadDao.update({ id: threadId, title: titleFrom(content), hasOwnTitle: true });
    }
    return { type: 'message_added', threadId, message: toThreadMessage(message) };
  }

  /**
   * What the thread is to keep of what a message chooses, or throws `ConflictError`: the agent while nothing has been said in it,
   * then the model, which is one of the harness of the agent it is with by then. Its machine finds the model as the message's turn
   * starts.
   */
  #chosen(thread: ThreadModel, choice: ThreadChoice, hasMessages: boolean): Partial<ThreadAgentInput> {
    const agent = hasMessages
      ? (refuseOther(thread, choice) ?? {})
      : chooseFor(thread, choice, { agents: this.#agentService, harnesses: this.#harnessService });
    if (typeof agent === 'string') {
      throw new ConflictError(agent);
    }
    const model = modelFor({ ...thread, ...agent }, choice);
    if (typeof model === 'string') {
      throw new ConflictError(model);
    }
    return { ...agent, ...model, ...effortFor({ ...thread, ...agent }, choice) };
  }

  /** The model the thread's next turn runs on, by name: naming the one its harness runs unnamed is no other model. */
  #turnModel(thread: Pick<ThreadModel, 'harness' | 'model'>): ModelId {
    return toTurnModel(thread, this.#harnessService.defaultModel(thread.harness));
  }

  /**
   * Has the thread keep the skills of an agent, each as its latest version says by now, in place of those it had: a skill that is
   * changed or deleted later changes no thread, until it takes them again. An agent that is gone has none.
   */
  #takeSkills(threadId: string, agentId: string): void {
    const skillIds = this.#agentService.find(agentId)?.skillIds ?? [];
    const skills = skillIds.flatMap((skillId) => this.#skillService.find(skillId) ?? []);
    this.#daos.threadSkillDao.replace({ threadId, skills: skills.map(toThreadSkillInput) });
  }

  /** The message of the user's the thread can be rewound to, or throws `ConflictError`: the agent works, or the message is gone. */
  #rewindTarget(thread: ThreadModel, messageId: string): RewindTarget {
    // A turn under way would go on writing to what is taken out.
    if (this.#isWorking(thread.id)) {
      throw new ConflictError('The agent is working. Stop it, or wait for it, then rewind.');
    }
    const messages = this.#daos.threadMessageDao.listByThread({ threadId: thread.id });
    const index = messages.findIndex(({ id, role }) => id === messageId && role === 'user');
    const message = messages[index];
    if (!message) {
      throw new ConflictError('That message is no longer in this thread.');
    }
    return { message, isFirst: index === 0 };
  }

  /** Takes the message and what follows it out of the thread, and has its machine tell who follows it and end the agent's session. */
  #rewind(thread: ThreadModel, { message, isFirst }: RewindTarget): void {
    const { seq, sessionBefore } = message;
    this.#daos.threadDao.rewind({ id: thread.id, seq, sessionBefore });
    // A title the first message gave goes with it: the next first one gives another.
    if (isFirst && thread.title === titleFrom(message.content)) {
      this.#daos.threadDao.update({ id: thread.id, title: DEFAULT_TITLE, hasOwnTitle: false });
    }
    this.#registry.send({ type: 'thread_rewound', threadId: thread.id });
  }

  #isWorking(threadId: string): boolean {
    return this.#live(threadId)?.hasTag('working') ?? false;
  }

  /** The thread as it runs, while it is live: only the registry knows it. */
  #live(threadId: string) {
    return this.#registry.getSnapshot().context.threads[threadId]?.getSnapshot();
  }

  /**
   * Ends, as `interrupted`, each turn that was under way when the server stopped: no agent runs it any longer. The thread then has
   * news nobody has seen.
   */
  #endInterruptedTurns(): void {
    const { threadDao, threadTurnDao } = this.#daos;
    for (const { id } of threadDao.listWithActiveTurn()) {
      threadTurnDao.create({ threadId: id, outcome: 'interrupted', durationMs: 0, ...NO_TOKENS });
      threadDao.update({ id, lastFinishedAt: new Date() });
    }
  }

  /**
   * A thread as the clients see it, with its status and its skills, and with the agent that is on a turn when that is another by now.
   * The skills are read unless they are given, as for a list, which reads those of every thread at once.
   */
  #describe(thread: ThreadModel, skills: readonly ThreadSkillSummary[] = this.skillsOf(thread.id)): Thread {
    // Only a live thread can be on a turn.
    const live = this.#live(thread.id);
    const isWorking = live?.hasTag('working') ?? false;
    const harnessModel = this.#harnessService.defaultModel(thread.harness);
    const described = toThread(thread, { status: threadStatus(thread, isWorking), harnessModel, skills });
    const leavingAgent = isWorking ? live?.context.leavingAgent : undefined;
    return leavingAgent ? { ...described, agent: leavingAgent } : described;
  }
}
