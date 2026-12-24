import { pino } from 'pino';

/** Plain JSON logs; `pnpm dev` pipes them through pino-pretty. */
export const logger = pino({
  level: process.env.LOG_LEVEL ?? (process.env.NODE_ENV === 'production' ? 'info' : 'debug'),
  // What a request logs in with. `pino-http` logs all the headers of each, and of its answer.
  redact: [
    'req.headers.authorization',
    'req.headers.cookie',
    'req.headers["mcp-session-id"]',
    'res.headers["mcp-session-id"]',
    'res.headers["set-cookie"]'
  ]
});
