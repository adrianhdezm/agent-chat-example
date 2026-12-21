import { defineConfig } from 'eslint/config';

import { nodeConfig } from '@cortex/eslint-config/node';

// Everything else works with Harness and HarnessSession, so it can be tested without an SDK or credentials.
const claudeSdkImport = {
  group: ['@anthropic-ai/claude-agent-sdk'],
  message: 'Only claude-harness.service.ts and the claude-*.helper.ts files know the SDK; use Harness in models/harness.model.ts.'
};
const codexSdkImport = {
  group: ['@cortex/codex-agent', '@openai/codex', '@openai/codex-sdk'],
  message: 'Only codex-harness.service.ts and the codex-*.helper.ts files know @cortex/codex-agent; use Harness in models/harness.model.ts.'
};
const sdkImport = [claudeSdkImport, codexSdkImport];

// The rest reads and writes through the DAOs, so how rows are kept can change in one place.
const dbImport = {
  group: ['better-sqlite3', 'drizzle-orm', 'drizzle-orm/*', 'drizzle-zod'],
  message: 'Only db/ and daos/ know Drizzle and SQLite; use the DAOs on the AppContext.'
};

// Services depend on each other only by type: server.ts builds each once and passes it to those that use it.
const serviceImport = {
  group: ['**/*.service.ts'],
  allowTypeImports: true,
  message: 'Only server.ts builds a service; take it in the constructor and import it with `import type`.'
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
    files: ['**/*.controller.ts'],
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
    files: ['src/services/claude-harness.service.ts', 'src/helpers/claude-*.helper.ts'],
    rules: restrict(codexSdkImport, dbImport, serviceImport)
  },
  {
    files: ['src/services/codex-harness.service.ts', 'src/helpers/codex-*.helper.ts'],
    rules: restrict(claudeSdkImport, dbImport, serviceImport)
  },
  {
    // The two ways in read and change what is saved through the entity services, which keep its rules and tell the clients.
    files: ['src/controllers/**/*.ts', 'src/commands/**/*.ts'],
    rules: restrict(...sdkImport, dbImport, serviceImport, {
      group: ['**/daos/**', '**/db/**'],
      message: 'Controllers and commands go through the entity services on the AppContext, never a DAO.'
    })
  },
  {
    // The health probe asks the database itself whether it answers.
    files: ['src/controllers/health.controller.ts'],
    rules: restrict(...sdkImport, serviceImport)
  },
  {
    // An actor is given a harness, so tests can give it a fake one; the registry that makes it gives it what it uses.
    files: ['src/actors/**/*.ts'],
    rules: restrict(...sdkImport, dbImport, {
      group: ['**/services/**'],
      message: 'actors/ use Harness in models/harness.model.ts; their registry passes in what they need.'
    })
  },
  {
    // How threads are saved can change without touching what runs them.
    files: ['src/db/**/*.ts', 'src/daos/**/*.ts'],
    rules: restrict(...sdkImport, {
      group: ['**/actors/**', '**/services/**', '**/harness.model.ts'],
      message: 'db/ and daos/ are only what is saved: they know nothing of actors, services or agents.'
    })
  }
]);
