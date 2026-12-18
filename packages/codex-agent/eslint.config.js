import { defineConfig, globalIgnores } from 'eslint/config';

import { nodeConfig } from '@cortex/eslint-config/node';

export default defineConfig([
  // Written by `codex app-server generate-ts`, from the Codex that is installed.
  globalIgnores(['src/generated/**']),
  nodeConfig(import.meta.dirname)
]);
