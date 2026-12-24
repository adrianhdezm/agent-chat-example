import Database from 'better-sqlite3';
import { type BetterSQLite3Database, drizzle } from 'drizzle-orm/better-sqlite3';
import { chmodSync, existsSync } from 'node:fs';

export type DbClient = BetterSQLite3Database;

/** The one connection of the process, to a file or to `:memory:`, and the Drizzle client on it. */
export function createDbClient(filename: string): { sqlite: Database.Database; db: DbClient } {
  const sqlite = new Database(filename);
  if (!sqlite.memory) {
    // For this account alone, as what is said in the threads is there. SQLite gives the files beside it the same mode, when it makes them:
    // those that are there already are from a server that ended without closing it.
    const files = [filename, `${filename}-wal`, `${filename}-shm`].filter((name) => existsSync(name));
    for (const file of files) {
      chmodSync(file, 0o600);
    }
  }
  sqlite.pragma('journal_mode = WAL');
  // SQLite ignores `on delete cascade` without it, and it holds for one connection only.
  sqlite.pragma('foreign_keys = ON');
  return { sqlite, db: drizzle(sqlite) };
}
