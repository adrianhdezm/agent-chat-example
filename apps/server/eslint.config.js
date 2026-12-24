import { defineConfig } from 'eslint/config';

import { restrictedSyntax } from '@cortex/eslint-config/base';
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

const DOMAINS = '(?:access-token|agent|harness|mcp-server|project|skill|thread)';
/** A path through the folder of a domain, seen from outside it, to any file but those directly in it with one of the suffixes. */
const allBut = (/** @type {string[]} */ ...suffixes) => `(?:^|/)${DOMAINS}/(?![^/]+\\.(?:${suffixes.join('|')})\\.ts$)`;
const privateFile = {
  regex: allBut('service', 'interface', 'constants', 'config'),
  message: 'Import only a .service.ts, an .interface.ts, a .constants.ts or a .config.ts of another domain: the rest of it is private.'
};
const privateFromMain = {
  regex: allBut('service', 'interface', 'constants', 'config', 'controller', 'gateway'),
  message: 'main.ts builds the services, controllers and gateways: the rest of a domain is private.'
};
const anyDomain = {
  regex: `(?:^|/)${DOMAINS}/`,
  message:
    'Only thread/ knows another domain. access-token/, agent/, harness/, mcp-server/, project/, skill/ and what all of them share know none; main.ts connects them.'
};
// What is general knows nothing of this project, so it can be read, tested and moved alone.
const anyProject = {
  regex: '(?:^|/)(?:transport|database|errors)/|(?:^|/)logger\\.ts$|^@cortex/',
  message: 'lib/ knows nothing of this project: no domain, nothing else of platform/ and no package of the app.'
};
// How requests come in and how rows are kept change apart.
const savedSide = {
  regex: '(?:^|/)database/',
  message: 'transport/ knows how requests come in, and nothing of the database.'
};

// What a domain does and keeps is the same whoever asks, and however.
const transportSide = {
  regex: '(?:^|/)transport/',
  message: 'Only a .controller.ts, a .gateway.ts and main.ts know transport/: take what you need of it as an argument.'
};
// What the domains share meets only at a contract.
const sharedInternals = {
  regex: '(?:^|/)(?:transport|database)/(?!.*\\.interface\\.ts$)',
  message: 'Of another part of platform/, import only an .interface.ts; errors/ and the logger are for everyone.'
};
const sharedFolder = {
  regex: '(?:^|/)(?:transport|database)/',
  message: 'errors/ and the logger import nothing of the project, so that everything else may import them.'
};

// A helper is pure: what it is given in, what it works out back.
const sideEffect = {
  group: ['xstate', 'express', 'ws', 'pino', 'node:*', '**/logger.ts'],
  message: "A helper is pure functions over its domain's data: it runs no machine, answers no request, and reads no file."
};

// A file is one concept: one function or one class. A piece of it is written where it is used, or is a concept with a file of its own.
const FUNCTION = ':matches(ArrowFunctionExpression, FunctionExpression)';
const EXPORTED = `:matches(${[
  'ExportNamedDeclaration[declaration.type="FunctionDeclaration"]',
  'ExportNamedDeclaration[declaration.type="ClassDeclaration"]',
  'ExportNamedDeclaration[declaration.declarations.0.init.type=/^(Arrow)?FunctionExpression$/]'
].join(', ')})`;
const ONE_CONCEPT =
  'A file holds one function or one class. Write this where it is used, or give it a file of its own: only a .utils.ts, a .helper.ts and a .mapper.ts hold several.';
const oneConcept = [
  { selector: 'Program > FunctionDeclaration, Program > ClassDeclaration', message: ONE_CONCEPT },
  { selector: `Program > VariableDeclaration > VariableDeclarator > ${FUNCTION}`, message: ONE_CONCEPT },
  { selector: `Program > ${EXPORTED} ~ ${EXPORTED}`, message: ONE_CONCEPT }
];

/**
 * @param {...{ group: string[]; message: string; allowTypeImports?: boolean }} patterns
 * @returns {import('eslint').Linter.RulesRecord}
 */
const restrict = (...patterns) => ({ 'no-restricted-imports': ['error', { patterns }] });

export default defineConfig([
  nodeConfig(import.meta.dirname),
  {
    // main.ts is the script that starts the server, and the other three are files whose meaning is to hold several functions.
    files: ['src/**/*.ts'],
    ignores: ['src/main.ts', '**/*.utils.ts', '**/*.helper.ts', '**/*.mapper.ts'],
    rules: { 'no-restricted-syntax': ['error', ...restrictedSyntax, ...oneConcept] }
  },
  {
    // A statechart is one declaration, read from top to bottom: cutting it up to stay short would hide it. Its file is that one
    // function, so a limit on the file would be the same limit.
    files: ['src/**/*.actor.ts'],
    rules: { 'max-lines-per-function': 'off', 'max-lines': 'off' }
  },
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
    files: [
      'src/access-token/**/*.ts',
      'src/agent/**/*.ts',
      'src/harness/**/*.ts',
      'src/mcp-server/**/*.ts',
      'src/project/**/*.ts',
      'src/skill/**/*.ts'
    ],
    rules: { '@typescript-eslint/no-restricted-imports': ['error', { patterns: [anyDomain] }] }
  },
  // Below its ways in, a domain knows nothing of how requests come in.
  {
    files: [
      'src/access-token/**/*.ts',
      'src/agent/**/*.ts',
      'src/harness/**/*.ts',
      'src/mcp-server/**/*.ts',
      'src/project/**/*.ts',
      'src/skill/**/*.ts'
    ],
    ignores: ['**/*.controller.ts', '**/*.gateway.ts'],
    rules: { '@typescript-eslint/no-restricted-imports': ['error', { patterns: [anyDomain, transportSide] }] }
  },
  {
    files: ['src/thread/**/*.ts'],
    ignores: ['**/*.controller.ts', '**/*.gateway.ts'],
    rules: { '@typescript-eslint/no-restricted-imports': ['error', { patterns: [privateFile, transportSide] }] }
  },
  {
    files: ['src/platform/database/**/*.ts'],
    rules: { '@typescript-eslint/no-restricted-imports': ['error', { patterns: [anyDomain, sharedInternals] }] }
  },
  {
    files: ['src/platform/errors/**/*.ts', 'src/platform/logger.ts'],
    rules: { '@typescript-eslint/no-restricted-imports': ['error', { patterns: [anyDomain, sharedFolder] }] }
  },
  {
    files: ['src/platform/transport/**/*.ts'],
    rules: { '@typescript-eslint/no-restricted-imports': ['error', { patterns: [anyDomain, savedSide] }] }
  },
  {
    files: ['src/platform/lib/**/*.ts'],
    rules: { '@typescript-eslint/no-restricted-imports': ['error', { patterns: [anyDomain, anyProject] }] }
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
      group: ['**/*.dao.ts', '**/*.schema.ts', '**/*.mapper.ts', '**/*.actor.ts', '**/database/**'],
      message: 'Controllers and gateways go through the entity services, never a DAO or an actor.'
    })
  },
  {
    // The database is opened here, and says here whether it answers.
    files: ['src/platform/database/**/*.ts'],
    rules: restrict(...sdkImport, serviceImport)
  },
  {
    // An actor is given what it uses, by type: `ThreadService` passes in itself and the harnesses, so tests can give fakes. Its
    // context and its utils are held to the same.
    files: ['src/**/actors/**/*.ts'],
    rules: restrict(...sdkImport, dbImport, serviceImport)
  },
  {
    files: ['src/**/helpers/**/*.ts'],
    rules: restrict(...sdkImport, dbImport, serviceImport, sideEffect)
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
