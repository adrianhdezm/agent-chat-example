import { GraduationCapIcon } from 'lucide-react';

import { LoadError } from '~/components/load-error';
import { NewSkillDialog } from '~/components/new-skill-dialog';
import { PageHeader } from '~/components/page-header';
import { SkillCard } from '~/components/skill-card';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '~/components/ui/empty';
import { Skeleton } from '~/components/ui/skeleton';
import { useSkillList, useSkillListActions } from '~/state/skill-list/skill-list.context';

/** The skills there are, as cards, and where a new one is made. */
export function SkillsPage() {
  const { status, skills, error } = useSkillList();
  const { refresh } = useSkillListActions();
  return (
    <>
      <PageHeader>
        <h1 className="flex-1 truncate text-sm font-medium">Skills</h1>
        <NewSkillDialog />
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-4 sm:p-6">
          <p className="text-sm text-muted-foreground">
            Instructions an agent reads when a task calls for them, with the files they point to. Each keeps every version of itself.
          </p>
          {error !== null && <LoadError error={error} onRetry={refresh} />}
          {status === 'loading' && (
            <div role="status" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <span className="sr-only">Loading skills</span>
              <Skeleton className="h-32" />
              <Skeleton className="h-32" />
            </div>
          )}
          {status === 'ready' && skills.length === 0 && (
            <Empty className="border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <GraduationCapIcon />
                </EmptyMedia>
                <EmptyTitle>No skills yet</EmptyTitle>
                <EmptyDescription>Make the first one with New skill.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
          <ul aria-label="Skills" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {skills.map((skill) => (
              <li key={skill.id} className="min-w-0">
                <SkillCard skill={skill} />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </>
  );
}
