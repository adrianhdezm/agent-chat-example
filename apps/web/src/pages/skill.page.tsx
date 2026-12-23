import { GraduationCapIcon, Trash2Icon } from 'lucide-react';
import { type SubmitEvent, useId, useReducer, useRef } from 'react';
import { Link, Navigate, useParams } from 'react-router';

import type { Skill, SkillVersion } from '@cortex/protocol';

import { ConfirmDestructive } from '~/components/confirm-destructive';
import { FormActions } from '~/components/form-actions';
import { LoadError } from '~/components/load-error';
import { NoticePage } from '~/components/notice';
import { PageHeader } from '~/components/page-header';
import { SkillNotFoundPicture } from '~/components/pictures';
import { SkillFields } from '~/components/skill-fields';
import { SkillVersions } from '~/components/skill-versions';
import { Button, buttonVariants } from '~/components/ui/button';
import { Skeleton } from '~/components/ui/skeleton';
import { UnsavedChangesGuard } from '~/components/unsaved-changes-guard';
import { fieldsOfVersion } from '~/helpers/skill-form.helper';
import { describeSkill } from '~/helpers/skill.helper';
import { useSkillForm } from '~/hooks/use-skill-form';
import { SKILLS_PATH } from '~/paths';
import { useSkillList, useSkillListActions } from '~/state/skill-list/skill-list.context';

/** The form that changes the skill, and under it its versions, as one of them can be put in the form again. */
function EditSkill({ skill }: { readonly skill: Skill }) {
  const { fields, isChanged, status, error, edit, discard, submit } = useSkillForm(skill);
  const formRef = useRef<HTMLFormElement>(null);

  const handleSubmit = (event: SubmitEvent): void => {
    event.preventDefault();
    void submit();
  };

  const restore = (version: SkillVersion): void => {
    edit(fieldsOfVersion(version));
    // The form is above the versions, and may be out of sight: the focus brings it back, on what the version changes most.
    const instructions = formRef.current?.elements.namedItem('instructions');
    if (instructions instanceof HTMLElement) {
      instructions.focus();
    }
  };

  return (
    <>
      <form ref={formRef} onSubmit={handleSubmit} className="flex flex-col gap-4">
        <SkillFields fields={fields} onEdit={edit} />
        <FormActions status={status} error={error} isChanged={isChanged} discard={discard} />
        <UnsavedChangesGuard isChanged={isChanged} what="skill" />
      </form>
      <SkillVersions skill={skill} onRestore={restore} />
    </>
  );
}

/** Apart from the rest, at the end: what it does cannot be undone. */
function DeleteSection({ skill }: { readonly skill: Skill }) {
  const { remove } = useSkillListActions();
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="mt-4 flex flex-col gap-3 rounded-xl border border-destructive/40 p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
    >
      <div className="text-sm">
        <h2 id={titleId} className="font-medium">
          Delete this skill
        </h2>
        <p className="text-muted-foreground">Every version of it goes with it, and the agents that have it lose it.</p>
      </div>
      <ConfirmDestructive
        trigger={<Button variant="destructive" className="self-start sm:self-auto" />}
        title={`Delete ${skill.name}?`}
        description="The skill and every version of it are deleted for good, and the agents that have it lose it. Threads that have begun keep what it said."
        onConfirm={() => void remove(skill.id)}
      >
        <Trash2Icon /> Delete skill
      </ConfirmDestructive>
    </section>
  );
}

function SkillDetails({ skill }: { readonly skill: Skill }) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 p-4 sm:p-6">
      <div className="flex items-center gap-3">
        <GraduationCapIcon aria-hidden="true" className="size-8 shrink-0 text-muted-foreground" />
        <div className="min-w-0">
          <h1 className="truncate font-mono text-lg font-medium">{skill.name}</h1>
          <p className="truncate text-sm text-muted-foreground">{describeSkill(skill)}</p>
        </div>
      </div>
      <EditSkill skill={skill} />
      <DeleteSection skill={skill} />
    </div>
  );
}

/** A skill's own page, where it is changed and deleted. One that is deleted while it is open leads back to the others. */
export function SkillPage() {
  const { skillId } = useParams();
  const { status, skills, error } = useSkillList();
  const { refresh } = useSkillListActions();
  const skill = skills.find(({ id }) => id === skillId);
  // Tells a skill that was here until now from one that never was.
  const [shownId, setShownId] = useReducer((_shownId: string | null, next: string) => next, null);
  if (skill && skill.id !== shownId) {
    setShownId(skill.id);
  }
  if (!skill && status === 'ready') {
    return skillId === shownId ? (
      <Navigate to={SKILLS_PATH} replace />
    ) : (
      <NoticePage picture={<SkillNotFoundPicture />} title="Skill not found" description="It may have been deleted, or the link is wrong.">
        <Link to={SKILLS_PATH} className={buttonVariants()}>
          See all skills
        </Link>
      </NoticePage>
    );
  }
  return (
    <>
      <PageHeader>
        <nav aria-label="Breadcrumb" className="min-w-0 flex-1 truncate text-sm">
          <Link to={SKILLS_PATH} className="text-muted-foreground hover:text-foreground">
            Skills
          </Link>
          {skill && <span aria-current="page"> / {skill.name}</span>}
        </nav>
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {skill && <SkillDetails key={skill.id} skill={skill} />}
        {!skill && status === 'loading' && (
          <div role="status" className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-4 sm:p-6">
            <span className="sr-only">Loading the skill</span>
            <Skeleton className="h-10 w-48" />
            <Skeleton className="h-64" />
          </div>
        )}
        {!skill && error !== null && <LoadError error={error} onRetry={refresh} className="mx-auto mt-6 max-w-2xl" />}
      </div>
    </>
  );
}
