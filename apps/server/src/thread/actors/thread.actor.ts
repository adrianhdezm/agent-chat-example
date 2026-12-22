import { type ThreadDeps, threadSetup, withActions } from './thread.utils.ts';

/**
 * One thread while the server runs it: `idle` between turns, `running` while its agent is on one, `done` once it has nothing left to
 * do, and `closed` once it is deleted or the server stops. It starts a harness with the first message and keeps it until the harness
 * stops itself, its agent is replaced or the thread closes. It reads and saves only through `ThreadService`, and tells the clients
 * that follow it each event that comes back.
 */
export function createThreadMachine(deps: ThreadDeps) {
  const machine = withActions(threadSetup(deps), deps);
  // What began a turn unasked is handled once the turn is under way.
  const beginTurn = { target: 'running', actions: machine.raise(({ event }) => event) } as const;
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
          harness_failed: { actions: ['stopHarness', 'forgetHarness', 'saveUnfinished', 'notifyFailure', 'sendStatusChanged'] },
          // With no harness, nobody who follows it and no message that waits, the registry can let go of it.
          check_idle: { guard: 'hasNothingLeft', target: 'done' }
        }
      },
      // While the agent is on a turn: what it says is saved and told, and a message waits for the next turn.
      running: {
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
