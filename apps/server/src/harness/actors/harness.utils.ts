import { assign, fromCallback, sendParent, sendTo, setup } from 'xstate';

import type { HarnessId } from '@cortex/protocol';

import { machineTypes } from '../../platform/lib/machine-types.ts';
import type { PendingWork } from '../../platform/lib/pending-work.ts';
import { logger } from '../../platform/logger.ts';
import { AGENT_STOPPED_MESSAGE, IDLE_SESSION_MS, START_FAILED_MESSAGE, TURN_BEGINS } from '../harness.constants.ts';
import type { Harness, HarnessEvent, HarnessFailure, HarnessSession, SessionStart } from '../harness.interface.ts';
import type { HarnessCommand, HarnessContext, HarnessMachineEvent } from './harness.context.ts';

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
      sendBack({ type: 'harness_failed', message: START_FAILED_MESSAGE });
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
          sendBack({ type: 'harness_failed', message: START_FAILED_MESSAGE });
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
        sendBack({ type: 'harness_failed', message: AGENT_STOPPED_MESSAGE });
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

/** The session the machine runs, what it passes on, and the stop it keeps for a turn that has not begun. */
export function harnessSetup({ session }: HarnessDeps) {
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
  });
}

/** The same transition for each thing an agent does that shows a turn has begun. */
export function turnBegins<T>(transition: T) {
  return Object.fromEntries(TURN_BEGINS.map((type) => [type, transition]));
}
