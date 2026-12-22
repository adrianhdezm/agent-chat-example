import { assertEvent, setup } from 'xstate';

import { HARNESS_NAME, type HarnessId, type ServerEvent } from '@cortex/protocol';

import { toAgentProfile } from '../helpers/agent-instructions.helper.ts';
import { machineTypes } from '../helpers/machine-types.helper.ts';
import { toThreadAgent } from '../helpers/thread-row.helper.ts';
import { logger } from '../logger.ts';
import type { Harness } from '../models/harness.model.ts';
import type { ThreadContext, ThreadEvent } from '../models/live-thread.model.ts';
import type { Workspace } from '../models/workspace.model.ts';
import type { ThreadService } from '../services/thread.service.ts';
import type { HarnessMachine, SessionStart } from './harness.actor.ts';

const RESET_MESSAGE = 'The agent could not pick up this thread where it left off. It goes on without what was said before.';
const STOPPED_MESSAGE = 'The agent stopped unexpectedly. Your next message starts it again.';

/** How long an agent has to end its turn once it is asked to stop, before the thread ends the agent itself. */
export const INTERRUPT_TIMEOUT_MS = 30_000;
const STOP_TIMEOUT_MESSAGE = 'The agent did not stop in time, so it was ended. Your next message starts it again.';

/** What a thread machine is given when it is made. */
export interface ThreadDeps {
  readonly threads: ThreadService;
  readonly harnesses: ReadonlyMap<HarnessId, Harness>;
  readonly workspace: Workspace;
  /** Tells one client, by the id of its connection. */
  readonly tell: (connectionId: string, event: ServerEvent) => void;
  readonly harnessMachine: HarnessMachine;
}

function threadSetup({ harnessMachine }: Pick<ThreadDeps, 'harnessMachine'>) {
  return setup({
    types: machineTypes<{ input: { threadId: string }; context: ThreadContext; events: ThreadEvent }>(),
    actors: { harness: harnessMachine },
    guards: {
      hasHarness: ({ context }) => context.harness !== undefined,
      hasQueued: ({ context }) => context.queue.length > 0,
      hasNothingLeft: ({ context }) => !context.harness && context.subscribers.length === 0 && context.queue.length === 0,
      isToolError: ({ event }) => event.type === 'tool_finished' && event.isError
    },
    delays: { INTERRUPT_TIMEOUT: INTERRUPT_TIMEOUT_MS }
  });
}

type ThreadSetup = ReturnType<typeof threadSetup>;

/** Whether something was said that the agent of the next turn does not know: no harness has it, and none can be continued. */
function isForgotten(threads: ThreadService, { harness, threadId }: ThreadContext): boolean {
  return harness === undefined && !threads.savedSession(threadId) && threads.hasMessages(threadId);
}

/** Tells every client that follows the thread. */
function tellAll({ tell }: ThreadDeps, { subscribers }: ThreadContext, event: ServerEvent): void {
  for (const connectionId of subscribers) {
    tell(connectionId, event);
  }
}

/** Who follows the thread, and what one that comes is told. */
function subscriberActions(base: ThreadSetup, { threads, tell }: ThreadDeps) {
  return {
    addSubscriber: base.assign({
      subscribers: ({ context, event }) => {
        assertEvent(event, 'subscribe');
        return [...context.subscribers.filter((id) => id !== event.connectionId), event.connectionId];
      }
    }),
    removeSubscriber: base.assign({
      subscribers: ({ context, event }) => {
        assertEvent(event, 'unsubscribe');
        return context.subscribers.filter((id) => id !== event.connectionId);
      }
    }),
    /** The messages, turns and tool calls so far, whether the agent is working, its reply so far and the messages that wait. */
    tellSnapshot: base.createAction(({ context: { threadId, partialReply, queue }, event, self }) => {
      assertEvent(event, 'subscribe');
      tell(event.connectionId, {
        type: 'subscribed',
        threadId,
        ...threads.history(threadId),
        // The thread's state, as a subscribe changes none.
        isWorking: self.getSnapshot().matches('running'),
        partialReply: partialReply.trim() === '' ? null : partialReply,
        queuedMessages: [...queue]
      });
    }),
    /** What the agent finished is seen once someone opens the thread. */
    markSeen: base.enqueueActions(({ context: { threadId }, enqueue }) => {
      if (threads.markSeen(threadId)) {
        enqueue.sendParent({ type: 'status_changed', threadId });
      }
    })
  };
}

