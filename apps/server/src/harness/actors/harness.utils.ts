import { fromCallback } from 'xstate';

import type { HarnessId } from '@cortex/protocol';

import type { PendingWork } from '../../platform/lib/pending-work.ts';
import { logger } from '../../platform/logger.ts';
import { AGENT_STOPPED_MESSAGE, START_FAILED_MESSAGE } from '../harness.constants.ts';
import type { Harness, HarnessEvent, HarnessFailure, HarnessSession, OpenMcpAccess, SessionStart } from '../harness.interface.ts';
import type { HarnessCommand } from './harness.context.ts';

/** What a session is run with. */
export interface SessionSurroundings {
  readonly harnesses: ReadonlyMap<HarnessId, Harness>;
  /** Takes each session's close, for the server to wait for before it stops. */
  readonly closing: PendingWork;
  readonly openMcpAccess: OpenMcpAccess;
  /** Called when a turn of the harness failed, or a session of it ended unasked: its login may be why. */
  readonly onFailure: (harnessId: HarnessId) => void;
}

/**
 * Turns a session's method calls and the loop over its events into events, so that a machine can run it. A session whose agent
 * has MCP servers can reach them for as long as it is there, and not a moment longer.
 */
export function sessionFor({ harnesses, closing, openMcpAccess, onFailure }: SessionSurroundings) {
  return fromCallback<HarnessCommand, SessionStart, HarnessEvent | HarnessFailure>(({ input, sendBack, receive }) => {
    const { threadId, harnessId, ...options } = input;
    const { mcpServers } = options.profile;
    const mcp = mcpServers.length === 0 ? undefined : openMcpAccess(threadId, mcpServers);
    let session: HarnessSession;
    try {
      const harness = harnesses.get(harnessId);
      if (!harness) {
        throw new Error(`No ${harnessId} harness on this server`);
      }
      session = harness.start({ ...options, mcp: mcp && { pass: mcp.pass, servers: mcp.servers } });
    } catch (err) {
      mcp?.close();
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
          if (event.type === 'turn_ended' && event.turn.outcome === 'failed') {
            onFailure(harnessId);
          }
          sendBack(event);
        }
      } catch (err) {
        if (!lifetime.isStopped) {
          logger.error({ err, threadId }, 'agent failed');
        }
      }
      if (!lifetime.isStopped) {
        onFailure(harnessId);
        sendBack({ type: 'harness_failed', message: AGENT_STOPPED_MESSAGE });
      }
    })();

    return () => {
      lifetime.isStopped = true;
      mcp?.close();
      closing.add(
        session.close().catch((err: unknown) => {
          logger.error({ err, threadId }, 'agent did not end');
        })
      );
    };
  });
}
