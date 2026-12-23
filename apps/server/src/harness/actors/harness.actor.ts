import { assign, sendTo, setup } from 'xstate';

import { machineTypes } from '../../platform/lib/machine-types.ts';
import { IDLE_SESSION_MS } from '../harness.constants.ts';
import type { HarnessCommand, HarnessContext, HarnessInput, HarnessMachineEvent, HarnessReport } from './harness.context.ts';
import type { sessionFor } from './harness.utils.ts';

/** What a harness is given when it is made. */
export interface HarnessMachineOptions {
  readonly session: ReturnType<typeof sessionFor>;
}

/**
 * One agent's session, for as long as it is kept. `ready` between turns, it stops itself after `IDLE_SESSION_MS` there, which its
 * thread hears as this actor being done. A message makes it `starting` until its turn begins, then `running`. Both SDKs refuse to stop
 * a turn that has not begun, so a stop asked for in `starting` is kept, and asked of the session as the turn begins. Everything the
 * agent does goes as it is to the actor the harness was started with, its thread.
 */
export function createHarnessMachine({ session }: HarnessMachineOptions) {
  return setup({
    types: machineTypes<{ input: HarnessInput; context: HarnessContext; events: HarnessMachineEvent }>(),
    actors: { session },
    actions: {
      // By id is safe here: an invoked child is there for as long as this machine is.
      forwardToSession: sendTo('session', (_, command: HarnessCommand) => command),
      interruptSession: sendTo('session', { type: 'interrupt' }),
      // Through the reference it was started with, which says what its parent takes.
      forwardToThread: sendTo(
        ({ context }) => context.parent,
        (_, report: HarnessReport) => report
      ),
      keepInterrupt: assign({ interruptKept: true }),
      dropInterrupt: assign({ interruptKept: false })
    },
    guards: { isInterruptKept: ({ context }) => context.interruptKept },
    delays: { IDLE_SESSION: IDLE_SESSION_MS }
  }).createMachine({
    id: 'harness',
    context: ({ input }) => ({ ...input, interruptKept: false }),
    invoke: { id: 'session', src: 'session', input: ({ context }) => context.start },
    initial: 'ready',
    on: {
      // A message given during a turn is the session's to take: the thread gives one then only when it was asked to go now.
      prompt: { actions: { type: 'forwardToSession', params: ({ event }) => event } },
      // What the session does and says goes to the thread, whichever state this is. A command does not: a stop with no turn to stop
      // is dropped here.
      session_resumable: { actions: { type: 'forwardToThread', params: ({ event }) => event } },
      session_reset: { actions: { type: 'forwardToThread', params: ({ event }) => event } },
      turn_started: { actions: { type: 'forwardToThread', params: ({ event }) => event } },
      text_delta: { actions: { type: 'forwardToThread', params: ({ event }) => event } },
      text: { actions: { type: 'forwardToThread', params: ({ event }) => event } },
      tool_started: { actions: { type: 'forwardToThread', params: ({ event }) => event } },
      tool_finished: { actions: { type: 'forwardToThread', params: ({ event }) => event } },
      trouble: { actions: { type: 'forwardToThread', params: ({ event }) => event } },
      turn_ended: { actions: { type: 'forwardToThread', params: ({ event }) => event } },
      harness_failed: { actions: { type: 'forwardToThread', params: ({ event }) => event } },
      interrupt_failed: { actions: { type: 'forwardToThread', params: ({ event }) => event } }
    },
    states: {
      ready: {
        after: { IDLE_SESSION: { target: 'stopped' } },
        on: {
          prompt: { target: 'starting', actions: { type: 'forwardToSession', params: ({ event }) => event } },
          // What shows that a turn has begun, though its own start did not come first. Also a turn the agent begins unasked, as
          // when a command it left running ends. Each is written out, so that a tool that reads the machine sees the way in.
          turn_started: { target: 'running', actions: { type: 'forwardToThread', params: ({ event }) => event } },
          text_delta: { target: 'running', actions: { type: 'forwardToThread', params: ({ event }) => event } },
          text: { target: 'running', actions: { type: 'forwardToThread', params: ({ event }) => event } },
          tool_started: { target: 'running', actions: { type: 'forwardToThread', params: ({ event }) => event } },
          trouble: { target: 'running', actions: { type: 'forwardToThread', params: ({ event }) => event } }
        }
      },
      starting: {
        on: {
          interrupt: { actions: 'keepInterrupt' },
          // The turn begins: a stop that was kept is asked of the session now.
          turn_started: [
            {
              guard: 'isInterruptKept',
              target: 'interrupting',
              actions: [{ type: 'forwardToThread', params: ({ event }) => event }, 'dropInterrupt']
            },
            { target: 'running', actions: { type: 'forwardToThread', params: ({ event }) => event } }
          ],
          text_delta: [
            {
              guard: 'isInterruptKept',
              target: 'interrupting',
              actions: [{ type: 'forwardToThread', params: ({ event }) => event }, 'dropInterrupt']
            },
            { target: 'running', actions: { type: 'forwardToThread', params: ({ event }) => event } }
          ],
          text: [
            {
              guard: 'isInterruptKept',
              target: 'interrupting',
              actions: [{ type: 'forwardToThread', params: ({ event }) => event }, 'dropInterrupt']
            },
            { target: 'running', actions: { type: 'forwardToThread', params: ({ event }) => event } }
          ],
          tool_started: [
            {
              guard: 'isInterruptKept',
              target: 'interrupting',
              actions: [{ type: 'forwardToThread', params: ({ event }) => event }, 'dropInterrupt']
            },
            { target: 'running', actions: { type: 'forwardToThread', params: ({ event }) => event } }
          ],
          trouble: [
            {
              guard: 'isInterruptKept',
              target: 'interrupting',
              actions: [{ type: 'forwardToThread', params: ({ event }) => event }, 'dropInterrupt']
            },
            { target: 'running', actions: { type: 'forwardToThread', params: ({ event }) => event } }
          ],
          turn_ended: { target: 'ready', actions: [{ type: 'forwardToThread', params: ({ event }) => event }, 'dropInterrupt'] }
        }
      },
      running: {
        on: {
          interrupt: { target: 'interrupting' },
          turn_ended: { target: 'ready', actions: { type: 'forwardToThread', params: ({ event }) => event } }
        }
      },
      interrupting: {
        entry: 'interruptSession',
        on: { turn_ended: { target: 'ready', actions: { type: 'forwardToThread', params: ({ event }) => event } } }
      },
      stopped: { type: 'final' }
    }
  });
}

export type HarnessMachine = ReturnType<typeof createHarnessMachine>;
