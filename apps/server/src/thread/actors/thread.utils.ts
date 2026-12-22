import { assertEvent, setup } from 'xstate';

import { HARNESS_NAME, type ServerEvent } from '@cortex/protocol';

import { AGENT_STOPPED_MESSAGE } from '../../harness/harness.constants.ts';
import type { SessionStart } from '../../harness/harness.interface.ts';
import type { HarnessService } from '../../harness/harness.service.ts';
import { machineTypes } from '../../platform/lib/machine-types.ts';
import { logger } from '../../platform/logger.ts';
import { toAgentProfile } from '../helpers/agent-profile.helper.ts';
import { toThreadAgent } from '../storage/thread.mapper.ts';
import { INTERRUPT_TIMEOUT_MS, RESET_MESSAGE, STOP_FAILED_MESSAGE, STOP_TIMEOUT_MESSAGE } from '../thread.constants.ts';
import type { ThreadService } from '../thread.service.ts';
import type { Workspace } from '../workspace.service.ts';
import type { ThreadContext, ThreadEvent, ThreadInput } from './thread.context.ts';

/** What a thread machine is given when it is made. */
export interface ThreadDeps {
  readonly threads: ThreadService;
  readonly harnesses: HarnessService;
  readonly workspace: Workspace;
  /** Tells one client, by the id of its connection. */
  readonly notify: (connectionId: string, event: ServerEvent) => void;
}

/** What a thread machine runs and checks, before its actions. */
export function threadSetup({ harnesses }: Pick<ThreadDeps, 'harnesses'>) {
  return setup({
    types: machineTypes<{ input: ThreadInput; context: ThreadContext; events: ThreadEvent }>(),
    actors: { harness: harnesses.machine },
    guards: {
      hasHarness: ({ context }) => context.harness !== undefined,
      hasQueued: ({ context }) => context.queue.length > 0,
      hasNothingLeft: ({ context }) => !context.harness && context.subscribers.length === 0 && context.queue.length === 0,
      isToolError: ({ event }) => event.type === 'tool_finished' && event.isError
    },
    delays: { INTERRUPT_TIMEOUT: INTERRUPT_TIMEOUT_MS }
  });
}

export type ThreadSetup = ReturnType<typeof threadSetup>;

/** Whether something was said that the agent of the next turn does not know: no harness has it, and none can be continued. */
function isForgotten(threads: ThreadService, { harness, threadId }: ThreadContext): boolean {
  return harness === undefined && !threads.savedSession(threadId) && threads.hasMessages(threadId);
}

/** Tells every client that follows the thread. */
function notifySubscribers({ notify }: ThreadDeps, { subscribers }: ThreadContext, event: ServerEvent): void {
  for (const connectionId of subscribers) {
    notify(connectionId, event);
  }
}

