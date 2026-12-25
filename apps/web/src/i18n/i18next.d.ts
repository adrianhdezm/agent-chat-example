import 'i18next';

import type { en } from '~/i18n/messages/en';

declare module 'i18next' {
  /** Has the compiler know every key, and what each text needs to be given. */
  interface CustomTypeOptions {
    readonly defaultNS: 'translation';
    readonly resources: { readonly translation: typeof en };
  }
}
