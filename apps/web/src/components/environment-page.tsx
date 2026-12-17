import { ArchiveIcon, ArchiveRestoreIcon, BoxIcon } from 'lucide-react';
import { type SubmitEvent, useId, useReducer } from 'react';
import { Link, useParams } from 'react-router';

import type { Environment } from '@cortex/protocol';

import { ConfirmDestructive } from '~/components/confirm-destructive';
import { EnvironmentFields } from '~/components/environment-fields';
import { EnvironmentNetwork, GitHubIsOff } from '~/components/environment-network';
import { EnvironmentRepositories } from '~/components/environment-repositories';
import { EnvironmentScript } from '~/components/environment-script';
import { EnvironmentSetup } from '~/components/environment-setup';
import { EnvironmentVariables } from '~/components/environment-variables';
import { FormActions } from '~/components/form-actions';
import { NoticePage } from '~/components/notice';
import { PageHeader } from '~/components/page-header';
import { EnvironmentNotFoundPicture } from '~/components/pictures';
import { Alert, AlertDescription } from '~/components/ui/alert';
import { Badge } from '~/components/ui/badge';
import { Button, buttonVariants } from '~/components/ui/button';
import { SidebarInset } from '~/components/ui/sidebar';
import { Skeleton } from '~/components/ui/skeleton';
import { UnsavedChangesGuard } from '~/components/unsaved-changes-guard';
import { useEnvironmentList } from '~/contexts/environment-list-context';
import { useEnvironmentForm } from '~/hooks/use-environment-form';
import { ENVIRONMENTS_PATH } from '~/lib/environment-route';
import { cn } from '~/lib/utils';

function EditEnvironmentForm({ environment }: { readonly environment: Environment }) {
  const { fields, isChanged, status, error, edit, discard, submit } = useEnvironmentForm(environment);

  const handleSubmit = (event: SubmitEvent): void => {
    event.preventDefault();
    void submit();
  };

  const editWebsites = (allowedWebsites: readonly string[]): void => {
    edit({ allowedWebsites });
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <EnvironmentFields fields={fields} onEdit={edit} isNameFixed={environment.isBuiltIn} />
      {!environment.isBuiltIn && (
        <EnvironmentRepositories
          repositories={fields.repositories}
          onEdit={(repositories) => {
            edit({ repositories });
          }}
        />
      )}
      {fields.repositories.length > 0 && (
        <>
          <GitHubIsOff repositories={fields.repositories} websites={fields.allowedWebsites} onEdit={editWebsites} />
          <EnvironmentScript
            script={fields.setupScript}
            onEdit={(setupScript) => {
              edit({ setupScript });
            }}
          />
        </>
      )}
      <EnvironmentNetwork websites={fields.allowedWebsites} onEdit={editWebsites} />
      <EnvironmentVariables
        variables={fields.variables}
        onEdit={(variables) => {
          edit({ variables });
        }}
      />
      <p className="text-sm text-muted-foreground">
        New threads are told what is here. Those already in it keep what they were told. Changes to the network access and the values of
        variables count for them too, from their next message.
      </p>
      <FormActions status={status} error={error} isChanged={isChanged} discard={discard} />
      <UnsavedChangesGuard isChanged={isChanged} what="environment" />
    </form>
  );
}

/** Apart from the rest, at the end, as deleting an agent is. Bringing it back takes nothing away, so that does not ask. */
function ArchiveSection({ environment }: { readonly environment: Environment }) {
  const { save } = useEnvironmentList();
  const [error, setError] = useReducer((_error: string | null, next: string | null) => next, null);
  const titleId = useId();
  const { id, name, isArchived } = environment;

  const toggle = async (): Promise<void> => {
    const saved = await save({ isArchived: !isArchived }, id);
    setError(typeof saved === 'string' ? saved : null);
  };

  return (
    <section
      aria-labelledby={titleId}
      className={cn(
        'mt-4 flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6',
        !isArchived && 'border-destructive/40'
      )}
    >
      <div className="text-sm">
        <h2 id={titleId} className="font-medium">
          {isArchived ? 'This environment is archived' : 'Archive this environment'}
        </h2>
        <p className="text-muted-foreground">
          {isArchived
            ? 'New threads cannot be in it. Those that are go on.'
            : 'New threads can no longer be in it. Those that are go on, and all files stay.'}
        </p>
        {error !== null && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
      </div>
      {isArchived ? (
        <Button variant="outline" className="self-start sm:self-auto" onClick={() => void toggle()}>
          <ArchiveRestoreIcon /> Bring back
        </Button>
      ) : (
        <ConfirmDestructive
          trigger={<Button variant="destructive" className="self-start sm:self-auto" />}
          title={`Archive ${name}?`}
          description="You can no longer start a thread in it. Those already in it go on, and all files stay. You can bring it back later."
          action="Archive"
          onConfirm={() => void toggle()}
        >
          <ArchiveIcon /> Archive environment
        </ConfirmDestructive>
      )}
    </section>
  );
}

function EnvironmentDetails({ environment }: { readonly environment: Environment }) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 p-4 sm:p-6">
      <div className="flex items-center gap-3">
        <BoxIcon aria-hidden="true" className="size-8 shrink-0" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg font-medium">{environment.name}</h1>
          <p className="truncate text-sm text-muted-foreground">
            In the folder <code>{environment.folder}</code>
          </p>
        </div>
        {environment.isArchived && <Badge variant="outline">Archived</Badge>}
      </div>
      <EnvironmentSetup environment={environment} />
      <EditEnvironmentForm environment={environment} />
      {!environment.isBuiltIn && <ArchiveSection environment={environment} />}
    </div>
  );
}

/** An environment's own page, where it is changed and archived. */
export function EnvironmentPage() {
  const { environmentId } = useParams();
  const { status, environments, error } = useEnvironmentList();
  const environment = environments.find(({ id }) => id === environmentId);
  if (!environment && status === 'ready') {
    return (
      <NoticePage picture={<EnvironmentNotFoundPicture />} title="Environment not found" description="The link may be old, or mistyped.">
        <Link to={ENVIRONMENTS_PATH} className={buttonVariants()}>
          See all environments
        </Link>
      </NoticePage>
    );
  }
  return (
    <SidebarInset className="min-w-0">
      <PageHeader>
        <nav aria-label="Breadcrumb" className="min-w-0 flex-1 truncate text-sm">
          <Link to={ENVIRONMENTS_PATH} className="text-muted-foreground hover:text-foreground">
            Environments
          </Link>
          {environment && <span aria-current="page"> / {environment.name}</span>}
        </nav>
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {environment && <EnvironmentDetails key={environment.id} environment={environment} />}
        {!environment && status === 'loading' && (
          <div role="status" className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-4 sm:p-6">
            <span className="sr-only">Loading the environment</span>
            <Skeleton className="h-10 w-48" />
            <Skeleton className="h-64" />
          </div>
        )}
        {!environment && status === 'failed' && (
          <Alert variant="destructive" className="mx-auto mt-6 max-w-2xl">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
      </div>
    </SidebarInset>
  );
}
