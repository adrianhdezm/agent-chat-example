import { assign, enqueueActions, raise, sendTo, setup, stopChild } from 'xstate';

import { HARNESS_NAME, type SentMessage, type ServerEvent } from '@cortex/protocol';

import { AGENT_STOPPED_MESSAGE, NO_TOKENS } from '../../harness/harness.constants.ts';
import type { HarnessEvent } from '../../harness/harness.interface.ts';
import type { HarnessService } from '../../harness/harness.service.ts';
import { machineTypes } from '../../platform/lib/machine-types.ts';
import { logger } from '../../platform/logger.ts';
import { toAgentProfile } from '../helpers/agent-profile.helper.ts';
import { failedTurn } from '../helpers/failed-turn.helper.ts';
import { toThreadAgent } from '../storage/thread.mapper.ts';
import type { ThreadFileService } from '../thread-file.service.ts';
import { INTERRUPT_TIMEOUT_MS, RESET_MESSAGE, STOP_FAILED_MESSAGE, STOP_TIMEOUT_MESSAGE } from '../thread.constants.ts';
import type { ThreadService } from '../thread.service.ts';
import type { Workspace } from '../workspace.service.ts';
import type { WorktreeService } from '../worktree.service.ts';
import type { ThreadContext, ThreadEvent, ThreadInput, ThreadTag } from './thread.context.ts';
import {
  checkoutFailure,
  checkoutFor,
  describeCheckout,
  isForgotten,
  missingRepositories,
  notifySubscribers,
  runsAs,
  snapshotOf
} from './thread.utils.ts';

/** What an action is given of the event it is for. */
interface Follower {
  readonly connectionId: string;
}
interface Looking extends Follower {
  readonly isLooking: boolean;
}
interface Written {
  readonly text: string;
}
interface Said {
  readonly message: string;
}
/** A message that waits, by the id of its `send`. */
interface Waiting {
  readonly sendId: string;
}
/** The same, taken out of the queue, and whether its files stay for it to be sent again. */
interface Unqueued extends Waiting {
  readonly keepsFiles: boolean;
}
type ToolStarted = Extract<HarnessEvent, { type: 'tool_started' }>;
type ToolFinished = Extract<HarnessEvent, { type: 'tool_finished' }>;
type TurnEnded = Extract<HarnessEvent, { type: 'turn_ended' }>;
type SessionResumable = Extract<HarnessEvent, { type: 'session_resumable' }>;

/** What a thread machine is given when it is made. */
export interface ThreadMachineOptions {
  readonly threads: ThreadService;
  readonly harnesses: HarnessService;
  readonly workspace: Workspace;
  readonly worktrees: WorktreeService;
  readonly files: ThreadFileService;
  /** Tells one client, by the id of its connection. */
  readonly notify: (connectionId: string, event: ServerEvent) => void;
}

/**
 * One thread while the server runs it: `idle` between turns, `running` while its agent is on one, `done` once it has nothing left to
 * do, and `closed` once it is deleted or the server stops. It starts a harness with the first message and keeps it until the harness
 * stops itself, its agent is replaced or the thread closes. It reads and saves only through `ThreadService`, has its repositories of `WorktreeService` and the files of the messages of `ThreadFileService`, and tells the clients
 * that follow it each event that comes back.
 */
