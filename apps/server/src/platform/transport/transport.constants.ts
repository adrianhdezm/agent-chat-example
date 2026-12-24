import type { ErrorKind } from '../errors/app.error.ts';

/** The only address the server listens on: it asks for no login, so nothing but this machine may reach it. */
export const HOST = '127.0.0.1';

/** The hosts a request from this machine's own pages names. */
export const LOCAL_HOSTNAMES: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '[::1]']);

/** How long a request under way has to finish, once the server closes. */
export const CLOSE_GRACE_MS = 1000;

/** The status HTTP answers each kind of refusal with. A new kind does not compile until it has one. */
export const STATUS_OF_ERROR: Record<ErrorKind, number> = { not_found: 404, conflict: 409, forbidden: 403, unreachable: 502 };

/** How often each client on the socket is pinged: one that has not answered by the next ping is dropped. */
export const HEARTBEAT_MS = 30_000;

/**
 * The largest body a request may have. It is counted in bytes, and what a text may have in characters: one takes up to six in JSON,
 * as `\u0001`, and most outside English take two or three. This is room for the longest text a route takes, 60,000 characters.
 */
export const MAX_BODY_BYTES = 400 * 1024;

/** The largest frame the socket takes. */
export const MAX_PAYLOAD_BYTES = 1024 * 1024;
