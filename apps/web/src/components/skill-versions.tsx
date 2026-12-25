import { useId } from 'react';

import type { Skill, SkillVersion } from '@cortex/protocol';

import { FieldHelp } from '~/components/field-help';
import { LoadError } from '~/components/load-error';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { Skeleton } from '~/components/ui/skeleton';
import { formatSentAt } from '~/helpers/message.helper';
import { useSkillVersions } from '~/hooks/use-skill-versions';

interface SkillVersionsProps {
  readonly skill: Skill;
  /** Called with an earlier version that is to be the skill's again. */
  readonly onRestore: (version: SkillVersion) => void;
}

/** What the skill said at each time, the latest first. An earlier one can be put in the form again, to be saved as a new version. */
export function SkillVersions({ skill, onRestore }: SkillVersionsProps) {
  const { status, versions, retry } = useSkillVersions(skill);
  const titleId = useId();
  const now = new Date();
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3">
      <div className="flex items-center gap-1">
        <h2 id={titleId} className="text-sm font-medium">
          Versions
        </h2>
        <FieldHelp about="versions">
          Each save that changes the description, the instructions or the files adds one. Restore puts an earlier one in the form, and
          saving makes it the latest.
        </FieldHelp>
      </div>
      {status === 'failed' && <LoadError error="Could not load the versions" onRetry={retry} />}
      {status === 'loading' && versions.length === 0 && (
        <div role="status">
          <span className="sr-only">Loading the versions</span>
          <Skeleton className="h-12" />
        </div>
      )}
      {versions.length > 0 && (
        <ol aria-label="Versions" className="flex flex-col divide-y rounded-xl border text-sm">
          {versions.map((version) => (
            <li key={version.version} className="flex min-h-12 items-center gap-3 px-4 py-2">
              <span className="font-medium">Version {version.version}</span>
              {version.version === skill.version && <Badge variant="secondary">Latest</Badge>}
              <time dateTime={version.createdAt} className="mr-auto text-muted-foreground">
                {formatSentAt(version.createdAt, now)}
              </time>
              {version.version !== skill.version && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label={`Restore version ${String(version.version)}`}
                  onClick={() => {
                    onRestore(version);
                  }}
                >
                  Restore
                </Button>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
