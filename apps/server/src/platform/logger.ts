import { pino } from 'pino';

/**
 * Plain JSON logs; `pnpm dev` pipes them through pino-pretty. A body that could not be read stays out of them: the error the parser
 * throws holds it whole, and it can have a secret in it.
 */
export const logger = pino({
  level: process.env.LOG_LEVEL ?? (process.env.NODE_ENV === 'production' ? 'info' : 'debug'),
  redact: { paths: ['err.body'], remove: true }
});
