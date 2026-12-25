import { useId } from 'react';

import { HARNESS_NAME, type Harnesses, harnessIdSchema, needsSetup } from '@cortex/protocol';

import { HarnessIcon } from '~/components/harness-icon';
import { SettingRow } from '~/components/setting-row';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select';
import { t } from '~/i18n/i18n';
import { useAgentListActions } from '~/state/agent-list/agent-list.context';

/** Which of Claude and Codex a new thread is with, until its first message says otherwise. */
export function DefaultHarnessField({ harnesses: { harnesses, defaultHarness } }: { readonly harnesses: Harnesses }) {
  const { changeHarness } = useAgentListActions();
  const id = useId();
  return (
    <SettingRow id={id} label={t('settings.defaultAgent')} description={t('settings.defaultAgentHint')}>
      <Select
        name="default-harness"
        value={defaultHarness}
        onValueChange={(next) => {
          const picked = harnessIdSchema.safeParse(next);
          if (picked.success && picked.data !== defaultHarness) {
            void changeHarness(picked.data, { isDefault: true });
          }
        }}
      >
        <SelectTrigger id={id} aria-describedby={`${id}-description`} className="w-full sm:w-52">
          <SelectValue>
            <HarnessIcon harness={defaultHarness} />
            {HARNESS_NAME[defaultHarness]}
          </SelectValue>
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          <SelectGroup>
            {harnesses.map((harness) => (
              <SelectItem key={harness.id} value={harness.id} disabled={needsSetup(harness.status)}>
                <HarnessIcon harness={harness.id} className="mt-0.5" />
                {HARNESS_NAME[harness.id]}
                {needsSetup(harness.status) && <span className="text-muted-foreground"> {t(`harness.status.${harness.status}`)}</span>}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </SettingRow>
  );
}
