import path from 'node:path';

/** Where the migrations are: `drizzle-kit` writes them, and the server applies them as it starts. */
export const MIGRATIONS_FOLDER = path.resolve(import.meta.dirname, '../../../db/migrations');
