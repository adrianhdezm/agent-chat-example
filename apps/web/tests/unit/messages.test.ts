import { describe, expect, it } from 'vitest';

import { de } from '~/i18n/messages/de';
import { en } from '~/i18n/messages/en';
import { es } from '~/i18n/messages/es';

/** Every text under its whole key, as `common.save`. */
function textsOf(messages: object, prefix = ''): readonly (readonly [key: string, text: string])[] {
  return Object.entries(messages).flatMap(([key, value]: [string, unknown]) =>
    typeof value === 'string' ? [[prefix + key, value] as const] : textsOf(value as object, `${prefix}${key}.`)
  );
}

/** What the app puts in a text, and the tags it draws there, in no order: languages put them where they need them. */
function slotsOf(text: string): readonly string[] {
  return (text.match(/\{\{.*?\}\}|<\/?[a-z]+\/?>/g) ?? []).toSorted();
}

// The types see to it that no text is missing.
describe.each([
  ['es', es],
  ['de', de]
])('messages in %s', (_language, messages) => {
  const translated = new Map(textsOf(messages));

  it.each(textsOf(en))('have what the app puts in %s', (key, text) => {
    expect(slotsOf(translated.get(key) ?? '')).toEqual(slotsOf(text));
  });

  it('are none of them empty', () => {
    expect([...translated].filter(([, text]) => text.trim() === '')).toEqual([]);
  });
});
