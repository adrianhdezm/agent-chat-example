import Database from 'better-sqlite3';
import { type BetterSQLite3Database, drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import path from 'node:path';

import { schema } from './schema.ts';

const MIGRATIONS_FOLDER = path.resolve(import.meta.dirname, '../../../db/migrations');

export type DbClient = BetterSQLite3Database<typeof schema>;

/** The one connection of the process, to a file or to `:memory:`, and the Drizzle client on it. */
export function createDbClient(filename: string): { sqlite: Database.Database; db: DbClient } {
  const sqlite = new Database(filename);
  sqlite.pragma('journal_mode = WAL');
  // SQLite ignores `on delete cascade` without it, and it holds for one connection only.
  sqlite.pragma('foreign_keys = ON');
  return { sqlite, db: drizzle(sqlite, { schema }) };
}

/** Applies the migrations in `db/migrations/` that the database does not have yet. */
export function applyMigrations(db: DbClient): void {
  migrate(db, { migrationsFolder: MIGRATIONS_FOLDER, migrationsTable: '__migrations__' });
}