/** What happens to the messages the clients send. */
function messageActions(base: ThreadSetup, deps: ThreadDeps) {
  const { threads } = deps;
  return {
    setPending: base.assign(({ context, event }) =>
      event.type === 'send'
        ? { pending: { content: event.content, commandId: event.commandId, isForgotten: isForgotten(threads, context) } }
        : {}
    ),
    takeQueued: base.assign(({ context }) => {
      const [next, ...rest] = context.queue;
      return next ? { pending: { ...next, isForgotten: isForgotten(threads, context) }, queue: rest } : {};
    }),
    saveUserMessage: base.createAction(({ context }) => {
      const { pending, threadId } = context;
      if (pending) {
        tellAll(deps, context, threads.addMessage(threadId, 'user', pending.content, pending.commandId));
      }
    }),
    queueMessage: base.assign(({ context, event }) =>
      event.type === 'send' ? { queue: [...context.queue, { content: event.content, commandId: event.commandId }] } : {}
    ),
    tellQueued: base.createAction(({ context, event }) => {
      assertEvent(event, 'send');
      tellAll(deps, context, { type: 'message_queued', threadId: context.threadId, content: event.content, commandId: event.commandId });
    }),
    /** Saves the reply so far, and what waited for it: said all the same, though the agent will not finish the one or answer the other. */
    saveUnfinished: base.enqueueActions(({ context, enqueue }) => {
      const { partialReply, queue, threadId } = context;
      if (partialReply.trim() !== '') {
        enqueue(() => {
          tellAll(deps, context, threads.addMessage(threadId, 'assistant', partialReply));
        });
      }
      for (const { content, commandId } of queue) {
        enqueue(() => {
          tellAll(deps, context, threads.addMessage(threadId, 'user', content, commandId));
        });
      }
      enqueue.assign({ partialReply: '', queue: [] });
    })
  };
}

/** What happens to what the agent writes and does in a turn. */
function replyActions(base: ThreadSetup, deps: ThreadDeps) {
  const { threads } = deps;
  return {
    /** Sends a piece of the reply, once the reply has more than blank space: a blank one never becomes a message. */
    tellDelta: base.createAction(({ context, event }) => {
      assertEvent(event, 'text_delta');
      const reply = context.partialReply + event.text;
      if (reply.trim() !== '') {
        const wasShown = context.partialReply.trim() !== '';
        tellAll(deps, context, { type: 'message_delta', threadId: context.threadId, text: wasShown ? event.text : reply });
      }
    }),
    addToReply: base.assign(({ context, event }) =>
      event.type === 'text_delta' ? { partialReply: context.partialReply + event.text } : {}
    ),
    clearReply: base.assign({ partialReply: '' }),
    saveReply: base.createAction(({ context, event }) => {
      assertEvent(event, 'text');
      tellAll(deps, context, threads.addMessage(context.threadId, 'assistant', event.text));
    }),
    saveToolStart: base.createAction(({ context, event }) => {
      assertEvent(event, 'tool_started');
      const { toolUseId, toolName, nativeToolName, toolInput } = event;
      tellAll(deps, context, threads.startTool(context.threadId, { toolUseId, toolName, nativeToolName, toolInput }));
    }),
    saveToolEnd: base.createAction(({ context, event }) => {
      assertEvent(event, 'tool_finished');
      tellAll(deps, context, threads.finishTool(context.threadId, event.toolUseId, event.isError));
    }),
    tellTrouble: base.createAction(({ context, event }) => {
      assertEvent(event, 'trouble');
      logger.warn({ threadId: context.threadId, trouble: event.message }, 'agent is held up');
      tellAll(deps, context, { type: 'agent_trouble', threadId: context.threadId, message: event.message });
    })
  };
}

