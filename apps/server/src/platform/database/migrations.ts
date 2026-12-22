import { migrate } from 'drizzle-orm/better-sqlite3/migrator';

import type { DbClient } from './client.ts';
import { MIGRATIONS_FOLDER } from './database.constants.ts';

/** Applies the migrations in `db/migrations/` that the database does not have yet. */
export function applyMigrations(db: DbClient): void {
  migrate(db, { migrationsFolder: MIGRATIONS_FOLDER, migrationsTable: '__migrations__' });
}
