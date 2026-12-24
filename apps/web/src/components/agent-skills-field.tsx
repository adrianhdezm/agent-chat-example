import { useId } from 'react';

import { useSkillList } from '~/state/skill-list/skill-list.context';

interface AgentSkillsFieldProps {
  /** The ids of the skills the agent has. */
  readonly skillIds: readonly string[];
  readonly onEdit: (skillIds: readonly string[]) => void;
}

/** Which of the skills there are an agent has: each can be given to it or taken from it. */
export function AgentSkillsField({ skillIds, onEdit }: AgentSkillsFieldProps) {
  const { status, skills } = useSkillList();
  const fieldId = useId();
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="text-sm font-medium">Skills</legend>
      <p className="text-sm text-muted-foreground">
        What the agent takes up when a task calls for it. A thread has them as they are when it begins, and takes them again when it is
        asked to with Update skills, or switched to another model.
      </p>
      {status === 'loading' && <p className="text-sm text-muted-foreground">Loading the skills…</p>}
      {status === 'failed' && <p className="text-sm text-muted-foreground">The skills could not be loaded.</p>}
      {status === 'ready' && skills.length === 0 && (
        <p className="text-sm text-muted-foreground">There are none yet. Make one under Skills, in the sidebar.</p>
      )}
      {skills.length > 0 && (
        <ul className="flex max-h-[40dvh] flex-col divide-y overflow-y-auto rounded-lg border">
          {skills.map(({ id, name, description }) => (
            <li key={id}>
              {/* The whole row gives or takes the skill, which is named by its name alone, with what it does as its description. */}
              <label className="grid cursor-pointer grid-cols-[auto_minmax(0,1fr)] gap-x-3 px-3 py-2 hover:bg-muted/50">
                <input
                  type="checkbox"
                  name="skills"
                  value={id}
                  checked={skillIds.includes(id)}
                  // In the order they are listed, and without one that is gone since.
                  onChange={(event) => {
                    const isHeld = (skillId: string): boolean => (skillId === id ? event.target.checked : skillIds.includes(skillId));
                    onEdit(skills.filter((skill) => isHeld(skill.id)).map((skill) => skill.id));
                  }}
                  aria-labelledby={`${fieldId}-${id}-name`}
                  aria-describedby={`${fieldId}-${id}-description`}
                  className="row-span-2 mt-1 size-4 accent-primary"
                />
                <span id={`${fieldId}-${id}-name`} className="truncate font-mono text-sm">
                  {name}
                </span>
                <span id={`${fieldId}-${id}-description`} className="line-clamp-2 text-sm wrap-anywhere text-muted-foreground">
                  {description}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}