/** What starts, ends and fails a turn. */
function turnActions(base: ThreadSetup, deps: ThreadDeps) {
  const { threads } = deps;
  return {
    saveTurnStarted: base.createAction(({ context }) => {
      tellAll(deps, context, threads.startTurn(context.threadId));
    }),
    /** Has the registry say the list of threads changed, once this step is done. */
    sendStatusChanged: base.enqueueActions(({ context, enqueue }) => {
      enqueue.sendParent({ type: 'status_changed', threadId: context.threadId });
    }),
    saveTurnResult: base.createAction(({ context, event }) => {
      assertEvent(event, 'turn_ended');
      tellAll(deps, context, threads.endTurn(context.threadId, event.turn));
    }),
    /** Ends the turn, seen by whoever follows the thread now. */
    finishWork: base.createAction(({ context }) => {
      threads.finishWork(context.threadId, context.subscribers.length > 0);
    }),
    tellFailure: base.createAction(({ context, event }) => {
      assertEvent(event, ['harness_failed', 'harness_missing']);
      tellAll(deps, context, { type: 'agent_failed', threadId: context.threadId, message: event.message });
    }),
    /** The agent refused to stop, or did not in time, which ends it. */
    tellStopFailure: base.createAction(({ context, event }) => {
      const message = event.type === 'interrupt_failed' ? 'The agent could not be stopped' : STOP_TIMEOUT_MESSAGE;
      tellAll(deps, context, { type: 'agent_failed', threadId: context.threadId, message });
    }),
    tellDeleted: base.createAction(({ context }) => {
      tellAll(deps, context, { type: 'thread_deleted', threadId: context.threadId });
    }),
    checkIdle: base.raise({ type: 'check_idle' })
  };
}

/** Starts a harness for the message on its way, unless one is up, or says why it cannot. */
function startPending(base: ThreadSetup, deps: ThreadDeps) {
  const { threads, harnesses, workspace } = deps;
  return base.enqueueActions(({ context, enqueue }) => {
    const { pending, threadId, harness: running } = context;
    if (!pending) {
      return;
    }
    const thread = threads.row(threadId);
    const harness = thread && harnesses.get(thread.harness);
    if (!harness) {
      const message = `This thread runs on ${thread ? HARNESS_NAME[thread.harness] : 'a harness'}, which is not set up on this server.`;
      enqueue.assign({ pending: undefined });
      enqueue.raise({ type: 'harness_missing', message });
      return;
    }
    if (pending.isForgotten) {
      enqueue(() => {
        tellAll(deps, context, { type: 'agent_reset', threadId, message: RESET_MESSAGE });
      });
    }
    if (running) {
      return;
    }
    // Continues the saved session when there is one of this harness.
    const saved = threads.savedSession(threadId);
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
  const { threads } = deps;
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
    // The thread may have nothing left to do without it.
    forgetHarness: base.enqueueActions(({ enqueue }) => {
      enqueue.assign({ harness: undefined, sessionAgent: undefined });
      enqueue.raise({ type: 'check_idle' });
    }),
    setLeavingAgent: base.assign({ leavingAgent: ({ context }) => context.sessionAgent }),
    /** The session closes after the turn when the thread is with another agent by now. */
    leaveReplacedAgent: base.enqueueActions(({ context, enqueue }) => {
      if (context.leavingAgent) {
        enqueue.stopChild('harness');
        enqueue.assign({ harness: undefined, sessionAgent: undefined, leavingAgent: undefined });
        enqueue.raise({ type: 'check_idle' });
      }
    }),
    /** What continues the session; what continues the agent before is not for the one after. */
    saveSession: base.createAction(({ context, event }) => {
      assertEvent(event, 'session_resumable');
      if (!context.leavingAgent) {
        threads.saveSession(context.threadId, event.state.harness, event.state.data);
      }
    }),
    tellReset: base.createAction(({ context }) => {
      tellAll(deps, context, threads.resetSession(context.threadId, RESET_MESSAGE));
    }),
    // Unhandled, its error would stop the thread too.
    failHarness: base.raise({ type: 'harness_failed', message: STOPPED_MESSAGE })
  };
}

function withActions(base: ThreadSetup, deps: ThreadDeps) {
  return base.extend({
    actions: {
      ...subscriberActions(base, deps),
      ...messageActions(base, deps),
      ...replyActions(base, deps),
      ...turnActions(base, deps),
      ...harnessActions(base, deps)
    }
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
          actions: ['clearReply', 'saveTurnResult', 'sendStatusChanged', 'takeQueued', 'saveUserMessage']
        },
        { actions: ['clearReply', 'saveTurnResult', 'sendStatusChanged'] }
      ],
      // Dead between turns, it had finished nothing.
      harness_failed: { actions: ['stopHarness', 'forgetHarness', 'saveUnfinished', 'tellFailure', 'sendStatusChanged'] },
      // With no harness, nobody who follows it and no message that waits, the registry can let go of it.
      check_idle: { guard: 'hasNothingLeft', target: 'done' }
    }
  });
}

