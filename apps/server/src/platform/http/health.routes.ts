import { sql } from 'drizzle-orm';
import type { Request, Response } from 'express';
import createError from 'http-errors';

export async function getHealth(req: Request, res: Response): Promise<void> {
  const started = performance.now();
  try {
    req.app.locals.context.db.run(sql`select 1`);
  } catch (cause) {
    throw createError(503, 'Database connection failed', { expose: true, cause });
  }
  res.json({ status: 'ok', db: 'up', latencyMs: Math.round(performance.now() - started), timestamp: new Date().toISOString() });
}
