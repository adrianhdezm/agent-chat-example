import { PickList } from '~/components/pick-list';
import { t } from '~/i18n/i18n';
import { useSkillList } from '~/state/skill-list/skill-list.context';

interface AgentSkillsFieldProps {
  /** The ids of the skills the agent has. */
  readonly skillIds: readonly string[];
  readonly onEdit: (skillIds: readonly string[]) => void;
}

/** Which of the skills there are an agent has: each can be given to it or taken from it. */
export function AgentSkillsField({ skillIds, onEdit }: AgentSkillsFieldProps) {
  const { status, skills } = useSkillList();
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="text-sm font-medium">{t('common.skills')}</legend>
      <p className="text-sm text-muted-foreground">{t('agents.skillsHint')}</p>
      {status === 'loading' && <p className="text-sm text-muted-foreground">{t('agents.skillsLoading')}</p>}
      {status === 'failed' && <p className="text-sm text-muted-foreground">{t('agents.skillsFailed')}</p>}
      {status === 'ready' && skills.length === 0 && <p className="text-sm text-muted-foreground">{t('agents.skillsEmpty')}</p>}
      {skills.length > 0 && <PickList name="skills" items={skills} pickedIds={skillIds} onPick={onEdit} />}
    </fieldset>
  );
}
