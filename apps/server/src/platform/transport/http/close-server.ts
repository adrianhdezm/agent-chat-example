import type { Server } from 'node:http';

import { CLOSE_GRACE_MS } from '../transport.constants.ts';

/**
 * Closes a server, and settles once nothing is connected to it. `close()` alone waits for every connection that has not finished a
 * request, also one that never sent any, as browsers open ahead of time: with one of those it would take minutes.
 */
export async function closeServer(server: Server, graceMs = CLOSE_GRACE_MS): Promise<void> {
  const closed = new Promise<void>((resolve) => {
    server.close(() => {
      resolve();
    });
  });
  const timer = setTimeout(() => {
    server.closeAllConnections();
  }, graceMs);
  await closed;
  clearTimeout(timer);
}
