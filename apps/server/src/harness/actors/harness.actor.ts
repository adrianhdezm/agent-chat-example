import { assign, sendParent, sendTo, setup } from 'xstate';

import { machineTypes } from '../../platform/lib/machine-types.ts';
import { IDLE_SESSION_MS } from '../harness.constants.ts';
import type { SessionStart } from '../harness.interface.ts';
import type { HarnessContext, HarnessMachineEvent } from './harness.context.ts';
import type { sessionFor } from './harness.utils.ts';

/** What a harness is given when it is made. */
export interface HarnessMachineOptions {
  readonly session: ReturnType<typeof sessionFor>;
}

/**
 * One agent's session, for as long as it is kept. `ready` between turns, it stops itself after `IDLE_SESSION_MS` there, which its
 * thread hears as this actor being done. A message makes it `starting` until its turn begins, then `running`. Both SDKs refuse to stop
 * a turn that has not begun, so a stop asked for in `starting` is kept, and asked of the session as the turn begins. Everything the
 * agent does goes to the thread as it is.
 */
export function createHarnessMachine({ session }: HarnessMachineOptions) {
  return setup({
    types: machineTypes<{ input: SessionStart; context: HarnessContext; events: HarnessMachineEvent }>(),
    actors: { session },
    actions: {
      // By id is safe here: an invoked child is there for as long as this machine is.
      forwardToSession: sendTo('session', ({ event }) => event),
      interruptSession: sendTo('session', { type: 'interrupt' }),
      forwardToThread: sendParent(({ event }) => event),
      keepInterrupt: assign({ interruptKept: true }),
      dropInterrupt: assign({ interruptKept: false })
    },
    guards: { isInterruptKept: ({ context }) => context.interruptKept },
    delays: { IDLE_SESSION: IDLE_SESSION_MS }
  }).createMachine({
    id: 'harness',
    context: ({ input }) => ({ start: input, interruptKept: false }),
    invoke: { id: 'session', src: 'session', input: ({ context }) => context.start },
    initial: 'ready',
    on: {
      // A message given during a turn is the session's to take; the thread gives none then.
      prompt: { actions: 'forwardToSession' },
      '*': { actions: 'forwardToThread' }
    },
    states: {
      ready: {
        after: { IDLE_SESSION: { target: 'stopped' } },
        on: {
          prompt: { target: 'starting', actions: 'forwardToSession' },
          // What shows that a turn has begun, though its own start did not come first. Also a turn the agent begins unasked, as
          // when a command it left running ends. Each is written out, so that a tool that reads the machine sees the way in.
          turn_started: { target: 'running', actions: 'forwardToThread' },
          text_delta: { target: 'running', actions: 'forwardToThread' },
          text: { target: 'running', actions: 'forwardToThread' },
          tool_started: { target: 'running', actions: 'forwardToThread' },
          trouble: { target: 'running', actions: 'forwardToThread' }
        }
      },
      starting: {
        on: {
          interrupt: { actions: 'keepInterrupt' },
          // The turn begins: a stop that was kept is asked of the session now.
          turn_started: [
            { guard: 'isInterruptKept', target: 'interrupting', actions: ['forwardToThread', 'dropInterrupt'] },
            { target: 'running', actions: 'forwardToThread' }
          ],
          text_delta: [
            { guard: 'isInterruptKept', target: 'interrupting', actions: ['forwardToThread', 'dropInterrupt'] },
            { target: 'running', actions: 'forwardToThread' }
          ],
          text: [
            { guard: 'isInterruptKept', target: 'interrupting', actions: ['forwardToThread', 'dropInterrupt'] },
            { target: 'running', actions: 'forwardToThread' }
          ],
          tool_started: [
            { guard: 'isInterruptKept', target: 'interrupting', actions: ['forwardToThread', 'dropInterrupt'] },
            { target: 'running', actions: 'forwardToThread' }
          ],
          trouble: [
            { guard: 'isInterruptKept', target: 'interrupting', actions: ['forwardToThread', 'dropInterrupt'] },
            { target: 'running', actions: 'forwardToThread' }
          ],
          turn_ended: { target: 'ready', actions: ['forwardToThread', 'dropInterrupt'] }
        }
      },
      running: {
        on: {
          interrupt: { target: 'interrupting' },
          turn_ended: { target: 'ready', actions: 'forwardToThread' }
        }
      },
      interrupting: {
        entry: 'interruptSession',
        on: { turn_ended: { target: 'ready', actions: 'forwardToThread' } }
      },
      stopped: { type: 'final' }
    }
  });
}

export type HarnessMachine = ReturnType<typeof createHarnessMachine>;
