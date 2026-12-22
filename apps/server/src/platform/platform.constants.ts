import path from 'node:path';

/** The only address the server listens on: it asks for no login, so nothing but this machine may reach it. */
export const HOST = '127.0.0.1';

/** The hosts a request from this machine's own pages names. */
export const LOCAL_HOSTNAMES: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '[::1]']);

/** How long a request under way has to finish, once the server closes. */
export const CLOSE_GRACE_MS = 1000;

/** How often each client on the socket is pinged: one that has not answered by the next ping is dropped. */
export const HEARTBEAT_MS = 30_000;

/** The largest frame the socket takes. */
export const MAX_PAYLOAD_BYTES = 1024 * 1024;

/** Where the migrations are: `drizzle-kit` writes them, and the server applies them as it starts. */
export const MIGRATIONS_FOLDER = path.resolve(import.meta.dirname, '../../db/migrations');
