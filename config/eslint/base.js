import js from '@eslint/js';
import prettier from 'eslint-config-prettier/flat';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

const rules = {
  // Correctness
  curly: 'error',
  '@typescript-eslint/consistent-type-imports': ['error', { prefer: 'type-imports', fixStyle: 'inline-type-imports' }],
  'no-unused-vars': 'off',
  '@typescript-eslint/no-unused-vars': [
    'error',
    { argsIgnorePattern: '^_', varsIgnorePattern: '^_', destructuredArrayIgnorePattern: '^_', ignoreRestSiblings: true }
  ],
  '@typescript-eslint/no-non-null-assertion': 'error',

  // Complexity and size guardrails
  complexity: ['warn', 10],
  'max-depth': ['warn', 4],
  'max-lines-per-function': ['warn', 75],
  'max-statements': ['warn', 20],
  'max-params': ['warn', 4],
  'max-nested-callbacks': ['warn', 3],
  'max-lines': ['warn', { max: 400, skipBlankLines: true, skipComments: true }],

  // Clarity and simplicity
  'no-else-return': 'warn',
  'no-nested-ternary': 'warn',
  'no-unneeded-ternary': 'warn'
};

/**
 * The config every package starts from. `rootDir` is the package's own folder (`import.meta.dirname`), whose tsconfig
 * projects must include every linted file. `presets` are a runtime's or framework's configs: they go before
 * eslint-config-prettier, which must itself come before the shared rules or it would turn `curly` off.
 */
export function baseConfig(rootDir, presets = []) {
  return defineConfig([
    // eslint.config.js belongs to no TypeScript project.
    globalIgnores(['**/node_modules/**', '**/coverage/**', '**/.cache/**', '**/*.tsbuildinfo', 'dist/**', 'eslint.config.js']),
    js.configs.recommended,
    tseslint.configs.strictTypeChecked,
    tseslint.configs.stylisticTypeChecked,
    { languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: rootDir } } },
    presets,
    prettier,
    { rules },
    {
      // A describe holds every case for one module.
      files: ['tests/**/*.{ts,tsx}'],
      rules: { 'max-lines-per-function': 'off', 'max-nested-callbacks': 'off', 'max-statements': 'off' }
    }
  ]);
}
