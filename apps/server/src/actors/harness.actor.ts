import { fromCallback, sendParent, sendTo, setup } from 'xstate';

import type { HarnessId } from '@cortex/protocol';

import { machineTypes } from '../helpers/machine-types.helper.ts';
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

/** Turns a session's method calls and the loop over its events into events, so that a machine can run it. */
export function sessionFor(harnesses: ReadonlyMap<HarnessId, Harness>) {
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
      session.close();
    };
  });
}

/** What a harness is given when it is made. */
export interface HarnessDeps {
  readonly session: ReturnType<typeof sessionFor>;
}

/**
 * One agent's session, for as long as it is kept: `busy` while its agent works, `ready` between turns, and `stopped` once it has sat
 * ready for `IDLE_SESSION_MS`, which its thread hears as this actor being done. Everything the agent does goes to the thread as it is.
 */
export function createHarnessMachine({ session }: HarnessDeps) {
  return setup({
    types: machineTypes<{
      input: SessionStart;
      context: { readonly start: SessionStart };
      events: HarnessCommand | HarnessEvent | HarnessFailure;
    }>(),
    actors: { session },
    actions: {
      // By id is safe here: an invoked child is there for as long as this machine is.
      forwardToSession: sendTo('session', ({ event }) => event),
      forwardToThread: sendParent(({ event }) => event)
    },
    delays: { IDLE_SESSION: IDLE_SESSION_MS }
  }).createMachine({
    context: ({ input }) => ({ start: input }),
    invoke: { id: 'session', src: 'session', input: ({ context }) => context.start },
    initial: 'ready',
    on: {
      prompt: { target: '.busy', actions: 'forwardToSession' },
      interrupt: { actions: 'forwardToSession' },
      '*': { actions: 'forwardToThread' }
    },
    states: {
      ready: {
        after: { IDLE_SESSION: 'stopped' },
        // Also a turn the agent begins unasked, as when a command it left running ends.
        on: {
          turn_started: { target: 'busy', actions: 'forwardToThread' },
          text_delta: { target: 'busy', actions: 'forwardToThread' },
          text: { target: 'busy', actions: 'forwardToThread' },
          tool_started: { target: 'busy', actions: 'forwardToThread' },
          trouble: { target: 'busy', actions: 'forwardToThread' }
        }
      },
      busy: {
        on: { turn_ended: { target: 'ready', actions: 'forwardToThread' } }
      },
      stopped: { type: 'final' }
    }
  });
}

export type HarnessMachine = ReturnType<typeof createHarnessMachine>;
