import { describe, expect, it } from 'vitest';

import { languageFor, toLanguageSetting } from '~/i18n/language';

describe('language', () => {
  it.each([
    ['the one picked, whatever the browser asks for', 'de', ['es-ES', 'en'], 'de'],
    ['the first the browser asks for', 'system', ['es', 'de', 'en'], 'es'],
    ['the first there is, whatever its country', 'system', ['fr-CA', 'de-AT', 'en-US'], 'de'],
    ['English when there is none', 'system', ['fr', 'it-IT'], 'en'],
    ['English when the browser asks for nothing', 'system', [], 'en']
  ] as const)('shows %s', (_case, setting, asked, expected) => {
    expect(languageFor(setting, asked)).toBe(expected);
  });

  it.each([
    ['es', 'es'],
    ['fr', 'system'],
    [null, 'system']
  ])('takes %s that was kept for %s', (kept, setting) => {
    expect(toLanguageSetting(kept)).toBe(setting);
  });
});
