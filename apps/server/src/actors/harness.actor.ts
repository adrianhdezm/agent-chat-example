import { assign, fromCallback, sendParent, sendTo, setup } from 'xstate';

import type { HarnessId } from '@cortex/protocol';

import { machineTypes } from '../helpers/machine-types.helper.ts';
import type { PendingWork } from '../helpers/pending-work.helper.ts';
import { logger } from '../logger.ts';
import type { AgentProfile, Harness, HarnessEvent, HarnessSession, ResumeState } from '../models/harness.model.ts';

/**
 * How long a session may sit between turns before it is closed; the next message continues it. Closing it ends what it left running,
 * such as a command in the background.
 */
export const IDLE_SESSION_MS = 30 * 60_000;

/** What a session is started with: all of it plain data. */
export interface SessionStart {
  readonly threadId: string;
  readonly harnessId: HarnessId;
  readonly profile: AgentProfile;
  readonly cwd: string;
  readonly resumeFrom?: ResumeState;
}

/** What a harness is told by its thread. */
export type HarnessCommand = { readonly type: 'prompt'; readonly content: string } | { readonly type: 'interrupt' };

/** What a harness says of itself, besides what its agent does. */
export type HarnessFailure = { readonly type: 'harness_failed'; readonly message: string } | { readonly type: 'interrupt_failed' };

/**
 * Turns a session's method calls and the loop over its events into events, so that a machine can run it. Each session's close goes
 * into `closing`, for the server to wait for before it stops.
 */
export function sessionFor(harnesses: ReadonlyMap<HarnessId, Harness>, closing: PendingWork) {
  return fromCallback<HarnessCommand, SessionStart, HarnessEvent | HarnessFailure>(({ input, sendBack, receive }) => {
    const { threadId, harnessId, ...options } = input;
    let session: HarnessSession;
    try {
      const harness = harnesses.get(harnessId);
      if (!harness) {
        throw new Error(`No ${harnessId} harness on this server`);
      }
      session = harness.start(options);
    } catch (err) {
      logger.error({ err, threadId }, 'agent did not start');
      sendBack({ type: 'harness_failed', message: 'The agent could not be started' });
      return;
    }
    // Set once its thread lets go of it: whatever the session still says is for nobody.
    const lifetime = { isStopped: false };

    receive((command) => {
      if (command.type === 'prompt') {
        try {
          session.prompt(command.content);
        } catch (err) {
          logger.error({ err, threadId }, 'agent did not start');
          sendBack({ type: 'harness_failed', message: 'The agent could not be started' });
        }
        return;
      }
      session.interrupt().catch((err: unknown) => {
        if (!lifetime.isStopped) {
          logger.error({ err, threadId }, 'agent did not stop');
          sendBack({ type: 'interrupt_failed' });
        }
      });
    });

    void (async () => {
      try {
        for await (const event of session.events) {
          if (lifetime.isStopped) {
            return;
          }
          sendBack(event);
        }
      } catch (err) {
        if (!lifetime.isStopped) {
          logger.error({ err, threadId }, 'agent failed');
        }
      }
      if (!lifetime.isStopped) {
        // The SDK's own message is for the log: it carries the process's raw stderr.
        sendBack({ type: 'harness_failed', message: 'The agent stopped unexpectedly. Your next message starts it again.' });
      }
    })();

    return () => {
      lifetime.isStopped = true;
      closing.add(
        session.close().catch((err: unknown) => {
          logger.error({ err, threadId }, 'agent did not end');
        })
      );
    };
  });
}

/** What a harness is given when it is made. */
export interface HarnessDeps {
  readonly session: ReturnType<typeof sessionFor>;
}

/** What an agent does that shows a turn has begun, though the turn's own start did not come first. */
const TURN_BEGINS = ['turn_started', 'text_delta', 'text', 'tool_started', 'trouble'] as const;

/**
 * One agent's session, for as long as it is kept. `ready` between turns, it stops itself after `IDLE_SESSION_MS` there, which its
 * thread hears as this actor being done. A message makes it `starting` until its turn begins, then `running`. Both SDKs refuse to stop
 * a turn that has not begun, so a stop asked for in `starting` is kept, and asked of the session as the turn begins. Everything the
 * agent does goes to the thread as it is.
 */
export function createHarnessMachine({ session }: HarnessDeps) {
  const machine = setup({
    types: machineTypes<{
      input: SessionStart;
      context: { readonly start: SessionStart; readonly interruptKept: boolean };
      events: HarnessCommand | HarnessEvent | HarnessFailure;
    }>(),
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
  });
  const turnBegins = <T>(transition: T) => Object.fromEntries(TURN_BEGINS.map((type) => [type, transition]));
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
