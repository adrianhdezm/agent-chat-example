import { assertEvent, assign, enqueueActions, raise, sendParent, setup, stopChild } from 'xstate';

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
import type { ThreadContext, ThreadEvent, ThreadInput, ThreadTag } from './thread.context.ts';
import { isForgotten, notifySubscribers } from './thread.utils.ts';

/** What a thread machine is given when it is made. */
export interface ThreadMachineOptions {
  readonly threads: ThreadService;
  readonly harnesses: HarnessService;
  readonly workspace: Workspace;
  /** Tells one client, by the id of its connection. */
  readonly notify: (connectionId: string, event: ServerEvent) => void;
}

/**
 * One thread while the server runs it: `idle` between turns, `running` while its agent is on one, `done` once it has nothing left to
 * do, and `closed` once it is deleted or the server stops. It starts a harness with the first message and keeps it until the harness
 * stops itself, its agent is replaced or the thread closes. It reads and saves only through `ThreadService`, and tells the clients
 * that follow it each event that comes back.
 */
export function createThreadMachine({ threads, harnesses, workspace, notify }: ThreadMachineOptions) {
  return setup({
    types: machineTypes<{ input: ThreadInput; context: ThreadContext; events: ThreadEvent; tags: ThreadTag }>(),
    actors: { harness: harnesses.machine },
    guards: {
      hasHarness: ({ context }) => context.harness !== undefined,
      hasQueued: ({ context }) => context.queue.length > 0,
      hasNothingLeft: ({ context }) => !context.harness && context.subscribers.length === 0 && context.queue.length === 0,
      isToolError: ({ event }) => event.type === 'tool_finished' && event.isError
    },
    delays: { INTERRUPT_TIMEOUT: INTERRUPT_TIMEOUT_MS },
    actions: {
      // Who follows the thread, and what one that comes is told.
      addSubscriber: assign({
        subscribers: ({ context, event }) => {
          assertEvent(event, 'subscribe');
          return [...context.subscribers.filter((id) => id !== event.connectionId), event.connectionId];
        }
      }),
      removeSubscriber: assign({
        subscribers: ({ context, event }) => {
          assertEvent(event, 'unsubscribe');
          return context.subscribers.filter((id) => id !== event.connectionId);
        }
      }),
      /** The messages, turns and tool calls so far, whether the agent is working, its reply so far and the messages that wait. */
      notifySnapshot: ({ context: { threadId, partialReply, queue }, event, self }) => {
        assertEvent(event, 'subscribe');
        notify(event.connectionId, {
          type: 'subscribed',
          threadId,
          ...threads.history(threadId),
          // The thread's state, as a subscribe changes none.
          isWorking: self.getSnapshot().hasTag('working'),
          partialReply: partialReply.trim() === '' ? null : partialReply,
          queuedMessages: [...queue]
        });
      },
      /** What the agent finished is seen once someone opens the thread. */
      markSeen: enqueueActions(({ context: { threadId }, enqueue }) => {
        if (threads.markSeen(threadId)) {
          enqueue.sendParent({ type: 'status_changed', threadId });
        }
      }),

      // What happens to the messages the clients send.
      setPending: assign(({ context, event }) => {
        assertEvent(event, 'send');
        return { pending: { content: event.content, commandId: event.commandId, isForgotten: isForgotten(threads, context) } };
      }),
      takeQueued: assign(({ context }) => {
        const [next, ...rest] = context.queue;
        return next ? { pending: { ...next, isForgotten: isForgotten(threads, context) }, queue: rest } : {};
      }),
      saveUserMessage: ({ context }) => {
        const { pending, threadId } = context;
        if (pending) {
          notifySubscribers(notify, context, threads.addMessage(threadId, 'user', pending.content, pending.commandId));
        }
      },
      queueMessage: assign(({ context, event }) => {
        assertEvent(event, 'send');
        return { queue: [...context.queue, { content: event.content, commandId: event.commandId }] };
      }),
      notifyQueued: ({ context, event }) => {
        assertEvent(event, 'send');
        notifySubscribers(notify, context, {
          type: 'message_queued',
          threadId: context.threadId,
          content: event.content,
          commandId: event.commandId
        });
      },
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
      notifyDelta: ({ context, event }) => {
        assertEvent(event, 'text_delta');
        const reply = context.partialReply + event.text;
        if (reply.trim() !== '') {
          const wasShown = context.partialReply.trim() !== '';
          notifySubscribers(notify, context, { type: 'message_delta', threadId: context.threadId, text: wasShown ? event.text : reply });
        }
      },
      addToReply: assign(({ context, event }) => {
        assertEvent(event, 'text_delta');
        return { partialReply: context.partialReply + event.text };
      }),
      clearReply: assign({ partialReply: '' }),
      saveReply: ({ context, event }) => {
        assertEvent(event, 'text');
        notifySubscribers(notify, context, threads.addMessage(context.threadId, 'assistant', event.text));
      },
      saveToolStart: ({ context, event }) => {
        assertEvent(event, 'tool_started');
        const { toolUseId, toolName, nativeToolName, toolInput } = event;
        notifySubscribers(notify, context, threads.startTool(context.threadId, { toolUseId, toolName, nativeToolName, toolInput }));
      },
      saveToolEnd: ({ context, event }) => {
        assertEvent(event, 'tool_finished');
        notifySubscribers(notify, context, threads.finishTool(context.threadId, event.toolUseId, event.isError));
      },
      notifyTrouble: ({ context, event }) => {
        assertEvent(event, 'trouble');
        logger.warn({ threadId: context.threadId, trouble: event.message }, 'agent is held up');
        notifySubscribers(notify, context, { type: 'agent_trouble', threadId: context.threadId, message: event.message });
      },

      // What starts, ends and fails a turn.
      saveTurnStarted: ({ context }) => {
        notifySubscribers(notify, context, threads.startTurn(context.threadId));
      },
      /** Has the registry say the list of threads changed, once this step is done. */
      sendStatusChanged: sendParent(({ context }) => ({ type: 'status_changed', threadId: context.threadId })),
      saveTurnResult: ({ context, event }) => {
        assertEvent(event, 'turn_ended');
        notifySubscribers(notify, context, threads.endTurn(context.threadId, event.turn));
      },
      /** Ends the turn, seen by whoever follows the thread now. */
      finishWork: ({ context }) => {
        threads.finishWork(context.threadId, context.subscribers.length > 0);
      },
      notifyFailure: ({ context, event }) => {
        assertEvent(event, ['harness_failed', 'harness_missing']);
        notifySubscribers(notify, context, { type: 'agent_failed', threadId: context.threadId, message: event.message });
      },
      /** The agent refused to stop, or did not in time, which ends it. */
      notifyStopFailure: ({ context, event }) => {
        const message = event.type === 'interrupt_failed' ? STOP_FAILED_MESSAGE : STOP_TIMEOUT_MESSAGE;
        notifySubscribers(notify, context, { type: 'agent_failed', threadId: context.threadId, message });
      },
      notifyDeleted: ({ context }) => {
        notifySubscribers(notify, context, { type: 'thread_deleted', threadId: context.threadId });
      },
      checkIdle: raise({ type: 'check_idle' }),

      // What the thread asks of its harness, and what it keeps of it.
      /** Starts a harness for the message on its way, unless one is up, or says why it cannot. */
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
      }),
      // Through the reference, never by id: sending to an id with no child would stop this actor.
      sendPrompt: enqueueActions(({ context, enqueue }) => {
        if (context.pending && context.harness) {
          enqueue.sendTo(context.harness, { type: 'prompt', content: context.pending.content });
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
        enqueue.assign({ harness: undefined, sessionAgent: undefined });
        enqueue.raise({ type: 'check_idle' });
      }),
      setLeavingAgent: assign({ leavingAgent: ({ context }) => context.sessionAgent }),
      /** The session closes after the turn when the thread is with another agent by now. */
      leaveReplacedAgent: enqueueActions(({ context, enqueue }) => {
        if (context.leavingAgent) {
          enqueue.stopChild('harness');
          enqueue.assign({ harness: undefined, sessionAgent: undefined, leavingAgent: undefined });
          enqueue.raise({ type: 'check_idle' });
        }
      }),
      /** What continues the session; what continues the agent before is not for the one after. */
      saveSession: ({ context, event }) => {
        assertEvent(event, 'session_resumable');
        if (!context.leavingAgent) {
          threads.saveSession(context.threadId, event.state.harness, event.state.data);
        }
      },
      notifyReset: ({ context }) => {
        notifySubscribers(notify, context, threads.resetSession(context.threadId, RESET_MESSAGE));
      },
      // Unhandled, its error would stop the thread too.
      failHarness: raise({ type: 'harness_failed', message: AGENT_STOPPED_MESSAGE }),

      // What began a turn unasked is handled once the turn is under way.
      raiseAgain: raise(({ event }) => event)
    }
  }).createMachine({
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
      subscribe: { actions: ['addSubscriber', 'notifySnapshot', 'markSeen'] },
      unsubscribe: { actions: ['removeSubscriber', 'checkIdle'] },
      session_resumable: { actions: 'saveSession' },
      session_reset: { actions: 'notifyReset' },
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
          send: { target: 'running', actions: ['setPending', 'saveUserMessage'] },
          agent_replaced: { actions: ['stopHarness', 'forgetHarness'] },
          turn_started: { target: 'running' },
          text_delta: { target: 'running', actions: 'raiseAgain' },
          text: { target: 'running', actions: 'raiseAgain' },
          tool_started: { target: 'running', actions: 'raiseAgain' },
          trouble: { target: 'running', actions: 'raiseAgain' },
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
          harness_failed: { actions: ['stopHarness', 'forgetHarness', 'saveUnfinished', 'notifyFailure', 'sendStatusChanged'] },
          // With no harness, nobody who follows it and no message that waits, the registry can let go of it.
          check_idle: { guard: 'hasNothingLeft', target: 'done' }
        }
      },
      // While the agent is on a turn: what it says is saved and told, and a message waits for the next turn.
      running: {
        tags: ['working'],
        entry: ['saveTurnStarted', 'sendStatusChanged', 'startPending', 'sendPrompt'],
        initial: 'answering',
        on: {
          send: { actions: ['queueMessage', 'notifyQueued'] },
          agent_replaced: { actions: 'setLeavingAgent' },
          turn_started: { actions: 'clearReply' },
          text_delta: { actions: ['notifyDelta', 'addToReply'] },
          text: { actions: ['clearReply', 'saveReply'] },
          tool_started: { actions: ['clearReply', 'saveToolStart'] },
          tool_finished: { actions: ['clearReply', 'saveToolEnd'] },
          trouble: { actions: 'notifyTrouble' },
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
          harness_missing: {
            target: 'idle',
            actions: ['finishWork', 'leaveReplacedAgent', 'clearReply', 'notifyFailure', 'sendStatusChanged']
          },
          harness_failed: {
            target: 'idle',
            actions: [
              'stopHarness',
              'forgetHarness',
              'saveUnfinished',
              'finishWork',
              'leaveReplacedAgent',
              'notifyFailure',
              'sendStatusChanged'
            ]
          }
        },
        states: {
          answering: { on: { stop: { guard: 'hasHarness', target: 'interrupting' } } },
          // While the agent is asked to stop its turn: it ends the turn itself, or refuses, or is ended once it has had its time.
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
                  'notifyStopFailure',
                  'sendStatusChanged'
                ]
              }
            },
            on: {
              // The agent counts a tool that was stopped as failed, but it was cut short: it never finished, and stays running.
              tool_finished: [{ guard: 'isToolError', actions: 'clearReply' }, { actions: ['clearReply', 'saveToolEnd'] }],
              interrupt_failed: {
                target: '#thread.idle',
                actions: ['finishWork', 'leaveReplacedAgent', 'clearReply', 'notifyStopFailure', 'sendStatusChanged']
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
