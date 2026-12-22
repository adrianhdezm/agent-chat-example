import { type ActorRefFrom, assertEvent, setup } from 'xstate';

import { HARNESS_NAME, type HarnessId, type QueuedMessage, type ServerEvent, type ThreadAgent } from '@cortex/protocol';

import { toAgentProfile } from '../helpers/agent-instructions.helper.ts';
import { machineTypes } from '../helpers/machine-types.helper.ts';
import { toThreadAgent } from '../helpers/thread-row.helper.ts';
import { logger } from '../logger.ts';
import type { Harness, HarnessEvent } from '../models/harness.model.ts';
import type { Workspace } from '../models/workspace.model.ts';
import type { LiveThreadService } from '../services/live-thread.service.ts';
import type { HarnessFailure, HarnessMachine, SessionStart } from './harness.actor.ts';

const RESET_MESSAGE = 'The agent could not pick up this thread where it left off. It goes on without what was said before.';
const STOPPED_MESSAGE = 'The agent stopped unexpectedly. Your next message starts it again.';

/** A message on its way to the agent, and whether the agent will not know what was said before it. */
interface Pending extends QueuedMessage {
  readonly isForgotten: boolean;
}

export interface ThreadContext {
  readonly threadId: string;
  /** The harness actor, while one is up. */
  readonly harness: ActorRefFrom<HarnessMachine> | undefined;
  /** The agent the harness was started for. */
  readonly sessionAgent: ThreadAgent | undefined;
  /** The agent that is finishing a turn after the thread was moved to another one. */
  readonly leavingAgent: ThreadAgent | undefined;
  readonly pending: Pending | undefined;
  /**
   * Messages that wait for the agent's turn to end, each then saved and given a turn of its own. The agent does not have them yet: it
   * would answer one within the turn it is on. Saved at once, they would come before the reply they wait for.
   */
  readonly queue: readonly QueuedMessage[];
  /** What the agent has written so far of the reply it is writing, empty between replies. */
  readonly partialReply: string;
  /** How many times the thread's status may have changed, which whoever runs it announces once the change is done. */
  readonly statusChanges: number;
}

export type ThreadEvent =
  | { readonly type: 'send'; readonly content: string; readonly commandId: string }
  | { readonly type: 'stop' }
  | { readonly type: 'agent_replaced' }
  | { readonly type: 'thread_deleted' }
  | { readonly type: 'close' }
  | { readonly type: 'harness_missing'; readonly message: string }
  | HarnessEvent
  | HarnessFailure;

/** What a thread machine is given when it is made. */
export interface ThreadDeps {
  readonly live: LiveThreadService;
  readonly harnesses: ReadonlyMap<HarnessId, Harness>;
  readonly workspace: Workspace;
  /** Tells every client that follows the thread. */
  readonly tell: (event: ServerEvent) => void;
  /** Whether a client follows the thread now, which makes the end of a turn seen. */
  readonly isFollowed: () => boolean;
  readonly harnessMachine: HarnessMachine;
}

function threadSetup({ harnessMachine }: Pick<ThreadDeps, 'harnessMachine'>) {
  return setup({
    types: machineTypes<{ input: { threadId: string }; context: ThreadContext; events: ThreadEvent }>(),
    actors: { harness: harnessMachine },
    guards: {
      hasHarness: ({ context }) => context.harness !== undefined,
      hasQueued: ({ context }) => context.queue.length > 0,
      isToolError: ({ event }) => event.type === 'tool_finished' && event.isError
    }
  });
}

type ThreadSetup = ReturnType<typeof threadSetup>;

/** Whether something was said that the agent of the next turn does not know: no harness has it, and none can be continued. */
function isForgotten(live: LiveThreadService, { harness, threadId }: ThreadContext): boolean {
  return harness === undefined && !live.savedSession(threadId) && live.hasMessages(threadId);
}

