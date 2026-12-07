import jsxA11y from 'eslint-plugin-jsx-a11y';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

import { baseConfig } from './base.js';

/** For a React app that runs in the browser. */
export function reactConfig(rootDir) {
  return baseConfig(rootDir, [
    { languageOptions: { globals: globals.browser }, settings: { react: { version: 'detect' } } },
    react.configs.flat.recommended,
    react.configs.flat['jsx-runtime'],
    reactHooks.configs.flat.recommended,
    jsxA11y.flatConfigs.recommended
  ]);
}
