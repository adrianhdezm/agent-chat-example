import { sql } from 'drizzle-orm';
import type { Express, RequestHandler } from 'express';
import createError from 'http-errors';

import type { DbClient } from '../database/client.ts';
import type { Controller } from './controller.interface.ts';

/** The health probe, which asks the database itself. */
export class HealthController implements Controller {
  readonly #db: DbClient;

  constructor(db: DbClient) {
    this.#db = db;
  }

  addRoutes(app: Express): void {
    app.get('/health', this.#getHealth);
  }

  readonly #getHealth: RequestHandler = async (req, res) => {
    const started = performance.now();
    try {
      this.#db.run(sql`select 1`);
    } catch (cause) {
      throw createError(503, 'Database connection failed', { expose: true, cause });
    }
    res.json({ status: 'ok', db: 'up', latencyMs: Math.round(performance.now() - started), timestamp: new Date().toISOString() });
  };
}
