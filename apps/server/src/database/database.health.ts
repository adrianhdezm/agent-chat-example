import { sql } from 'drizzle-orm';

import type { HealthIndicator } from '../transport/http/health.interface.ts';
import type { DbClient } from './client.ts';

/** Whether the database answers, for the health probe: it is asked the smallest query there is. */
export class DatabaseHealth implements HealthIndicator {
  readonly key = 'db';
  readonly failureMessage = 'Database connection failed';
  readonly #db: DbClient;

  constructor(db: DbClient) {
    this.#db = db;
  }

  check(): void {
    this.#db.run(sql`select 1`);
  }
}
