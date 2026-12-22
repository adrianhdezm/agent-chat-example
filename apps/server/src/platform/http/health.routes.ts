import { sql } from 'drizzle-orm';
import type { Express, RequestHandler } from 'express';
import createError from 'http-errors';

import type { DbClient } from '../database/client.ts';

const getHealth =
  (db: DbClient): RequestHandler =>
  async (req, res) => {
    const started = performance.now();
    try {
      db.run(sql`select 1`);
    } catch (cause) {
      throw createError(503, 'Database connection failed', { expose: true, cause });
    }
    res.json({ status: 'ok', db: 'up', latencyMs: Math.round(performance.now() - started), timestamp: new Date().toISOString() });
  };

/** Adds the health probe, which asks the database itself. */
export function addHealthRoutes(app: Express, db: DbClient): void {
  app.get('/health', getHealth(db));
}
