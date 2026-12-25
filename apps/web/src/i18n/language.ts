import { readStored, store } from '~/lib/browser-store';

const KEY = 'cortex.language';

/** The languages the app is translated into, each by its own name, for who does not read the one that is shown. */
export const LANGUAGE_NAME = { en: 'English', es: 'Español', de: 'Deutsch' } as const;

export type Language = keyof typeof LANGUAGE_NAME;

/** What was picked in this browser: a language, or `system` for whichever the browser asks for. */
export type LanguageSetting = Language | 'system';

export const LANGUAGES = ['en', 'es', 'de'] as const satisfies readonly Language[];

/** The setting of that name; `system` for any other, as for none. */
export function toLanguageSetting(value: string | null): LanguageSetting {
  return LANGUAGES.find((language) => language === value) ?? 'system';
}

export function readLanguageSetting(): LanguageSetting {
  return toLanguageSetting(readStored(KEY));
}

export function keepLanguageSetting(setting: LanguageSetting): void {
  store(KEY, setting === 'system' ? null : setting);
}

/** The language to show: the one picked, or else the first the browser asks for that there is, whatever its country, or else English. */
export function languageFor(setting: LanguageSetting, asked: readonly string[]): Language {
  if (setting !== 'system') {
    return setting;
  }
  const primary = asked.map((tag) => tag.toLowerCase().split('-', 1)[0]);
  return primary.map((tag) => LANGUAGES.find((language) => language === tag)).find((language) => language !== undefined) ?? 'en';
}
