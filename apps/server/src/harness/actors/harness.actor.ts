import { type HarnessDeps, harnessSetup, turnBegins } from './harness.utils.ts';

/**
 * One agent's session, for as long as it is kept. `ready` between turns, it stops itself after `IDLE_SESSION_MS` there, which its
 * thread hears as this actor being done. A message makes it `starting` until its turn begins, then `running`. Both SDKs refuse to stop
 * a turn that has not begun, so a stop asked for in `starting` is kept, and asked of the session as the turn begins. Everything the
 * agent does goes to the thread as it is.
 */
export function createHarnessMachine(deps: HarnessDeps) {
  const machine = harnessSetup(deps);
  return machine.createMachine({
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
        after: { IDLE_SESSION: 'stopped' },
        on: {
          prompt: { target: 'starting', actions: 'forwardToSession' },
          // Also a turn the agent begins unasked, as when a command it left running ends.
          ...turnBegins({ target: 'running', actions: 'forwardToThread' })
        }
      },
      starting: {
        on: {
          interrupt: { actions: 'keepInterrupt' },
          ...turnBegins([
            { guard: 'isInterruptKept', target: 'interrupting', actions: ['forwardToThread', 'dropInterrupt'] },
            { target: 'running', actions: 'forwardToThread' }
          ]),
          turn_ended: { target: 'ready', actions: ['forwardToThread', 'dropInterrupt'] }
        }
      },
      running: {
        on: {
          interrupt: 'interrupting',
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
