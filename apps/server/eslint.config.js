import { defineConfig } from 'eslint/config';

import { nodeConfig } from '@agent-chat/eslint-config/node';

// Everything else works with the Agent interface, so it can be tested without the SDK or credentials.
const sdkImport = {
  group: ['@anthropic-ai/claude-agent-sdk'],
  message: 'Only claude-agent.ts and sdk-message-mapper.ts know the SDK; use the Agent interface in agent/agent.ts.'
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
    ignores: ['src/agent/claude-agent.ts', 'src/agent/sdk-message-mapper.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [sdkImport] }] }
  },
  {
    // How threads are saved can change without touching what runs them. This replaces the rule above, so it repeats its pattern.
    files: ['src/storage/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            sdkImport,
            {
              group: ['**/real-time/**', '**/agent/**'],
              message: 'storage/ is only what is saved: it knows nothing of live threads or agents.'
            }
          ]
        }
      ]
    }
  }
]);
