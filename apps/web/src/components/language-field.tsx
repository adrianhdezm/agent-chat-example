import { useEffect, useId, useReducer, useRef } from 'react';

import { SettingRow } from '~/components/setting-row';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select';
import { changeLanguage, currentLanguage, t } from '~/i18n/i18n';
import { LANGUAGES, LANGUAGE_NAME, type LanguageSetting, languageFor, readLanguageSetting, toLanguageSetting } from '~/i18n/language';

/** Whether a language was just picked here, for the field that takes this one's place: the whole app is drawn anew, and the focus lost. */
let isFocusLost = false;

function nameOf(setting: LanguageSetting): string {
  return setting === 'system' ? t('language.system') : LANGUAGE_NAME[setting];
}

/** What the app is shown in, in this browser: a language, or whichever the browser asks for. */
export function LanguageField() {
  const [setting, change] = useReducer((_setting: LanguageSetting, next: LanguageSetting) => next, undefined, readLanguageSetting);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (isFocusLost) {
      isFocusLost = false;
      triggerRef.current?.focus();
    }
  }, []);

  const handleChange = (next: LanguageSetting): void => {
    isFocusLost = languageFor(next, navigator.languages) !== currentLanguage();
    change(next);
    void changeLanguage(next);
  };

  return (
    <SettingRow id={id} label={t('language.label')} description={t('language.description')}>
      <Select
        name="language"
        value={setting}
        onValueChange={(next) => {
          handleChange(toLanguageSetting(next));
        }}
      >
        <SelectTrigger ref={triggerRef} id={id} aria-describedby={`${id}-description`} className="w-full sm:w-52">
          <SelectValue>{nameOf(setting)}</SelectValue>
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          <SelectGroup>
            {(['system', ...LANGUAGES] as const).map((option) => (
              <SelectItem key={option} value={option} lang={option === 'system' ? undefined : option}>
                {nameOf(option)}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </SettingRow>
  );
}
