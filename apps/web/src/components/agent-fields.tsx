import { useId } from 'react';

import { EFFORTS, HARNESS_NAME, MODELS, MODEL_NAME, harnessIdSchema } from '@cortex/protocol';

import { AgentMcpServersField } from '~/components/agent-mcp-servers-field';
import { AgentSkillsField } from '~/components/agent-skills-field';
import { HarnessIcon } from '~/components/harness-icon';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select';
import { Textarea } from '~/components/ui/textarea';
import { type AgentFieldValues, effortFieldOf, takesEffort } from '~/helpers/agent-form.helper';
import { t } from '~/i18n/i18n';
import { useAgentList } from '~/state/agent-list/agent-list.context';
import { defaultModelOf, lacksSetup } from '~/state/agent-list/agent-list.selectors';

interface FieldsProps {
  readonly fields: AgentFieldValues;
  readonly onEdit: (changes: Partial<AgentFieldValues>) => void;
}

function HarnessField({ fields, onEdit }: FieldsProps) {
  const { harnesses } = useAgentList();
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{t('agents.runsOn')}</Label>
      <Select
        name="harness"
        value={fields.harness}
        onValueChange={(next) => {
          const harness = harnessIdSchema.safeParse(next);
          if (harness.success) {
            // The other harness has none of the models of this one: the agent starts on the one it runs with, and on its effort.
            const model = defaultModelOf(harness.data, harnesses) ?? '';
            onEdit(harness.data === fields.harness ? {} : { harness: harness.data, model, effort: effortFieldOf(model) });
          }
        }}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue>
            <HarnessIcon harness={fields.harness} />
            {HARNESS_NAME[fields.harness]}
          </SelectValue>
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          <SelectGroup>
            {harnessIdSchema.options.map((harness) => (
              <SelectItem key={harness} value={harness} disabled={lacksSetup(harness, harnesses)}>
                <HarnessIcon harness={harness} className="mt-0.5" />
                {HARNESS_NAME[harness]}
                {lacksSetup(harness, harnesses) && <span className="text-muted-foreground"> {t('common.notSetUp')}</span>}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </div>
  );
}

function ModelField({ fields, onEdit }: FieldsProps) {
  const id = useId();
  const picked = MODELS[fields.harness].find((model) => model === fields.model);
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{t('agents.model')}</Label>
      {/* One for each harness: with other items under it, the select would drop the model it was just given. */}
      <Select
        key={fields.harness}
        name="model"
        value={fields.model}
        onValueChange={(model) => {
          // Another model has an effort of its own, or takes none.
          onEdit(model === fields.model ? {} : { model: model ?? '', effort: effortFieldOf(model ?? '') });
        }}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue>{picked === undefined ? t('agents.pickModel') : MODEL_NAME[picked]}</SelectValue>
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          <SelectGroup>
            {MODELS[fields.harness].map((model) => (
              <SelectItem key={model} value={model}>
                {MODEL_NAME[model]}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </div>
  );
}

function EffortField({ fields, onEdit }: FieldsProps) {
  const id = useId();
  const isTaken = takesEffort(fields.model);
  const picked = EFFORTS.find((effort) => effort === fields.effort);
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{t('agents.effort')}</Label>
      <Select
        name="effort"
        value={fields.effort}
        disabled={!isTaken}
        onValueChange={(effort) => {
          onEdit({ effort: effort ?? '' });
        }}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue>{picked === undefined ? t('agents.noEffort') : t(`run.effort.${picked}`)}</SelectValue>
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          <SelectGroup>
            {EFFORTS.map((effort) => (
              <SelectItem key={effort} value={effort}>
                {t(`run.effort.${effort}`)}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </div>
  );
}

/** What makes up an agent, to be filled in. */
export function AgentFields({ fields, onEdit }: FieldsProps) {
  const id = useId();
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-name`}>{t('common.name')}</Label>
          <Input
            id={`${id}-name`}
            name="name"
            autoComplete="off"
            placeholder={t('agents.namePlaceholder')}
            value={fields.name}
            onChange={(event) => {
              onEdit({ name: event.target.value });
            }}
          />
        </div>
        <HarnessField fields={fields} onEdit={onEdit} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <ModelField fields={fields} onEdit={onEdit} />
        <EffortField fields={fields} onEdit={onEdit} />
      </div>
      <div className="flex min-h-0 flex-col gap-1.5">
        <Label htmlFor={`${id}-instructions`}>{t('common.instructions')}</Label>
        <Textarea
          id={`${id}-instructions`}
          name="instructions"
          autoComplete="off"
          placeholder={t('agents.instructionsPlaceholder')}
          value={fields.instructions}
          onChange={(event) => {
            onEdit({ instructions: event.target.value });
          }}
          className="max-h-[40dvh] min-h-40"
        />
      </div>
      <AgentSkillsField
        skillIds={fields.skillIds}
        onEdit={(skillIds) => {
          onEdit({ skillIds });
        }}
      />
      <AgentMcpServersField
        mcpServerIds={fields.mcpServerIds}
        onEdit={(mcpServerIds) => {
          onEdit({ mcpServerIds });
        }}
      />
    </>
  );
}