/** What happens to the messages the clients send. */
function messageActions(base: ThreadSetup, { live, tell }: ThreadDeps) {
  return {
    setPending: base.assign({
      pending: ({ context, event }) => {
        assertEvent(event, 'send');
        return { content: event.content, commandId: event.commandId, isForgotten: isForgotten(live, context) };
      }
    }),
    takeQueued: base.assign(({ context }) => {
      const [next, ...rest] = context.queue;
      return next ? { pending: { ...next, isForgotten: isForgotten(live, context) }, queue: rest } : {};
    }),
    saveUserMessage: base.createAction(({ context: { pending, threadId } }) => {
      if (pending) {
        tell(live.addMessage(threadId, 'user', pending.content, pending.commandId));
      }
    }),
    queueMessage: base.assign({
      queue: ({ context, event }) => {
        assertEvent(event, 'send');
        return [...context.queue, { content: event.content, commandId: event.commandId }];
      }
    }),
    tellQueued: base.createAction(({ context, event }) => {
      assertEvent(event, 'send');
      tell({ type: 'message_queued', threadId: context.threadId, content: event.content, commandId: event.commandId });
    }),
    /** Saves the reply so far, and what waited for it: said all the same, though the agent will not finish the one or answer the other. */
    saveUnfinished: base.enqueueActions(({ context: { partialReply, queue, threadId }, enqueue }) => {
      if (partialReply.trim() !== '') {
        enqueue(() => {
          tell(live.addMessage(threadId, 'assistant', partialReply));
        });
      }
      for (const { content, commandId } of queue) {
        enqueue(() => {
          tell(live.addMessage(threadId, 'user', content, commandId));
        });
      }
      enqueue.assign({ partialReply: '', queue: [] });
    })
  };
}

/** What happens to what the agent writes and does in a turn. */
function replyActions(base: ThreadSetup, { live, tell }: ThreadDeps) {
  return {
    /** Sends a piece of the reply, once the reply has more than blank space: a blank one never becomes a message. */
    tellDelta: base.createAction(({ context, event }) => {
      assertEvent(event, 'text_delta');
      const reply = context.partialReply + event.text;
      if (reply.trim() !== '') {
        const wasShown = context.partialReply.trim() !== '';
        tell({ type: 'message_delta', threadId: context.threadId, text: wasShown ? event.text : reply });
      }
    }),
    addToReply: base.assign({
      partialReply: ({ context, event }) => {
        assertEvent(event, 'text_delta');
        return context.partialReply + event.text;
      }
    }),
    clearReply: base.assign({ partialReply: '' }),
    saveReply: base.createAction(({ context, event }) => {
      assertEvent(event, 'text');
      tell(live.addMessage(context.threadId, 'assistant', event.text));
    }),
    saveToolStart: base.createAction(({ context, event }) => {
      assertEvent(event, 'tool_started');
      const { toolUseId, toolName, nativeToolName, toolInput } = event;
      tell(live.startTool(context.threadId, { toolUseId, toolName, nativeToolName, toolInput }));
    }),
    saveToolEnd: base.createAction(({ context, event }) => {
      assertEvent(event, 'tool_finished');
      tell(live.finishTool(context.threadId, event.toolUseId, event.isError));
    }),
    tellTrouble: base.createAction(({ context: { threadId }, event }) => {
      assertEvent(event, 'trouble');
      logger.warn({ threadId, trouble: event.message }, 'agent is held up');
      tell({ type: 'agent_trouble', threadId, message: event.message });
    })
  };
}

/** What starts, ends and fails a turn. */
function turnActions(base: ThreadSetup, { live, tell, isFollowed }: ThreadDeps) {
  return {
    saveTurnStarted: base.createAction(({ context }) => {
      tell(live.startTurn(context.threadId));
    }),
    noteStatusChange: base.assign({ statusChanges: ({ context }) => context.statusChanges + 1 }),
    saveTurnResult: base.createAction(({ context, event }) => {
      assertEvent(event, 'turn_ended');
      tell(live.endTurn(context.threadId, event.turn));
    }),
    /** Ends the turn, seen by whoever follows the thread now. */
    finishWork: base.createAction(({ context }) => {
      live.finishWork(context.threadId, isFollowed());
    }),
    tellFailure: base.createAction(({ context, event }) => {
      assertEvent(event, ['harness_failed', 'harness_missing']);
      tell({ type: 'agent_failed', threadId: context.threadId, message: event.message });
    }),
    tellStopFailure: base.createAction(({ context }) => {
      tell({ type: 'agent_failed', threadId: context.threadId, message: 'The agent could not be stopped' });
    }),
    tellDeleted: base.createAction(({ context }) => {
      tell({ type: 'thread_deleted', threadId: context.threadId });
    })
  };
}

