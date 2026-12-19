import Database from 'better-sqlite3';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const MIGRATIONS = path.resolve(import.meta.dirname, '../../db/migrations');

describe('migrations', () => {
  it('keep the threads, and what was said in them, when the environments they were in go', () => {
    // Arrange
    const sqlite = new Database(':memory:');
    sqlite.pragma('foreign_keys = ON');
    const files = readdirSync(MIGRATIONS).filter((name) => name.endsWith('.sql'));
    const ours = files.findIndex((name) => name.endsWith('_remove-environments.sql'));
    const apply = sqlite.transaction((names: readonly string[]) => {
      for (const name of names) {
        sqlite.exec(readFileSync(path.join(MIGRATIONS, name), 'utf8'));
      }
    });
    apply(files.slice(0, ours));
    sqlite.exec(`
      INSERT INTO environments (id, name, folder, created_at, updated_at) VALUES ('e', 'App', 'app', 1, 1);
      INSERT INTO working_copies (id, environment_id, repositories, created_at) VALUES ('w', 'e', '[]', 1);
      INSERT INTO threads (id, title, has_own_title, created_at, updated_at, environment_id, environment_name, working_copy_id)
        VALUES ('t', 'Plans', 1, 1, 1, 'e', 'App', 'w');
      INSERT INTO thread_messages (id, thread_id, position, role, content, created_at) VALUES ('m', 't', 1, 'user', 'hi', 1);
    `);

    // Act
    apply(files.slice(ours, ours + 1));

    // Assert
    expect(sqlite.prepare('SELECT title FROM threads').all()).toEqual([{ title: 'Plans' }]);
    expect(sqlite.prepare('SELECT content FROM thread_messages').all()).toEqual([{ content: 'hi' }]);
    expect(sqlite.prepare("SELECT name FROM sqlite_master WHERE name IN ('environments', 'working_copies')").all()).toEqual([]);
    sqlite.close();
  });
});
