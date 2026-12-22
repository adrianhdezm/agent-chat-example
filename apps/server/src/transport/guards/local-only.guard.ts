import type { RequestHandler } from 'express';
import createError from 'http-errors';
import type { IncomingHttpHeaders } from 'node:http';

import { LOCAL_HOSTNAMES } from '../transport.constants.ts';

function isLocalUrl(url: string): boolean {
  return URL.canParse(url) && LOCAL_HOSTNAMES.has(new URL(url).hostname);
}

/**
 * Whether a request comes from this machine's own pages. Listening on localhost is not enough when the agent has Bash:
 * any website open in the browser can reach localhost, and WebSockets ignore the same-origin policy. `Origin` stops those
 * pages, and `Host` stops a site that points its own domain at 127.0.0.1. The socket server asks this as a client connects.
 */
export function isLocalRequest({ host, origin }: IncomingHttpHeaders): boolean {
  return host !== undefined && isLocalUrl(`http://${host}`) && (origin === undefined || isLocalUrl(origin));
}

/** The same check for HTTP: a request from anywhere else is refused before a route sees it. */
export const localOnlyGuard: RequestHandler = (req, _res, next) => {
  next(isLocalRequest(req.headers) ? undefined : createError(403, 'Only pages on this machine may use this server', { expose: true }));
};
