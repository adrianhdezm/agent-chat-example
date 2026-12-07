import { defineConfig } from 'eslint/config';

import { reactConfig } from '@agent-chat/eslint-config/react';

export default defineConfig([
  reactConfig(import.meta.dirname),
  {
    // Written by the shadcn CLI in its own style; rewriting it would turn every registry update into a conflict.
    files: ['src/components/ui/**', 'src/hooks/use-highlighted-code.ts', 'src/lib/highlighter.tsx'],
    rules: {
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