/** While the agent is on a turn: what it says is saved and told, and a message waits for the next turn. */
function runningState(machine: ThreadActions) {
  return machine.createStateConfig({
    entry: ['saveTurnStarted', 'sendStatusChanged', 'startPending', 'sendPrompt'],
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
          actions: [
            'finishWork',
            'leaveReplacedAgent',
            'clearReply',
            'saveTurnResult',
            'sendStatusChanged',
            'takeQueued',
            'saveUserMessage'
          ]
        },
        { target: 'idle', actions: ['finishWork', 'leaveReplacedAgent', 'clearReply', 'saveTurnResult', 'sendStatusChanged'] }
      ],
      harness_missing: { target: 'idle', actions: ['finishWork', 'leaveReplacedAgent', 'clearReply', 'tellFailure', 'sendStatusChanged'] },
      harness_failed: {
        target: 'idle',
        actions: ['stopHarness', 'forgetHarness', 'saveUnfinished', 'finishWork', 'leaveReplacedAgent', 'tellFailure', 'sendStatusChanged']
      }
    },
    states: {
      answering: { on: { stop: { guard: 'hasHarness', target: 'interrupting' } } },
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
              'tellStopFailure',
              'sendStatusChanged'
            ]
          }
        },
        on: {
          // The agent counts a tool that was stopped as failed, but it was cut short: it never finished, and stays running.
          tool_finished: [{ guard: 'isToolError', actions: 'clearReply' }, { actions: ['clearReply', 'saveToolEnd'] }],
          interrupt_failed: {
            target: '#thread.idle',
            actions: ['finishWork', 'leaveReplacedAgent', 'clearReply', 'tellStopFailure', 'sendStatusChanged']
          }
        }
      }
    }
  });
}

/**
 * One thread while the server runs it: `idle` between turns, `running` while its agent is on one, `done` once it has nothing left to
 * do, and `closed` once it is deleted or the server stops. It starts a harness with the first message and keeps it until the harness
 * stops itself, its agent is replaced or the thread closes. It reads and saves only through `ThreadService`, and tells the clients
 * that follow it each event that comes back.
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
      subscribers: []
    }),
    initial: 'idle',
    on: {
      subscribe: { actions: ['addSubscriber', 'tellSnapshot', 'markSeen'] },
      unsubscribe: { actions: ['removeSubscriber', 'checkIdle'] },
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
      done: { type: 'final' },
      closed: { type: 'final', entry: ['stopHarness', 'forgetHarness'] }
    }
  });
}

export type ThreadMachine = ReturnType<typeof createThreadMachine>;
