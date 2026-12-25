import { createInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';

import { type LanguageSetting, keepLanguageSetting, languageFor, readLanguageSetting } from '~/i18n/language';
import { de } from '~/i18n/messages/de';
import { en } from '~/i18n/messages/en';
import { es } from '~/i18n/messages/es';

const i18n = createInstance();

// Before anything is drawn: the texts are here already, so there is nothing to wait for.
void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, es: { translation: es }, de: { translation: de } },
  lng: languageFor(readLanguageSetting(), navigator.languages),
  fallbackLng: 'en',
  initAsync: false,
  // React shows what is put into a text as text.
  interpolation: { escapeValue: false }
});

/**
 * A text of `messages/`, in the language that is shown. Asked for as it is drawn, and never as a module is loaded, which would keep the
 * language of that moment: lint refuses it.
 */
export const { t } = i18n;

/** The language that is shown, as `Intl` takes it. */
export function currentLanguage(): string {
  return i18n.language;
}

/** Shows the app in another language from now on, and in this browser's next visits. */
export async function changeLanguage(setting: LanguageSetting): Promise<void> {
  keepLanguageSetting(setting);
  await i18n.changeLanguage(languageFor(setting, navigator.languages));
}

/** Calls `onChange` each time another language is shown. What it gives ends that. */
export function watchLanguage(onChange: () => void): () => void {
  i18n.on('languageChanged', onChange);
  return () => {
    i18n.off('languageChanged', onChange);
  };
}
