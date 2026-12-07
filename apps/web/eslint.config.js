import { defineConfig } from 'eslint/config';

import { reactConfig } from '@agent-chat/eslint-config/react';

const noUseState = {
  name: 'react',
  importNames: ['useState'],
  message: 'Use useReducer, with a context when several components need the state.'
};
const noReactMarkdown = {
  group: ['react-markdown'],
  message: 'Show Markdown through components/markdown.tsx, which treats it as untrusted.'
};

export default defineConfig([
  reactConfig(import.meta.dirname),
  {
    // The agent's text is untrusted, and components/markdown.tsx is where it is made safe: these are the ways around it.
    files: ['src/**/*.{ts,tsx}'],
    rules: { 'react/no-danger': 'error' }
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', { paths: [noUseState], patterns: [noReactMarkdown] }],
      'no-restricted-properties': ['error', { object: 'React', property: 'useState', message: noUseState.message }]
    }
  },
  {
    // The one place that may; a later entry replaces the whole rule, so it repeats the rest.
    files: ['src/components/markdown.tsx'],
    rules: { 'no-restricted-imports': ['error', { paths: [noUseState] }] }
  },
  {
    // Written by the shadcn CLI in its own style; rewriting it would turn every registry update into a conflict.
    files: ['src/components/ui/**', 'src/hooks/use-highlighted-code.ts', 'src/lib/highlighter.tsx'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [noReactMarkdown] }],
      'no-restricted-properties': 'off',
      '@typescript-eslint/consistent-type-assertions': 'off',
      '@typescript-eslint/consistent-type-imports': 'off',
      '@typescript-eslint/no-confusing-void-expression': 'off',
      '@typescript-eslint/no-empty-function': 'off',
      '@typescript-eslint/restrict-template-expressions': 'off',
      // A primitive forwards its semantics: the component that uses it supplies the control and its label.
      'jsx-a11y/click-events-have-key-events': 'off',
      'jsx-a11y/no-noninteractive-element-interactions': 'off',
      // A scrollable code block takes focus so it can be scrolled from the keyboard.
      'jsx-a11y/no-noninteractive-tabindex': 'off'
    }
  }
]);
