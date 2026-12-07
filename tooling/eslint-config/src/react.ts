import type { Linter } from 'eslint';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

import { baseConfig } from './base.ts';

/** For a React app that runs in the browser. */
export function reactConfig(rootDir: string): Linter.Config[] {
  const { recommended, 'jsx-runtime': jsxRuntime } = react.configs.flat;
  // Typed as possibly missing; ESLint would skip a missing one and lint without its rules.
  if (!recommended || !jsxRuntime) {
    throw new Error('eslint-plugin-react no longer has the flat presets this config uses');
  }
  return baseConfig(rootDir, [
    { languageOptions: { globals: globals.browser }, settings: { react: { version: 'detect' } } },
    recommended,
    jsxRuntime,
    reactHooks.configs.flat.recommended,
    jsxA11y.flatConfigs.recommended
  ]);
}
