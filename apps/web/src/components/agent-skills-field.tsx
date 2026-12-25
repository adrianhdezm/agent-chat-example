import { FieldHelp } from '~/components/field-help';
import { PickList } from '~/components/pick-list';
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
      <legend className="sr-only">Skills</legend>
      <div className="flex items-center gap-1">
        <span aria-hidden="true" className="text-sm font-medium">
          Skills
        </span>
        <FieldHelp about="Skills">
          A thread takes the skills as they are when it begins. Update skills in the thread takes them again, and so does switching its
          model.
        </FieldHelp>
      </div>
      {status === 'loading' && <p className="text-sm text-muted-foreground">Loading the skills…</p>}
      {status === 'failed' && <p className="text-sm text-muted-foreground">The skills could not be loaded.</p>}
      {status === 'ready' && skills.length === 0 && (
        <p className="text-sm text-muted-foreground">There are none yet. Make one under Skills, in the sidebar.</p>
      )}
      {skills.length > 0 && <PickList name="skills" items={skills} pickedIds={skillIds} onPick={onEdit} />}
    </fieldset>
  );
}
