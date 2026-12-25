import { Fragment, type ReactNode, useEffect, useSyncExternalStore } from 'react';

import { currentLanguage, watchLanguage } from '~/i18n/i18n';

/**
 * Draws the app anew when another language is shown, so that a component only has to ask for its texts with `t` as it is drawn. What
 * they held is lost: the language is changed in the settings, where nothing waits to be saved.
 */
export function LanguageRoot({ children }: { readonly children: ReactNode }) {
  const language = useSyncExternalStore(watchLanguage, currentLanguage);
  useEffect(() => {
    // What a screen reader goes by to pronounce the page, and a browser to offer to translate it.
    document.documentElement.lang = language;
  }, [language]);
  return <Fragment key={language}>{children}</Fragment>;
}
