import { defineConfig } from 'eslint/config';

import { nodeConfig } from '@agent-chat/eslint-config/node';

export default defineConfig([
  nodeConfig(import.meta.dirname),
  {
    // Every handler is `async` for one shape, whether or not it awaits.
    files: ['**/*.controller.ts'],
    rules: { '@typescript-eslint/require-await': 'off' }
  }
]);
