import { defineConfig } from 'eslint/config';

import { reactConfig } from '@cortex/eslint-config/react';

const noUseState = {
  name: 'react',
  importNames: ['useState'],
  message: 'Use useReducer, with a context when several components need the state.'
};

export default defineConfig([
  reactConfig(import.meta.dirname),
  {
    // The agent's text is untrusted: React shows it as text, and this is the way around that.
    files: ['src/**/*.{ts,tsx}'],
    rules: { 'react/no-danger': 'error' }
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', { paths: [noUseState] }],
      'no-restricted-properties': ['error', { object: 'React', property: 'useState', message: noUseState.message }]
    }
  },
  // Each folder reaches only those under it, so that the router is the one place pages and layouts meet. A later block replaces the
  // whole rule for its files, so each repeats `noUseState`.
  {
    files: ['src/router/routes.tsx'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [noUseState],
          patterns: [{ regex: '^~/(?!pages/|layouts/|router/)', message: 'The router imports only pages and layouts.' }]
        }
      ]
    }
  },
  {
    // A page that drew its layout itself would mount it again on every navigation: the router puts it around the page.
    files: ['src/pages/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        { paths: [noUseState], patterns: [{ regex: '^~/(layouts|router/routes)', message: 'A page is put in its layout by the router.' }] }
      ]
    }
  },
  {
    files: ['src/components/**', 'src/hooks/**', 'src/lib/**', 'src/state/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [noUseState],
          patterns: [{ regex: '^~/(pages|layouts|router/routes)', message: 'Only the router imports pages and layouts.' }]
        }
      ]
    }
  },
  {
    // State knows nothing of how it is shown: a provider says what went wrong through `lib/`.
    files: ['src/state/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [noUseState],
          patterns: [{ regex: '^~/(pages|layouts|router/routes|components)/', message: 'State knows nothing of the screen.' }]
        }
      ]
    }
  },
  {
    // Written by the shadcn CLI in its own style; rewriting it would turn every registry update into a conflict.
    files: ['src/components/ui/**', 'src/hooks/use-highlighted-code.ts', 'src/hooks/use-mobile.ts', 'src/lib/highlighter.tsx'],
    rules: {
      'max-lines': 'off',
      'max-lines-per-function': 'off',
      'no-restricted-imports': 'off',
      'no-restricted-properties': 'off',
      '@typescript-eslint/consistent-type-assertions': 'off',
      '@typescript-eslint/consistent-type-definitions': 'off',
      '@typescript-eslint/consistent-type-imports': 'off',
      '@typescript-eslint/no-confusing-void-expression': 'off',
      '@typescript-eslint/no-empty-function': 'off',
      '@typescript-eslint/restrict-template-expressions': 'off',
      // `useIsMobile` reads the width once it is mounted.
      'react-hooks/set-state-in-effect': 'off',
      // A primitive forwards its semantics: the component that uses it supplies the control and its label.
      'jsx-a11y/click-events-have-key-events': 'off',
      'jsx-a11y/label-has-associated-control': 'off',
      'jsx-a11y/no-noninteractive-element-interactions': 'off',
      // A code block takes the focus so that the keyboard can scroll it.
      'jsx-a11y/no-noninteractive-tabindex': 'off'
    }
  }
]);
