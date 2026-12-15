import { defineConfig } from 'eslint/config';

import { nodeConfig } from '@agent-chat/eslint-config/node';

export default defineConfig([
  nodeConfig(import.meta.dirname),
  {
    // Every handler is `async` for one shape, whether or not it awaits.
    files: ['**/*.controller.ts'],
    rules: { '@typescript-eslint/require-await': 'off' }
  },
  {
    // Everything else works with the Agent interface, so it can be tested without the SDK or credentials.
    files: ['src/**/*.ts'],
    ignores: ['src/agent/claude-agent.ts', 'src/agent/agent-event-reader.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@anthropic-ai/claude-agent-sdk'],
              message: 'Only claude-agent.ts and agent-event-reader.ts know the SDK; use the Agent interface in models/agent.model.ts.'
            }
          ]
        }
      ]
    }
  }
]);
