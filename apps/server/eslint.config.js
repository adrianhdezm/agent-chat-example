import { defineConfig } from 'eslint/config';

import { nodeConfig } from '@cortex/eslint-config/node';

// Everything else works with Harness and HarnessSession, so it can be tested without an SDK or credentials.
const claudeSdkImport = {
  group: ['@anthropic-ai/claude-agent-sdk'],
  message: 'Only harness/adapters/claude/ knows the SDK; use Harness in harness/harness.interface.ts.'
};
const codexSdkImport = {
  group: ['@cortex/codex-agent', '@openai/codex', '@openai/codex-sdk'],
  message: 'Only harness/adapters/codex/ knows @cortex/codex-agent; use Harness in harness/harness.interface.ts.'
};
const sdkImport = [claudeSdkImport, codexSdkImport];

// The rest reads and writes through the DAOs, so how rows are kept can change in one place.
const dbImport = {
  group: ['better-sqlite3', 'drizzle-orm', 'drizzle-orm/*', 'drizzle-zod'],
  message: 'Only the DAOs, the schemas and platform/database/ know Drizzle and SQLite; use the services.'
};

// Services depend on each other only by type: each is built once, by main.ts, and passed to those that use it.
const serviceImport = {
  group: ['**/*.service.ts'],
  allowTypeImports: true,
  message: 'Take a service as an argument, and import it with `import type`: only main.ts builds one.'
};

const savedOnly = {
  group: ['**/*.actor.ts', '**/*.service.ts', '**/harness/**'],
  message: 'The DAOs, schemas and mappers are only what is saved: they know nothing of actors, services or harnesses.'
};

const DOMAINS = '(?:agent|harness|thread)';
/** A path through the folder of a domain, seen from outside it, to any file but those directly in it with one of the suffixes. */
const allBut = (/** @type {string[]} */ ...suffixes) => `(?:^|/)${DOMAINS}/(?![^/]+\\.(?:${suffixes.join('|')})\\.ts$)`;
const privateFile = {
  regex: allBut('service', 'interface'),
  message: 'Import only a .service.ts or an .interface.ts of another domain: the rest of it is private.'
};
const privateFromMain = {
  regex: allBut('service', 'interface', 'controller', 'gateway'),
  message: 'main.ts builds the services, controllers and gateways: the rest of a domain is private.'
};
const anyDomain = { regex: `(?:^|/)${DOMAINS}/`, message: 'agent/, harness/ and platform/ know no other domain; main.ts connects them.' };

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
  // What the domains may know of each other. It is typescript-eslint's copy of the rule, so that it adds to those below, which use
  // ESLint's own. Tests are left out: they test the private files too.
  {
    files: ['src/**/*.ts'],
    rules: { '@typescript-eslint/no-restricted-imports': ['error', { patterns: [privateFile] }] }
  },
  {
    files: ['src/main.ts'],
    rules: { '@typescript-eslint/no-restricted-imports': ['error', { patterns: [privateFromMain] }] }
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
    // It builds the services.
    files: ['src/main.ts'],
    rules: restrict(...sdkImport, dbImport)
  },
  {
    files: ['src/harness/adapters/claude/**/*.ts'],
    rules: restrict(codexSdkImport, dbImport, serviceImport)
  },
  {
    files: ['src/harness/adapters/codex/**/*.ts'],
    rules: restrict(claudeSdkImport, dbImport, serviceImport)
  },
  {
    // The two ways in read and change what is saved through the entity services, which keep its rules and tell the clients.
    files: ['src/**/*.controller.ts', 'src/**/*.gateway.ts'],
    rules: restrict(...sdkImport, dbImport, serviceImport, {
      group: ['**/*.dao.ts', '**/*.schema.ts', '**/*.mapper.ts', '**/*.actor.ts', '**/platform/database/**'],
      message: 'Controllers and gateways go through the entity services, never a DAO or an actor.'
    })
  },
  {
    // The database is opened here, and the health probe asks it itself whether it answers.
    files: ['src/platform/http/health.controller.ts', 'src/platform/database/**/*.ts'],
    rules: restrict(...sdkImport, serviceImport)
  },
  {
    // An actor is given what it uses, by type: `ThreadService` passes in itself and the harnesses, so tests can give fakes.
    files: ['src/**/*.actor.ts'],
    rules: restrict(...sdkImport, dbImport, serviceImport)
  },
  // How threads are saved can change without touching what runs them.
  {
    files: ['src/**/*.dao.ts', 'src/**/*.schema.ts'],
    rules: restrict(...sdkImport, savedOnly)
  },
  {
    files: ['src/**/*.mapper.ts'],
    rules: restrict(...sdkImport, dbImport, savedOnly)
  }
]);
