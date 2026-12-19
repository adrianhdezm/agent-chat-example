import { defineConfig, globalIgnores } from 'eslint/config';

import { nodeConfig } from '@cortex/eslint-config/node';

export default defineConfig([globalIgnores(['test-results/**', 'playwright-report/**']), nodeConfig(import.meta.dirname)]);
