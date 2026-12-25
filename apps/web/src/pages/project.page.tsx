import { Trash2Icon } from 'lucide-react';
import { type SubmitEvent, useId, useRef } from 'react';
import { useOutletContext } from 'react-router';

import { MAX_PROJECT_NAME_LENGTH, type Project } from '@cortex/protocol';

import { ConfirmDestructive } from '~/components/confirm-destructive';
import { ConnectRepositoryDialog } from '~/components/connect-repository-dialog';
import { FormActions } from '~/components/form-actions';
import { RepositoryList } from '~/components/repository-list';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { UnsavedChangesGuard } from '~/components/unsaved-changes-guard';
import { describeLoss } from '~/helpers/project.helper';
import { ABOUT_REPOSITORIES } from '~/helpers/repository.helper';
import { useForm } from '~/hooks/use-form';
import { showError } from '~/lib/error-toast';
import { useProjectListActions } from '~/state/project-list/project-list.context';
import { useThreadList } from '~/state/thread-list/thread-list.context';
import { threadsIn } from '~/state/thread-list/thread-list.selectors';

function NameForm({ project }: { readonly project: Project }) {
  const { rename } = useProjectListActions();
  const nameId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const { fields, isChanged, status, error, edit, discard, submit } = useForm({ name: project.name }, async ({ name }) => {
    if (name.trim() === '') {
      return 'Give the project a name';
    }
    const result = await rename(project.id, name.trim());
    if (result.ok) {
      return undefined;
    }
    if (formRef.current === null) {
      // The page was left meanwhile, and nothing else would say it.
      showError(result.message);
    }
    return result.message;
  });

  const handleSubmit = (event: SubmitEvent): void => {
    event.preventDefault();
    void submit();
  };

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor={nameId}>Name</Label>
        <Input
          id={nameId}
          name="name"
          autoComplete="off"
          maxLength={MAX_PROJECT_NAME_LENGTH}
          value={fields.name}
          onChange={(event) => {
            edit({ name: event.target.value });
          }}
        />
      </div>
      <FormActions status={status} error={error} isChanged={isChanged} discard={discard} />
      <UnsavedChangesGuard isChanged={isChanged} what="project" />
    </form>
  );
}

function RepositoriesSection({ project }: { readonly project: Project }) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3">
      <div className="text-sm">
        <h2 id={titleId} className="font-medium">
          Repositories
        </h2>
        <p className="text-muted-foreground">{ABOUT_REPOSITORIES}</p>
      </div>
      <RepositoryList project={project} />
      <div className="flex">
        <ConnectRepositoryDialog projectId={project.id} />
      </div>
    </section>
  );
}

/** Apart from the rest, at the end: what it does cannot be undone. */
function DeleteSection({ project }: { readonly project: Project }) {
  const { remove } = useProjectListActions();
  const { status, threads } = useThreadList();
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-3 rounded-xl border border-destructive/40 p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
    >
      <div className="text-sm">
        <h2 id={titleId} className="font-medium">
          Delete this project
        </h2>
        <p className="text-muted-foreground">Its threads and their files go with it. The folders of its repositories stay.</p>
      </div>
      <ConfirmDestructive
        trigger={<Button variant="destructive" className="self-start sm:self-auto" />}
        title="Delete this project?"
        description={describeLoss(project, status === 'ready' ? threadsIn(threads, project.id).length : null)}
        onConfirm={() => void remove(project.id)}
      >
        <Trash2Icon /> Delete project
      </ConfirmDestructive>
    </section>
  );
}

/** The part of a project with what it is: its name and its repositories, and where it is deleted. */
export function ProjectPage() {
  const project = useOutletContext<Project>();
  return (
    <>
      <NameForm project={project} />
      <RepositoriesSection project={project} />
      <DeleteSection project={project} />
    </>
  );
}
