import js from '@eslint/js';
import type { Linter } from 'eslint';
import prettier from 'eslint-config-prettier/flat';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

/**
 * The `no-restricted-syntax` entries every package gets: a step hidden inside an expression is hard to read and to debug, so
 * it gets a name first. A package that sets its own `no-restricted-syntax` replaces them, so it spreads these into its list.
 */
export const restrictedSyntax = [
  {
    selector: 'CallExpression > AwaitExpression.arguments, NewExpression > AwaitExpression.arguments',
    message: 'Await into a named const first, then pass the const.'
  },
  {
    // A call with no arguments, such as map.values(), starts no work worth naming.
    selector: 'ForOfStatement > CallExpression.right[arguments.length>0]',
    message: 'Name what the loop iterates in a const first, then loop over the const.'
  }
];

const rules: Linter.RulesRecord = {
  // Correctness
  curly: 'error',
  '@typescript-eslint/consistent-type-assertions': ['error', { assertionStyle: 'never' }],
  '@typescript-eslint/consistent-type-imports': ['error', { prefer: 'type-imports', fixStyle: 'inline-type-imports' }],
  'no-unused-vars': 'off',
  '@typescript-eslint/no-unused-vars': [
    'error',
    { argsIgnorePattern: '^_', varsIgnorePattern: '^_', destructuredArrayIgnorePattern: '^_', ignoreRestSiblings: true }
  ],
  '@typescript-eslint/no-non-null-assertion': 'error',
  'max-classes-per-file': ['error', 1],

  // Complexity and size guardrails. ESLint counts every case, ?? and ?., so a flat switch, the easiest form to read, is past
  // 10 before it is complex.
  complexity: ['warn', 15],
  'max-depth': ['warn', 4],
  'max-lines-per-function': ['warn', 75],
  'max-statements': ['warn', 20],
  'max-params': ['warn', 4],
  'max-nested-callbacks': ['warn', 3],
  'max-lines': ['warn', { max: 400, skipBlankLines: true, skipComments: true }],

  // Clarity and simplicity
  'no-else-return': 'warn',
  'no-nested-ternary': 'warn',
  'no-unneeded-ternary': 'warn',
  'no-restricted-syntax': ['error', ...restrictedSyntax]
};

/**
 * The config every package starts from. `rootDir` is the package's own folder (`import.meta.dirname`), whose tsconfig
 * projects must include every linted file. `presets` are a runtime's or framework's configs: they go before
 * eslint-config-prettier, which must itself come before the shared rules or it would turn `curly` off.
 */
export function baseConfig(rootDir: string, presets: Linter.Config[] = []): Linter.Config[] {
  return defineConfig([
    globalIgnores(['**/node_modules/**', '**/coverage/**', '**/.cache/**', '**/*.tsbuildinfo', 'dist/**']),
    js.configs.recommended,
    tseslint.configs.strictTypeChecked,
    tseslint.configs.stylisticTypeChecked,
    { languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: rootDir } } },
    presets,
    prettier,
    { rules },
    {
      // A describe holds every case for one module, tests may assert, and `expect(await …)` is the runner's own idiom.
      files: ['tests/**/*.{ts,tsx}'],
      rules: {
        'max-lines-per-function': 'off',
        'max-nested-callbacks': 'off',
        'max-statements': 'off',
        '@typescript-eslint/consistent-type-assertions': 'off',
        'no-restricted-syntax': 'off'
      }
    }
  ]);
}
