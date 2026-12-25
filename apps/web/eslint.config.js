import { defineConfig } from 'eslint/config';

import { restrictedSyntax } from '@cortex/eslint-config/base';
import { reactConfig } from '@cortex/eslint-config/react';

const noUseState = {
  name: 'react',
  importNames: ['useState'],
  message: 'Use useReducer, with a context when several components need the state.'
};

const screenImport = { regex: '^~/(pages/|layouts/|router$)', message: 'Only the router imports pages and layouts.' };
const clientImport = {
  regex: '^~/lib/http-client$',
  message: 'Only services/ talks to the server: use the service of the resource, or add to it.'
};
const serviceImport = {
  regex: '^~/(services/|lib/http-client$)',
  message: 'What is on the screen asks through a hook or the state, which use the services.'
};
const noFetch = { name: 'fetch', message: 'Only lib/http-client.ts sends requests: use the service of the resource.' };

/** What people read is in `src/i18n/messages/`, in every language: these find what was written where it is shown instead. */
const untranslated = 'Put the text in src/i18n/messages/, in every language, and ask for it with t().';
const textSyntax = [
  {
    // The language can be another by the time it is used.
    selector: 'CallExpression[callee.name=/^(t|formatNumber|formatDate|formatNames)$/]:not(:function *)',
    message: 'Ask for a text as it is drawn: a module is loaded only once, in the language of that moment.'
  },
  // Cortex and Git are called so in every language.
  { selector: 'JSXText[value=/[a-z]{2}/]:not([value=/^\\s*(Cortex|Git)\\s*$/])', message: untranslated },
  {
    selector: 'JSXAttribute[name.name=/^(aria-label|title|description|label|placeholder|alt)$/] Literal[value=/^[A-Z][a-z]/]',
    message: untranslated
  },
  {
    // A sentence, or the start of one. What the console and an error say is for who works on the app.
    selector:
      ':matches(Literal[value=/^[A-Z][a-z]+ [a-z]/], TemplateElement[value.raw=/^[A-Z][a-z]+ [a-z]/]):not(:matches(NewExpression, CallExpression[callee.object.name="console"]) *)',
    message: untranslated
  }
];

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
      'no-restricted-properties': ['error', { object: 'React', property: 'useState', message: noUseState.message }],
      'no-restricted-globals': ['error', noFetch],
      'no-restricted-syntax': ['error', ...restrictedSyntax, ...textSyntax]
    }
  },
  {
    // A list with a line for each text the app has. In parts, it would be harder to compare with that of another language.
    files: ['src/i18n/messages/**'],
    rules: { 'max-lines': 'off', 'no-restricted-syntax': ['error', ...restrictedSyntax] }
  },
  {
    files: ['src/lib/http-client.ts'],
    rules: { 'no-restricted-globals': 'off' }
  },
  // Each folder reaches only those under it, so that the router is the one place pages and layouts meet. A later block replaces the
  // whole rule for its files, so each repeats `noUseState`.
  {
    files: ['src/router.tsx'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [noUseState],
          patterns: [{ regex: '^~/(?!pages/|layouts/|paths$)', message: 'The router imports only pages, layouts and the paths.' }]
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
        {
          paths: [noUseState],
          patterns: [{ regex: '^~/(layouts/|router$)', message: 'A page is put in its layout by the router.' }, serviceImport]
        }
      ]
    }
  },
  {
    files: ['src/components/**', 'src/layouts/**'],
    rules: {
      'no-restricted-imports': ['error', { paths: [noUseState], patterns: [screenImport, serviceImport] }]
    }
  },
  {
    files: ['src/hooks/**'],
    rules: {
      'no-restricted-imports': ['error', { paths: [noUseState], patterns: [screenImport, clientImport] }]
    }
  },
  {
    // What a service gives is the server's answer: what becomes of it is up to the state or the component that asked.
    files: ['src/services/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        { paths: [noUseState], patterns: [{ regex: '^~/(?!lib/)', message: 'A service knows only lib/ and the protocol.' }] }
      ]
    }
  },
  {
    // Plain functions, which can be read and tested without the screen, the state or a server.
    files: ['src/helpers/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [noUseState],
          patterns: [
            { regex: '^(react|~/(?!helpers/|i18n/|lib/(?!http-client$)))', message: 'A helper knows only i18n/, lib/ and the protocol.' }
          ]
        }
      ]
    }
  },
  {
    // The texts and the language they are in, for all the others to use.
    files: ['src/i18n/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        { paths: [noUseState], patterns: [{ regex: '^(@cortex/|~/(?!i18n/|lib/))', message: 'i18n/ knows only lib/.' }, clientImport] }
      ]
    }
  },
  {
    // Nothing here is about this app: it could be taken to another one as it is. A toast is shown by a primitive, which knows no more.
    files: ['src/lib/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [noUseState],
          patterns: [
            { regex: '^(@cortex/|~/(?!lib/|components/ui/))', message: 'lib/ knows nothing of this app: helpers/ is for what does.' }
          ]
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
          patterns: [{ regex: '^~/(pages/|layouts/|router$|components/)', message: 'State knows nothing of the screen.' }, clientImport]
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
