import { CodexQuery } from './codex-query.ts';
import { requireGatewayKey } from './credentials.ts';
import type { Query, QueryInput, QueryOptions } from './query-options.ts';

export type { CodexEvent, Interrupted, Query, QueryInput, QueryOptions, QueryStartedEvent } from './query-options.ts';

/**
 * Runs Codex through its app server, as the Claude Agent SDK's `query()` runs Claude: one process for the session, each message from
 * `prompt` a turn of one thread, and every notification as it comes, the reply's deltas among them. A message that comes while a
 * turn is under way is given to that turn, through `turn/steer`: Codex reads it at once, leaving the reply it is writing and letting
 * a command it waits for run on. Hold a message back to have it start a turn of its own. The query ends once `prompt` has, and the
 * last turn with it; the process ends with the query, before it does.
 */
export function query({ prompt, options }: { prompt: AsyncIterable<QueryInput>; options: QueryOptions }): Query {
  requireGatewayKey(options);
  const running = new CodexQuery(prompt, options);
  return Object.assign(running.events(), {
    interrupt: () => running.interrupt(),
    close: () => running.close()
  });
}
