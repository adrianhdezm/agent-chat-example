import { defineConfig } from 'eslint/config';

import { nodeConfig } from '@cortex/eslint-config/node';

// Everything else works with Harness and HarnessSession, so it can be tested without an SDK or credentials.
const claudeSdkImport = {
  group: ['@anthropic-ai/claude-agent-sdk'],
  message: 'Only harness/claude/ knows the SDK; use Harness in harness/harness.ts.'
};
const codexSdkImport = {
  group: ['@cortex/codex-agent', '@openai/codex', '@openai/codex-sdk'],
  message: 'Only harness/codex/ knows @cortex/codex-agent; use Harness in harness/harness.ts.'
};
const sdkImport = [claudeSdkImport, codexSdkImport];

// The rest reads and writes through the DAOs, so how rows are kept can change in one place.
const dbImport = {
  group: ['better-sqlite3', 'drizzle-orm', 'drizzle-orm/*', 'drizzle-zod'],
  message: 'Only the DAOs, the schemas and platform/database/ know Drizzle and SQLite; use the services.'
};

// Services depend on each other only by type: server.ts builds each once and passes it to those that use it.
const serviceImport = {
  group: ['**/*.service.ts'],
  allowTypeImports: true,
  message: 'Only server.ts builds a service; take it in the constructor and import it with `import type`.'
};

// The domains stand on the platform, and not the other way round.
const domainImport = {
  group: ['**/agent/**', '**/harness/**', '**/thread/**'],
  message: 'platform/ knows no domain; server.ts passes in what it needs of one.'
};

/**
 * @param {...{ group: string[]; message: string; allowTypeImports?: boolean }} patterns
 * @returns {import('eslint').Linter.RulesRecord}
 */
const restrict = (...patterns) => ({ 'no-restricted-imports': ['error', { patterns }] });

export default defineConfig([
  nodeConfig(import.meta.dirname),
  {
    // Every handler is `async` for one shape, whether or not it awaits.
    files: ['**/*.routes.ts'],
    rules: { '@typescript-eslint/require-await': 'off' }
  },
  // Each of the next replaces the rule for its files, so they repeat the patterns that still hold there.
  {
    files: ['src/**/*.ts'],
    ignores: ['src/server.ts'],
    rules: restrict(...sdkImport, dbImport, serviceImport)
  },
  {
    // The composition root builds every service.
    files: ['src/server.ts'],
    rules: restrict(...sdkImport, dbImport)
  },
  {
    files: ['src/harness/claude/**/*.ts'],
    rules: restrict(codexSdkImport, dbImport, serviceImport)
  },
  {
    files: ['src/harness/codex/**/*.ts'],
    rules: restrict(claudeSdkImport, dbImport, serviceImport)
  },
  {
    // The two ways in read and change what is saved through the entity services, which keep its rules and tell the clients.
    files: ['src/**/*.routes.ts', 'src/**/*.commands.ts'],
    rules: restrict(...sdkImport, dbImport, serviceImport, {
      group: ['**/*.dao.ts', '**/*.schema.ts', '**/platform/database/**'],
      message: 'Routes and commands go through the entity services, never a DAO.'
    })
  },
  {
    files: ['src/platform/**/*.ts'],
    rules: restrict(...sdkImport, dbImport, serviceImport, domainImport)
  },
  {
    // The database is opened here, and the health probe asks it itself whether it answers.
    files: ['src/platform/http/health.routes.ts', 'src/platform/database/**/*.ts'],
    rules: restrict(...sdkImport, serviceImport, domainImport)
  },
  {
    // An actor is given what it uses, by type: `server.ts` passes in ThreadService and the harnesses, so tests can give fakes.
    files: ['src/**/*.actor.ts'],
    rules: restrict(...sdkImport, dbImport, serviceImport)
  },
  {
    // How threads are saved can change without touching what runs them.
    files: ['src/**/*.dao.ts', 'src/**/*.schema.ts'],
    rules: restrict(...sdkImport, {
      group: ['**/*.actor.ts', '**/*.service.ts', '**/harness/**'],
      message: 'The DAOs and schemas are only what is saved: they know nothing of actors, services or harnesses.'
    })
  }
]);