export function createThreadMachine({ threads, harnesses, workspace, worktrees, files, notify }: ThreadMachineOptions) {
  return setup({
    types: machineTypes<{ input: ThreadInput; context: ThreadContext; events: ThreadEvent; tags: ThreadTag }>(),
    actors: { harness: harnesses.machine, checkout: checkoutFor(threads, worktrees) },
    guards: {
      /** Before the agent starts, and only for a message: a turn the agent began itself has all it needs. */
      lacksRepositories: ({ context }) =>
        context.pending !== undefined && !context.harness && missingRepositories(threads, worktrees, context.threadId).length > 0,
      hasHarness: ({ context }) => context.harness !== undefined,
      hasQueued: ({ context }) => context.queue.length > 0,
      hasNothingLeft: ({ context }) => !context.harness && context.subscribers.length === 0 && context.queue.length === 0,
      isToolError: (_, { isError }: ToolFinished) => isError,
      isQueued: ({ context }, { sendId }: Waiting) => context.queue.some(({ commandId }) => commandId === sendId),
      /** The agent takes a message into its turn once a tool call of it ends, so one is given while one is under way. */
      isQueuedWithTool: ({ context }, { sendId }: Waiting) =>
        context.harness !== undefined && context.toolsUnderWay.length > 0 && context.queue.some(({ commandId }) => commandId === sendId)
    },
    delays: { INTERRUPT_TIMEOUT: INTERRUPT_TIMEOUT_MS },
    actions: {
      // Who follows the thread, and what one that comes is told.
      addSubscriber: assign({
        subscribers: ({ context }, { connectionId }: Follower) => [...context.subscribers.filter((id) => id !== connectionId), connectionId]
      }),
      removeSubscriber: assign({
        subscribers: ({ context }, { connectionId }: Follower) => context.subscribers.filter((id) => id !== connectionId),
        watchers: ({ context }, { connectionId }: Follower) => context.watchers.filter((id) => id !== connectionId)
      }),
      setLooking: assign({
        watchers: ({ context }, { connectionId, isLooking }: Looking) => [
          ...context.watchers.filter((id) => id !== connectionId),
          ...(isLooking ? [connectionId] : [])
        ]
      }),
      /** The thread as it is, to the one who comes. Whether the agent works is the thread's state, as a subscribe changes none. */
      notifySnapshot: ({ context, self }, { connectionId }: Follower) => {
        notify(connectionId, snapshotOf(threads, context, self.getSnapshot().hasTag('working')));
      },
      /** The thread as it is, to everyone who follows it: it holds less than they show, once it was rewound. Only between turns. */
      notifyRewound: ({ context }) => {
        notifySubscribers(notify, context, snapshotOf(threads, context, false));
      },
      /** What the agent finished is seen once someone looks at the thread: as they open it, or come back to it. */
      markSeen: enqueueActions(({ context: { threadId, parent }, enqueue }, { isLooking }: Looking) => {
        if (isLooking && threads.markSeen(threadId)) {
          enqueue.sendTo(parent, { type: 'status_changed', threadId });
        }
      }),

      // What happens to the messages the clients send.
      setPending: assign(({ context }, { content, files: given, commandId }: SentMessage) => ({
        pending: { content, files: given, commandId, isForgotten: isForgotten(threads, context) }
      })),
      takeQueued: assign(({ context }) => {
        const [next, ...rest] = context.queue;
        if (!next) {
          return {};
        }
        const { isNext: _isNext, ...message } = next;
        return { pending: { ...message, isForgotten: isForgotten(threads, context) }, queue: rest };
      }),
      /** Saves the message whose turn starts, with the model that turn runs on: the thread's, as `startPending` takes it next. */
      saveUserMessage: ({ context }) => {
        const { pending, threadId } = context;
        if (pending) {
          notifySubscribers(notify, context, threads.startMessage(threadId, pending));
        }
      },
      queueMessage: assign(({ context }, { content, files: given, commandId }: SentMessage) => ({
        queue: [...context.queue, { content, files: given, commandId, isNext: false }]
      })),
      notifyQueued: ({ context }, { content, files: given, commandId }: SentMessage) => {
        notifySubscribers(notify, context, { type: 'message_queued', threadId: context.threadId, content, files: given, commandId });
      },
      /** Has a message that waits go next: before those that only wait, after those that go next already. */
      putNext: assign(({ context }, { sendId }: Waiting) => {
        const others = context.queue.filter(({ commandId }) => commandId !== sendId);
        const asked = context.queue.filter(({ commandId }) => commandId === sendId).map((message) => ({ ...message, isNext: true }));
        return { queue: [...others.filter(({ isNext }) => isNext), ...asked, ...others.filter(({ isNext }) => !isNext)] };
      }),
      removeQueued: assign({ queue: ({ context }, { sendId }: Waiting) => context.queue.filter(({ commandId }) => commandId !== sendId) }),
      /** Before the clients are told it is out, so that one that sends it again finds its files. */
      releaseFiles: ({ context }, { sendId, keepsFiles }: Unqueued) => {
        files.release(context.threadId, [sendId], () => keepsFiles);
      },
      /** The messages that wait, as they are by now, to everyone who follows the thread. */
      notifyQueue: ({ context }) => {
        notifySubscribers(notify, context, { type: 'queue_changed', threadId: context.threadId, queuedMessages: [...context.queue] });
      },
      /**
       * Gives the agent the messages that go next, for the turn it is on, and saves each as it is given. Only while a tool call is
       * under way: the agent reads them once that ends. Given while it writes a reply, Claude would keep one for the turn after, which
       * would then start with no message saved, and Codex would leave the reply unfinished. With no model: no turn starts with them.
       */
      handOver: enqueueActions(({ context, enqueue }) => {
        const { queue, harness, threadId, toolsUnderWay } = context;
        const next = queue.filter(({ isNext }) => isNext);
        if (!harness || toolsUnderWay.length === 0 || next.length === 0) {
          return;
        }
        for (const message of next) {
          enqueue.sendTo(harness, { type: 'prompt', content: files.promptOf(threadId, message) });
          enqueue(() => {
            notifySubscribers(notify, context, threads.addMessage(threadId, 'user', message.content, message.commandId));
          });
        }
        enqueue.assign({ queue: queue.filter(({ isNext }) => !isNext) });
      }),
      /** Saves the reply so far, and what waited for it: said all the same, though the agent will not finish the one or answer the other. */
      saveUnfinished: enqueueActions(({ context, enqueue }) => {
        const { partialReply, queue, threadId } = context;
        if (partialReply.trim() !== '') {
          enqueue(() => {
            notifySubscribers(notify, context, threads.addMessage(threadId, 'assistant', partialReply));
          });
        }
        for (const { content, commandId } of queue) {
          enqueue(() => {
            notifySubscribers(notify, context, threads.addMessage(threadId, 'user', content, commandId));
          });
        }
        enqueue.assign({ partialReply: '', queue: [] });
      }),

      // What happens to what the agent writes and does in a turn.
      /** Sends a piece of the reply, once the reply has more than blank space: a blank one never becomes a message. */
      notifyDelta: ({ context }, { text }: Written) => {
        const reply = context.partialReply + text;
        if (reply.trim() !== '') {
          const wasShown = context.partialReply.trim() !== '';
          notifySubscribers(notify, context, { type: 'message_delta', threadId: context.threadId, text: wasShown ? text : reply });
        }
      },
      addToReply: assign({ partialReply: ({ context }, { text }: Written) => context.partialReply + text }),
      clearReply: assign({ partialReply: '' }),
      saveReply: ({ context }, { text }: Written) => {
        notifySubscribers(notify, context, threads.addMessage(context.threadId, 'assistant', text));
      },
      saveToolStart: ({ context }, { toolUseId, toolName, nativeToolName, toolInput }: ToolStarted) => {
        notifySubscribers(notify, context, threads.startTool(context.threadId, { toolUseId, toolName, nativeToolName, toolInput }));
      },
      saveToolEnd: ({ context }, { toolUseId, isError }: ToolFinished) => {
        notifySubscribers(notify, context, threads.finishTool(context.threadId, toolUseId, isError));
      },
      addTool: assign({ toolsUnderWay: ({ context }, { toolUseId }: ToolStarted) => [...context.toolsUnderWay, toolUseId] }),
      removeTool: assign({
        toolsUnderWay: ({ context }, { toolUseId }: ToolFinished) => context.toolsUnderWay.filter((id) => id !== toolUseId)
      }),
      // A turn begins with none: one that was cut short never finishes.
      forgetTools: assign({ toolsUnderWay: [] }),
      notifyTrouble: ({ context }, { message }: Said) => {
        logger.warn({ threadId: context.threadId, trouble: message }, 'agent is held up');
        notifySubscribers(notify, context, { type: 'agent_trouble', threadId: context.threadId, message });
      },

      // While the thread gets its repositories.
      notifyCheckout: ({ context }) => {
        const message = describeCheckout(missingRepositories(threads, worktrees, context.threadId));
        notifySubscribers(notify, context, { type: 'agent_trouble', threadId: context.threadId, message });
      },
      /** The turn goes on: what held it up is over. */
      notifyCheckedOut: ({ context }) => {
        notifySubscribers(notify, context, { type: 'turn_started', threadId: context.threadId });
      },
      dropPending: assign({ pending: undefined }),
      endStoppedTurn: raise({ type: 'turn_ended', turn: { outcome: 'stopped', durationMs: 0, ...NO_TOKENS } }),
      failCheckout: raise((_, { message }: Said) => ({ type: 'harness_failed' as const, message })),

      // What starts, ends and fails a turn.
      saveTurnStarted: ({ context }) => {
        notifySubscribers(notify, context, threads.startTurn(context.threadId));
      },
      /** Has the registry say the list of threads changed, once this step is done. */
      sendStatusChanged: sendTo(
        ({ context }) => context.parent,
        ({ context }) => ({ type: 'status_changed', threadId: context.threadId })
      ),
      saveTurnResult: ({ context }, { turn }: TurnEnded) => {
        notifySubscribers(notify, context, threads.endTurn(context.threadId, turn));
      },
      /** Ends the turn an agent died in as one that failed, as the agent cannot. */
      saveTurnFailed: ({ context }) => {
        const { threadId } = context;
        notifySubscribers(notify, context, threads.endTurn(threadId, failedTurn(threads.find(threadId)?.activeTurnStartedAt)));
      },
      /** Ends the turn, seen by whoever looks at the thread now. */
      finishWork: ({ context }) => {
        threads.finishWork(context.threadId, context.watchers.length > 0);
      },
      /** The agent failed, could not be started, refused to stop, or did not stop in time: the message says which. */
      notifyFailure: ({ context }, { message }: Said) => {
        notifySubscribers(notify, context, { type: 'agent_failed', threadId: context.threadId, message });
      },
      notifyDeleted: ({ context }) => {
        notifySubscribers(notify, context, { type: 'thread_deleted', threadId: context.threadId });
      },
      checkIdle: raise({ type: 'check_idle' }),

      // What the thread asks of its harness, and what it keeps of it.
      /**
       * Starts a harness for the message on its way, unless one is up that runs as the thread asks, or says why it cannot. One that is up
       * on another model, as a message named one since, or with other skills or MCP servers, is closed, and the new one continues its session.
       */
      startPending: enqueueActions(({ context, enqueue }) => {
        const { pending, threadId, harness: running } = context;
        if (!pending) {
          return;
        }
        const thread = threads.find(threadId);
        if (!thread || !harnesses.has(thread.harness)) {
          const message = `This thread runs on ${thread ? HARNESS_NAME[thread.harness] : 'a harness'}, which is not set up on this server.`;
          enqueue.assign({ pending: undefined });
          enqueue.raise({ type: 'harness_missing', message });
          return;
        }
        if (pending.isForgotten) {
          enqueue(() => {
            notifySubscribers(notify, context, { type: 'agent_reset', threadId, message: RESET_MESSAGE });
          });
        }
        const skills = threads.skillsOf(threadId);
        const profile = toAgentProfile(thread, {
          harnessModel: harnesses.defaultModel(thread.harness),
          skills,
          mcpServers: threads.mcpServersOf(threadId),
          repositories: worktrees.listOf(threadId)
        });
        if (running && runsAs(context.sessionProfile, profile)) {
          return;
        }
        if (running) {
          enqueue.stopChild('harness');
        }
        // Continues the saved session when there is one of this harness, from the earlier time the thread was rewound to when it was.
        const saved = threads.savedSession(threadId);
        const continued = saved?.resumeFrom.harness === thread.harness ? saved : {};
        enqueue.assign({
          // The harness is given this thread, to tell what its session does.
          harness: ({ spawn, self }) => {
            const folders = { cwd: workspace.open(threadId), skillsFolder: workspace.putSkills(threadId, skills) };
            const start = { threadId, harnessId: thread.harness, profile, ...folders, ...continued };
            return spawn('harness', { id: 'harness', input: { start, parent: self } });
          },
          sessionAgent: toThreadAgent(thread),
          sessionProfile: profile
        });
      }),
      // Through the reference, never by id: sending to an id with no child would stop this actor.
      sendPrompt: enqueueActions(({ context, enqueue }) => {
        if (context.pending && context.harness) {
          const opening = threads.beginAgent(context.threadId);
          enqueue.sendTo(context.harness, { type: 'prompt', content: opening ?? files.promptOf(context.threadId, context.pending) });
        }
        enqueue.assign({ pending: undefined });
      }),
      sendInterrupt: enqueueActions(({ context, enqueue }) => {
        if (context.harness) {
          enqueue.sendTo(context.harness, { type: 'interrupt' });
        }
      }),
      // Forgetting a child is always these two together: a finished child is not removed for you.
      stopHarness: stopChild('harness'),
      // The thread may have nothing left to do without it.
      forgetHarness: enqueueActions(({ enqueue }) => {
        enqueue.assign({ harness: undefined, sessionAgent: undefined, sessionProfile: undefined });
        enqueue.raise({ type: 'check_idle' });
      }),
      setLeavingAgent: assign({ leavingAgent: ({ context }) => context.sessionAgent }),
      /** The session closes after the turn when the thread is with another agent by now. */
      leaveReplacedAgent: enqueueActions(({ context, enqueue }) => {
        if (context.leavingAgent) {
          enqueue.stopChild('harness');
          enqueue.assign({ harness: undefined, sessionAgent: undefined, sessionProfile: undefined, leavingAgent: undefined });
          enqueue.raise({ type: 'check_idle' });
        }
      }),
      /** What continues the session; what continues the agent before is not for the one after. */
      saveSession: ({ context }, { state }: SessionResumable) => {
        if (!context.leavingAgent) {
          threads.saveSession(context.threadId, state.harness, state.data);
        }
      },
      notifyReset: ({ context }) => {
        notifySubscribers(notify, context, threads.resetSession(context.threadId, RESET_MESSAGE));
      },
      notifyMcpServerFailed: ({ context }, { message }: Said) => {
        notifySubscribers(notify, context, { type: 'mcp_server_failed', threadId: context.threadId, message });
      },
      // Unhandled, its error would stop the thread too.
      failHarness: raise({ type: 'harness_failed', message: AGENT_STOPPED_MESSAGE }),

      // What began a turn unasked is handled once the turn is under way.
      raiseAgain: raise(({ event }) => event)
    }
  }).createMachine({
    id: 'thread',
    context: ({ input }) => ({
      ...input,
      harness: undefined,
      sessionAgent: undefined,
      sessionProfile: undefined,
      leavingAgent: undefined,
      pending: undefined,
      queue: [],
      toolsUnderWay: [],
      partialReply: '',
      subscribers: [],
      watchers: []
    }),
    initial: 'idle',
    on: {
      subscribe: {
        actions: [
          { type: 'addSubscriber', params: ({ event }) => event },
          { type: 'setLooking', params: ({ event }) => event },
          { type: 'notifySnapshot', params: ({ event }) => event },
          { type: 'markSeen', params: ({ event }) => event }
        ]
      },
      look: {
        actions: [
          { type: 'setLooking', params: ({ event }) => event },
          { type: 'markSeen', params: ({ event }) => event }
        ]
      },
      unsubscribe: { actions: [{ type: 'removeSubscriber', params: ({ event }) => event }, 'checkIdle'] },
      session_resumable: { actions: { type: 'saveSession', params: ({ event }) => event } },
      session_reset: { actions: 'notifyReset' },
      mcp_server_failed: { actions: { type: 'notifyMcpServerFailed', params: ({ event }) => event } },
      // It stopped itself, having sat idle.
      'xstate.done.actor.harness': { actions: ['stopHarness', 'forgetHarness'] },
      'xstate.error.actor.harness': { actions: 'failHarness' },
      thread_deleted: { target: '.closed', actions: 'notifyDeleted' },
      // The server stops: what was said is kept, and the turn stays marked under way, so that a restart can tell.
      close: { target: '.closed', actions: 'saveUnfinished' }
    },
    states: {
      // Between turns. A message starts one, and so does the agent when it begins one unasked.
      idle: {
        on: {
          send: { target: 'running', actions: [{ type: 'setPending', params: ({ event }) => event }, 'saveUserMessage'] },
          agent_replaced: { actions: ['stopHarness', 'forgetHarness'] },
          // Its session knows what was taken out: it ends, and the next one goes back to before that.
          thread_rewound: { actions: ['stopHarness', 'forgetHarness', 'notifyRewound'] },
          turn_started: { target: 'running' },
          text_delta: { target: 'running', actions: 'raiseAgain' },
          text: { target: 'running', actions: 'raiseAgain' },
          tool_started: { target: 'running', actions: 'raiseAgain' },
          trouble: { target: 'running', actions: 'raiseAgain' },
          // A tool can finish after its turn, which begins none: no `turn_ended` would follow.
          tool_finished: { actions: ['clearReply', { type: 'saveToolEnd', params: ({ event }) => event }] },
          turn_ended: [
            {
              guard: 'hasQueued',
              target: 'running',
              actions: [
                'clearReply',
                { type: 'saveTurnResult', params: ({ event }) => event },
                'sendStatusChanged',
                'takeQueued',
                'saveUserMessage'
              ]
            },
            { actions: ['clearReply', { type: 'saveTurnResult', params: ({ event }) => event }, 'sendStatusChanged'] }
          ],
          // Dead between turns, it had finished nothing.
          harness_failed: {
            actions: [
              'stopHarness',
              'forgetHarness',
              'saveUnfinished',
              { type: 'notifyFailure', params: ({ event }) => event },
              'sendStatusChanged'
            ]
          },
          // With no harness, nobody who follows it and no message that waits, the registry can let go of it.
          check_idle: { guard: 'hasNothingLeft', target: 'done' }
        }
      },
      // While the agent is on a turn: what it says is saved and told, and a message waits for the next turn, unless it is asked to go now.
      running: {
        tags: ['working'],
        entry: ['forgetTools', 'saveTurnStarted', 'sendStatusChanged'],
        initial: 'starting',
        on: {
          send: {
            actions: [
              { type: 'queueMessage', params: ({ event }) => event },
              { type: 'notifyQueued', params: ({ event }) => event }
            ]
          },
          // One that waits no longer has its turn by now, which the clients were told: nothing is left to do for it.
          send_now: {
            guard: { type: 'isQueued', params: ({ event }) => event },
            actions: [{ type: 'putNext', params: ({ event }) => event }, 'notifyQueue']
          },
          unqueue: {
            guard: { type: 'isQueued', params: ({ event }) => event },
            actions: [
              { type: 'removeQueued', params: ({ event }) => event },
              { type: 'releaseFiles', params: ({ event }) => event },
              'notifyQueue'
            ]
          },
          agent_replaced: { actions: 'setLeavingAgent' },
          turn_started: { actions: 'clearReply' },
          text_delta: {
            actions: [
              { type: 'notifyDelta', params: ({ event }) => event },
              { type: 'addToReply', params: ({ event }) => event }
            ]
          },
          text: { actions: ['clearReply', { type: 'saveReply', params: ({ event }) => event }] },
          tool_started: {
            actions: [
              'clearReply',
              { type: 'saveToolStart', params: ({ event }) => event },
              { type: 'addTool', params: ({ event }) => event }
            ]
          },
          tool_finished: {
            actions: [
              'clearReply',
              { type: 'saveToolEnd', params: ({ event }) => event },
              { type: 'removeTool', params: ({ event }) => event }
            ]
          },
          trouble: { actions: { type: 'notifyTrouble', params: ({ event }) => event } },
          turn_ended: [
            {
              guard: 'hasQueued',
              target: 'running',
              reenter: true,
              actions: [
                'finishWork',
                'leaveReplacedAgent',
                'clearReply',
                { type: 'saveTurnResult', params: ({ event }) => event },
                'sendStatusChanged',
                'takeQueued',
                'saveUserMessage'
              ]
            },
            {
              target: 'idle',
              actions: [
                'finishWork',
                'leaveReplacedAgent',
                'clearReply',
                { type: 'saveTurnResult', params: ({ event }) => event },
                'sendStatusChanged'
              ]
            }
          ],
          harness_missing: {
            target: 'idle',
            actions: [
              'finishWork',
              'leaveReplacedAgent',
              'clearReply',
              { type: 'notifyFailure', params: ({ event }) => event },
              'sendStatusChanged'
            ]
          },
          harness_failed: {
            target: 'idle',
            actions: [
              'stopHarness',
              'forgetHarness',
              'saveUnfinished',
              'saveTurnFailed',
              'finishWork',
              'leaveReplacedAgent',
              { type: 'notifyFailure', params: ({ event }) => event },
              'sendStatusChanged'
            ]
          }
        },
        states: {
          // The first message of a thread waits for the repositories of its project; any other goes to the agent at once.
          starting: {
            always: [
              { guard: 'lacksRepositories', target: 'checkingOut' },
              { target: 'answering', actions: ['startPending', 'sendPrompt'] }
            ]
          },
          // While the thread gets a worktree of each repository, which leaving the state ends.
          checkingOut: {
            entry: 'notifyCheckout',
            invoke: {
              id: 'checkout',
              src: 'checkout',
              input: ({ context }) => ({ threadId: context.threadId }),
              onDone: { target: 'answering', actions: ['notifyCheckedOut', 'startPending', 'sendPrompt'] },
              onError: {
                actions: ['dropPending', { type: 'failCheckout', params: ({ event }) => ({ message: checkoutFailure(event.error) }) }]
              }
            },
            // No agent has the message yet, so the thread ends the turn itself.
            on: { stop: { actions: ['dropPending', 'endStoppedTurn'] } }
          },
          // A message that is to go now is given to the agent while a tool call is under way, and else with the next one.
          answering: {
            on: {
              stop: { guard: 'hasHarness', target: 'interrupting' },
              send_now: {
                guard: { type: 'isQueuedWithTool', params: ({ event }) => event },
                actions: [{ type: 'putNext', params: ({ event }) => event }, 'handOver']
              },
              tool_started: {
                actions: [
                  'clearReply',
                  { type: 'saveToolStart', params: ({ event }) => event },
                  { type: 'addTool', params: ({ event }) => event },
                  'handOver'
                ]
              }
            }
          },
          // While the agent is asked to stop its turn: it ends the turn itself, or refuses, or is ended once it has had its time.
          // A message that is to go now is given none of this turn: it starts the next.
          interrupting: {
            entry: 'sendInterrupt',
            // An agent that has not ended its turn by then may never: it is ended, and what it wrote kept.
            after: {
              INTERRUPT_TIMEOUT: {
                target: '#thread.idle',
                actions: [
                  'stopHarness',
                  'forgetHarness',
                  'saveUnfinished',
                  'finishWork',
                  'leaveReplacedAgent',
                  { type: 'notifyFailure', params: { message: STOP_TIMEOUT_MESSAGE } },
                  'sendStatusChanged'
                ]
              }
            },
            on: {
              // The agent counts a tool that was stopped as failed, but it was cut short: it never finished, and stays running.
              tool_finished: [
                { guard: { type: 'isToolError', params: ({ event }) => event }, actions: 'clearReply' },
                { actions: ['clearReply', { type: 'saveToolEnd', params: ({ event }) => event }] }
              ],
              interrupt_failed: {
                target: '#thread.idle',
                actions: [
                  'finishWork',
                  'leaveReplacedAgent',
                  'clearReply',
                  { type: 'notifyFailure', params: { message: STOP_FAILED_MESSAGE } },
                  'sendStatusChanged'
                ]
              }
            }
          }
        }
      },
      done: { type: 'final' },
      closed: { type: 'final', entry: ['stopHarness', 'forgetHarness'] }
    }
  });
}

export type ThreadMachine = ReturnType<typeof createThreadMachine>;
