import { defineConfig } from 'eslint/config';

import { nodeConfig } from '@agent-chat/eslint-config/node';

// Everything else works with the Agent interface, so it can be tested without the SDK or credentials.
const sdkImport = {
  group: ['@anthropic-ai/claude-agent-sdk'],
  message: 'Only claude-agent.service.ts and claude-message.helper.ts know the SDK; use the Agent interface in models/agent.model.ts.'
};

export default defineConfig([
  nodeConfig(import.meta.dirname),
  {
    // Every handler is `async` for one shape, whether or not it awaits.
    files: ['**/*.controller.ts'],
    rules: { '@typescript-eslint/require-await': 'off' }
  },
  {
    files: ['src/**/*.ts'],
    ignores: ['src/services/claude-agent.service.ts', 'src/helpers/claude-message.helper.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [sdkImport] }] }
  },
  // The next two replace the rule above for their files, so they repeat its pattern.
  {
    // Live threads are given what starts an agent, so tests can give them a fake one.
    files: ['src/real-time/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            sdkImport,
            {
              group: ['**/services/**'],
              message: 'real-time/ uses the Agent interface in models/agent.model.ts; server.ts passes the service in.'
            }
          ]
        }
      ]
    }
  },
  {
    // How threads are saved can change without touching what runs them.
    files: ['src/storage/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            sdkImport,
            {
              group: ['**/real-time/**', '**/services/**', '**/agent.model.ts'],
              message: 'storage/ is only what is saved: it knows nothing of live threads or agents.'
            }
          ]
        }
      ]
    }
  }
]);