/** Who follows the thread, and what one that comes is told. */
function subscriberActions(base: ThreadSetup, { threads, notify }: ThreadDeps) {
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
    notifySnapshot: base.createAction(({ context: { threadId, partialReply, queue }, event, self }) => {
      assertEvent(event, 'subscribe');
      notify(event.connectionId, {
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
        notifySubscribers(deps, context, threads.addMessage(threadId, 'user', pending.content, pending.commandId));
      }
    }),
    queueMessage: base.assign(({ context, event }) =>
      event.type === 'send' ? { queue: [...context.queue, { content: event.content, commandId: event.commandId }] } : {}
    ),
    notifyQueued: base.createAction(({ context, event }) => {
      assertEvent(event, 'send');
      notifySubscribers(deps, context, {
        type: 'message_queued',
        threadId: context.threadId,
        content: event.content,
        commandId: event.commandId
      });
    }),
    /** Saves the reply so far, and what waited for it: said all the same, though the agent will not finish the one or answer the other. */
    saveUnfinished: base.enqueueActions(({ context, enqueue }) => {
      const { partialReply, queue, threadId } = context;
      if (partialReply.trim() !== '') {
        enqueue(() => {
          notifySubscribers(deps, context, threads.addMessage(threadId, 'assistant', partialReply));
        });
      }
      for (const { content, commandId } of queue) {
        enqueue(() => {
          notifySubscribers(deps, context, threads.addMessage(threadId, 'user', content, commandId));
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
    notifyDelta: base.createAction(({ context, event }) => {
      assertEvent(event, 'text_delta');
      const reply = context.partialReply + event.text;
      if (reply.trim() !== '') {
        const wasShown = context.partialReply.trim() !== '';
        notifySubscribers(deps, context, { type: 'message_delta', threadId: context.threadId, text: wasShown ? event.text : reply });
      }
    }),
    addToReply: base.assign(({ context, event }) =>
      event.type === 'text_delta' ? { partialReply: context.partialReply + event.text } : {}
    ),
    clearReply: base.assign({ partialReply: '' }),
    saveReply: base.createAction(({ context, event }) => {
      assertEvent(event, 'text');
      notifySubscribers(deps, context, threads.addMessage(context.threadId, 'assistant', event.text));
    }),
    saveToolStart: base.createAction(({ context, event }) => {
      assertEvent(event, 'tool_started');
      const { toolUseId, toolName, nativeToolName, toolInput } = event;
      notifySubscribers(deps, context, threads.startTool(context.threadId, { toolUseId, toolName, nativeToolName, toolInput }));
    }),
    saveToolEnd: base.createAction(({ context, event }) => {
      assertEvent(event, 'tool_finished');
      notifySubscribers(deps, context, threads.finishTool(context.threadId, event.toolUseId, event.isError));
    }),
    notifyTrouble: base.createAction(({ context, event }) => {
      assertEvent(event, 'trouble');
      logger.warn({ threadId: context.threadId, trouble: event.message }, 'agent is held up');
      notifySubscribers(deps, context, { type: 'agent_trouble', threadId: context.threadId, message: event.message });
    })
  };
}

/** What starts, ends and fails a turn. */
function turnActions(base: ThreadSetup, deps: ThreadDeps) {
  const { threads } = deps;
  return {
    saveTurnStarted: base.createAction(({ context }) => {
      notifySubscribers(deps, context, threads.startTurn(context.threadId));
    }),
    /** Has the registry say the list of threads changed, once this step is done. */
    sendStatusChanged: base.enqueueActions(({ context, enqueue }) => {
      enqueue.sendParent({ type: 'status_changed', threadId: context.threadId });
    }),
    saveTurnResult: base.createAction(({ context, event }) => {
      assertEvent(event, 'turn_ended');
      notifySubscribers(deps, context, threads.endTurn(context.threadId, event.turn));
    }),
    /** Ends the turn, seen by whoever follows the thread now. */
    finishWork: base.createAction(({ context }) => {
      threads.finishWork(context.threadId, context.subscribers.length > 0);
    }),
    notifyFailure: base.createAction(({ context, event }) => {
      assertEvent(event, ['harness_failed', 'harness_missing']);
      notifySubscribers(deps, context, { type: 'agent_failed', threadId: context.threadId, message: event.message });
    }),
    /** The agent refused to stop, or did not in time, which ends it. */
    notifyStopFailure: base.createAction(({ context, event }) => {
      const message = event.type === 'interrupt_failed' ? STOP_FAILED_MESSAGE : STOP_TIMEOUT_MESSAGE;
      notifySubscribers(deps, context, { type: 'agent_failed', threadId: context.threadId, message });
    }),
    notifyDeleted: base.createAction(({ context }) => {
      notifySubscribers(deps, context, { type: 'thread_deleted', threadId: context.threadId });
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
    const thread = threads.find(threadId);
    if (!thread || !harnesses.has(thread.harness)) {
      const message = `This thread runs on ${thread ? HARNESS_NAME[thread.harness] : 'a harness'}, which is not set up on this server.`;
      enqueue.assign({ pending: undefined });
      enqueue.raise({ type: 'harness_missing', message });
      return;
    }
    if (pending.isForgotten) {
      enqueue(() => {
        notifySubscribers(deps, context, { type: 'agent_reset', threadId, message: RESET_MESSAGE });
      });
    }
    if (running) {
      return;
    }
    // Continues the saved session when there is one of this harness.
    const saved = threads.savedSession(threadId);
    const resumeFrom = saved?.harness === thread.harness ? { resumeFrom: { harness: saved.harness, data: saved.resumeState } } : {};
    enqueue.assign({
      harness: ({ spawn }) => {
        const start: SessionStart = {
          threadId,
          harnessId: thread.harness,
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
    notifyReset: base.createAction(({ context }) => {
      notifySubscribers(deps, context, threads.resetSession(context.threadId, RESET_MESSAGE));
    }),
    // Unhandled, its error would stop the thread too.
    failHarness: base.raise({ type: 'harness_failed', message: AGENT_STOPPED_MESSAGE })
  };
}

/** The setup of a thread machine with everything it does. */
export function withActions(base: ThreadSetup, deps: ThreadDeps) {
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

export type ThreadActions = ReturnType<typeof withActions>;