/** Starts a harness for the message on its way, unless one is up, or says why it cannot. */
function startPending(base: ThreadSetup, { live, harnesses, workspace, tell }: ThreadDeps) {
  return base.enqueueActions(({ context: { pending, threadId, harness: running }, enqueue }) => {
    if (!pending) {
      return;
    }
    const thread = live.thread(threadId);
    const harness = thread && harnesses.get(thread.harness);
    if (!harness) {
      const message = `This thread runs on ${thread ? HARNESS_NAME[thread.harness] : 'a harness'}, which is not set up on this server.`;
      enqueue.assign({ pending: undefined });
      enqueue.raise({ type: 'harness_missing', message });
      return;
    }
    if (pending.isForgotten) {
      enqueue(() => {
        tell({ type: 'agent_reset', threadId, message: RESET_MESSAGE });
      });
    }
    if (running) {
      return;
    }
    // Continues the saved session when there is one of this harness.
    const saved = live.savedSession(threadId);
    const resumeFrom = saved?.harness === harness.id ? { resumeFrom: { harness: saved.harness, data: saved.resumeState } } : {};
    enqueue.assign({
      harness: ({ spawn }) => {
        const start: SessionStart = {
          threadId,
          harnessId: harness.id,
          profile: toAgentProfile(thread),
          cwd: workspace.open(threadId),
          ...resumeFrom
        };
        return spawn('harness', { id: 'harness', input: start });
      },
      sessionAgent: toThreadAgent(thread)
    });
  });
}

/** What the thread asks of its harness, and what it keeps of it. */
function harnessActions(base: ThreadSetup, deps: ThreadDeps) {
  const { live, tell } = deps;
  return {
    startPending: startPending(base, deps),
    // Through the reference, never by id: sending to an id with no child would stop this actor.
    sendPrompt: base.enqueueActions(({ context, enqueue }) => {
      if (context.pending && context.harness) {
        enqueue.sendTo(context.harness, { type: 'prompt', content: context.pending.content });
      }
      enqueue.assign({ pending: undefined });
    }),
    sendInterrupt: base.enqueueActions(({ context, enqueue }) => {
      if (context.harness) {
        enqueue.sendTo(context.harness, { type: 'interrupt' });
      }
    }),
    // Forgetting a child is always these two together: a finished child is not removed for you.
    stopHarness: base.enqueueActions(({ enqueue }) => {
      enqueue.stopChild('harness');
    }),
    forgetHarness: base.assign({ harness: undefined, sessionAgent: undefined }),
    setLeavingAgent: base.assign({ leavingAgent: ({ context }) => context.sessionAgent }),
    /** The session closes after the turn when the thread is with another agent by now. */
    leaveReplacedAgent: base.enqueueActions(({ context, enqueue }) => {
      if (context.leavingAgent) {
        enqueue.stopChild('harness');
        enqueue.assign({ harness: undefined, sessionAgent: undefined, leavingAgent: undefined });
      }
    }),
    /** What continues the session; what continues the agent before is not for the one after. */
    saveSession: base.createAction(({ context, event }) => {
      assertEvent(event, 'session_resumable');
      if (!context.leavingAgent) {
        live.saveSession(context.threadId, event.state.harness, event.state.data);
      }
    }),
    tellReset: base.createAction(({ context }) => {
      tell(live.resetSession(context.threadId, RESET_MESSAGE));
    }),
    // Unhandled, its error would stop the thread too.
    failHarness: base.raise({ type: 'harness_failed', message: STOPPED_MESSAGE })
  };
}

function withActions(base: ThreadSetup, deps: ThreadDeps) {
  return base.extend({
    actions: { ...messageActions(base, deps), ...replyActions(base, deps), ...turnActions(base, deps), ...harnessActions(base, deps) }
  });
}

type ThreadActions = ReturnType<typeof withActions>;

/** Between turns. A message starts one, and so does the agent when it begins one unasked. */
function idleState(machine: ThreadActions) {
  // What began a turn unasked is handled once the turn is under way.
  const beginTurn = { target: 'running', actions: machine.raise(({ event }) => event) } as const;
  return machine.createStateConfig({
    on: {
      send: { target: 'running', actions: ['setPending', 'saveUserMessage'] },
      agent_replaced: { actions: ['stopHarness', 'forgetHarness'] },
      turn_started: 'running',
      text_delta: beginTurn,
      text: beginTurn,
      tool_started: beginTurn,
      trouble: beginTurn,
      // A tool can finish after its turn, which begins none: no `turn_ended` would follow.
      tool_finished: { actions: ['clearReply', 'saveToolEnd'] },
      turn_ended: [
        {
          guard: 'hasQueued',
          target: 'running',
          actions: ['clearReply', 'saveTurnResult', 'noteStatusChange', 'takeQueued', 'saveUserMessage']
        },
        { actions: ['clearReply', 'saveTurnResult', 'noteStatusChange'] }
      ],
      // Dead between turns, it had finished nothing.
      harness_failed: { actions: ['stopHarness', 'forgetHarness', 'saveUnfinished', 'tellFailure', 'noteStatusChange'] }
    }
  });
}

