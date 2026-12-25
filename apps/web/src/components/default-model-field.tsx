import { useId } from 'react';

import { HARNESS_NAME, type Harnesses, MODELS, MODEL_NAME, modelIdSchema } from '@cortex/protocol';

import { SettingRow } from '~/components/setting-row';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select';
import { useAgentListActions } from '~/state/agent-list/agent-list.context';

/** The model a harness runs what names none on: its built-in agent, and the threads with it that were not switched to another. */
export function DefaultModelField({ harness: { id: harness, defaultModel } }: { readonly harness: Harnesses['harnesses'][number] }) {
  const { changeHarness } = useAgentListActions();
  const id = useId();
  const name = HARNESS_NAME[harness];
  return (
    <SettingRow
      id={id}
      label={`Default ${name} model`}
      description={`For ${name} and any agent without a model of its own. Open threads take it from their next message, unless you picked a model there.`}
    >
      <Select
        name={`default-model-${harness}`}
        value={defaultModel}
        onValueChange={(next) => {
          const picked = modelIdSchema.safeParse(next);
          if (picked.success && picked.data !== defaultModel) {
            void changeHarness(harness, { defaultModel: picked.data });
          }
        }}
      >
        <SelectTrigger id={id} aria-describedby={`${id}-description`} className="w-full sm:w-52">
          <SelectValue>{MODEL_NAME[defaultModel]}</SelectValue>
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          <SelectGroup>
            {MODELS[harness].map((model) => (
              <SelectItem key={model} value={model}>
                {MODEL_NAME[model]}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </SettingRow>
  );
}
