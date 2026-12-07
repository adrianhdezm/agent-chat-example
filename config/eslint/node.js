import globals from 'globals';

import { baseConfig } from './base.js';

/** For a package that runs on Node. */
export function nodeConfig(rootDir) {
  return baseConfig(rootDir, [{ languageOptions: { globals: globals.node } }]);
}
