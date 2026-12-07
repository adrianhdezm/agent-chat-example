import type { Linter } from 'eslint';
import globals from 'globals';

import { baseConfig } from './base.ts';

/** For a package that runs on Node. */
export function nodeConfig(rootDir: string): Linter.Config[] {
  return baseConfig(rootDir, [{ languageOptions: { globals: globals.node } }]);
}
