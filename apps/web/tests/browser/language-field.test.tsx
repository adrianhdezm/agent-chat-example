import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import { LanguageRoot } from '~/components/language-root';
import { changeLanguage } from '~/i18n/i18n';
import { GeneralSettingsPage } from '~/pages/general-settings.page';

import { PageFrame } from '../utils/page-frame';
import { StubContexts } from '../utils/stub-contexts';

const show = () =>
  render(
    <LanguageRoot>
      <StubContexts>
        <PageFrame>
          <GeneralSettingsPage />
        </PageFrame>
      </StubContexts>
    </LanguageRoot>
  );

const picker = (name: string) => page.getByRole('combobox', { name, exact: true });
const pick = async (name: string, option: string): Promise<void> => {
  await picker(name).click();
  await page.getByRole('option', { name: option }).click();
};

describe('language-field', () => {
  afterEach(async () => {
    await cleanup();
    vi.restoreAllMocks();
    await changeLanguage('system');
  });

  it('shows everything in the language that is picked, at once, and keeps the focus where it was', async () => {
    await show();
    await expect.element(picker('Language')).toMatchTextContent(/Same as the browser/);

    await pick('Language', 'Español');
    await expect.element(page.getByRole('heading', { name: 'General' })).toBeVisible();
    await expect.element(picker('Idioma')).toMatchTextContent(/Español/);
    await expect.element(picker('Idioma')).toHaveFocus();
    await expect.element(page.getByRole('switch', { name: 'Notificaciones' })).toBeVisible();
    expect(document.documentElement.lang).toBe('es');

    await pick('Idioma', 'Deutsch');
    await expect.element(picker('Sprache')).toMatchTextContent(/Deutsch/);
    await expect.element(page.getByRole('heading', { name: 'Allgemein' })).toBeVisible();
    expect(document.documentElement.lang).toBe('de');
  });

  it('keeps the language for the next visit, and goes by the browser again when asked to', async () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['de-CH', 'en']);
    await show();

    await pick('Language', 'Español');
    await expect.element(picker('Idioma')).toBeVisible();
    expect(window.localStorage.getItem('cortex.language')).toBe('es');
    await pick('Idioma', 'El del navegador');

    await expect.element(picker('Sprache')).toMatchTextContent(/Wie im Browser/);
    expect(window.localStorage.getItem('cortex.language')).toBeNull();
  });
});
