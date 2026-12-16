import { defineConfig } from 'drizzle-kit';
import path from 'node:path';

const url = process.env.DATABASE_URL;
if (!url) {
  throw new Error('DATABASE_URL is not set: copy .env.example to .env');
}

export default defineConfig({
  dialect: 'sqlite',
  schema: './src/db/schemas/*.schema.ts',
  out: './db/migrations',
  // From the repository root, as the server reads it; drizzle-kit runs in this package's folder.
  dbCredentials: { url: path.resolve('../..', url) },
  migrations: { prefix: 'timestamp', table: '__migrations__' }
});
