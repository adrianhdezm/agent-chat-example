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

// Services depend on each other only by type: each is built once, by the files named below, and passed to those that use it.
const serviceImport = {
  group: ['**/*.service.ts'],
  allowTypeImports: true,
  message: 'Take a service as an argument, and import it with `import type`: only what starts its domain builds it.'
};

const DOMAINS = '(?:agent|harness|thread)';
/** What is behind the door of a domain, seen from outside it: a path through its folder to any file but its `index.ts`. */
const behindDoor = {
  regex: `(?:^|/)${DOMAINS}/(?!index\\.ts$)`,
  message: "Import a domain's index.ts: the rest of it is private."
};
const anyDomain = { regex: `(?:^|/)${DOMAINS}/`, message: 'agent/, harness/ and platform/ know no other domain; server.ts connects them.' };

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
  // What the domains may know of each other. It is typescript-eslint's copy of the rule, so that it adds to those below, which use
  // ESLint's own. Tests are left out: they test what is behind the doors.
  {
    files: ['src/**/*.ts'],
    rules: { '@typescript-eslint/no-restricted-imports': ['error', { patterns: [behindDoor] }] }
  },
  {
    files: ['src/agent/**/*.ts', 'src/harness/**/*.ts', 'src/platform/**/*.ts'],
    rules: { '@typescript-eslint/no-restricted-imports': ['error', { patterns: [anyDomain] }] }
  },
  // Each of the next replaces the rule for its files, so they repeat the patterns that still hold there.
  {
    files: ['src/**/*.ts'],
    rules: restrict(...sdkImport, dbImport, serviceImport)
  },
  {
    // What builds the services of each domain, and the doors that hand them out.
    files: ['src/agent/create-agent-service.ts', 'src/harness/choose-harnesses.ts', 'src/thread/start-threads.ts', 'src/*/index.ts'],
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
    // The database is opened here, and the health probe asks it itself whether it answers.
    files: ['src/platform/http/health.routes.ts', 'src/platform/database/**/*.ts'],
    rules: restrict(...sdkImport, serviceImport)
  },
  {
    // An actor is given what it uses, by type: `startThreads` passes in ThreadService and the harnesses, so tests can give fakes.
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