/** While the agent is on a turn: what it says is saved and told, and a message waits for the next turn. */
function runningState(machine: ThreadActions) {
  return machine.createStateConfig({
    entry: ['saveTurnStarted', 'noteStatusChange', 'startPending', 'sendPrompt'],
    initial: 'answering',
    on: {
      send: { actions: ['queueMessage', 'tellQueued'] },
      agent_replaced: { actions: 'setLeavingAgent' },
      turn_started: { actions: 'clearReply' },
      text_delta: { actions: ['tellDelta', 'addToReply'] },
      text: { actions: ['clearReply', 'saveReply'] },
      tool_started: { actions: ['clearReply', 'saveToolStart'] },
      tool_finished: { actions: ['clearReply', 'saveToolEnd'] },
      trouble: { actions: 'tellTrouble' },
      turn_ended: [
        {
          guard: 'hasQueued',
          target: 'running',
          reenter: true,
          actions: ['finishWork', 'leaveReplacedAgent', 'clearReply', 'saveTurnResult', 'noteStatusChange', 'takeQueued', 'saveUserMessage']
        },
        { target: 'idle', actions: ['finishWork', 'leaveReplacedAgent', 'clearReply', 'saveTurnResult', 'noteStatusChange'] }
      ],
      harness_missing: { target: 'idle', actions: ['finishWork', 'leaveReplacedAgent', 'clearReply', 'tellFailure', 'noteStatusChange'] },
      harness_failed: {
        target: 'idle',
        actions: ['stopHarness', 'forgetHarness', 'saveUnfinished', 'finishWork', 'leaveReplacedAgent', 'tellFailure', 'noteStatusChange']
      }
    },
    states: {
      answering: { on: { stop: { guard: 'hasHarness', target: 'interrupting' } } },
      interrupting: {
        entry: 'sendInterrupt',
        on: {
          // The agent counts a tool that was stopped as failed, but it was cut short: it never finished, and stays running.
          tool_finished: [{ guard: 'isToolError', actions: 'clearReply' }, { actions: ['clearReply', 'saveToolEnd'] }],
          interrupt_failed: {
            target: '#thread.idle',
            actions: ['finishWork', 'leaveReplacedAgent', 'clearReply', 'tellStopFailure', 'noteStatusChange']
          }
        }
      }
    }
  });
}

/**
 * One thread while the server runs it: `idle` between turns, `running` while its agent is on one, and `closed` once it is deleted or
 * the server stops. It starts a harness with the first message and keeps it until the harness stops itself, its agent is replaced or
 * the thread closes. It reads and saves only through `LiveThreadService`, and tells its clients each event that comes back.
 */
export function createThreadMachine(deps: ThreadDeps) {
  const machine = withActions(threadSetup(deps), deps);
  return machine.createMachine({
    id: 'thread',
    context: ({ input }) => ({
      threadId: input.threadId,
      harness: undefined,
      sessionAgent: undefined,
      leavingAgent: undefined,
      pending: undefined,
      queue: [],
      partialReply: '',
      statusChanges: 0
    }),
    initial: 'idle',
    on: {
      session_resumable: { actions: 'saveSession' },
      session_reset: { actions: 'tellReset' },
      // It stopped itself, having sat idle.
      'xstate.done.actor.harness': { actions: ['stopHarness', 'forgetHarness'] },
      'xstate.error.actor.harness': { actions: 'failHarness' },
      thread_deleted: { target: '.closed', actions: 'tellDeleted' },
      // The server stops: what was said is kept, and the turn stays marked under way, so that a restart can tell.
      close: { target: '.closed', actions: 'saveUnfinished' }
    },
    states: {
      idle: idleState(machine),
      running: runningState(machine),
      closed: { type: 'final', entry: ['stopHarness', 'forgetHarness'] }
    }
  });
}

export type ThreadMachine = ReturnType<typeof createThreadMachine>;
