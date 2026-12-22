import type { RequestHandler } from 'express';
import createError from 'http-errors';
import type { IncomingHttpHeaders } from 'node:http';

import { LOCAL_HOSTNAMES } from '../transport.constants.ts';

/**
 * Lets in only what comes from this machine's own pages. Listening on localhost is not enough when the agent has Bash: any website
 * open in the browser can reach localhost, and WebSockets ignore the same-origin policy. `Origin` stops those pages, and `Host` stops
 * a site that points its own domain at 127.0.0.1.
 */
export class LocalOnlyGuard {
  /** Whether a request with these headers may come in. The socket server asks this as a client connects. */
  canActivate({ host, origin }: IncomingHttpHeaders): boolean {
    return host !== undefined && this.#isLocal(`http://${host}`) && (origin === undefined || this.#isLocal(origin));
  }

  /** The same check for HTTP: a request from anywhere else is refused before a route sees it. */
  readonly handle: RequestHandler = (req, _res, next) => {
    next(this.canActivate(req.headers) ? undefined : createError(403, 'Only pages on this machine may use this server', { expose: true }));
  };

  #isLocal(url: string): boolean {
    return URL.canParse(url) && LOCAL_HOSTNAMES.has(new URL(url).hostname);
  }
}
