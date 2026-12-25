import { GraduationCapIcon } from 'lucide-react';

import { LoadError } from '~/components/load-error';
import { NewSkillDialog } from '~/components/new-skill-dialog';
import { PageHeader } from '~/components/page-header';
import { SkillCard } from '~/components/skill-card';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '~/components/ui/empty';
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
        {skills.length > 0 && <NewSkillDialog />}
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-4 sm:p-6">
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
                <EmptyDescription>Teach your agents a task once, and they follow it whenever it comes up.</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <NewSkillDialog />
              </EmptyContent>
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
