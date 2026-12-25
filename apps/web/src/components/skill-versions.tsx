import { useId } from 'react';

import type { Skill, SkillVersion } from '@cortex/protocol';

import { LoadError } from '~/components/load-error';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { Skeleton } from '~/components/ui/skeleton';
import { formatSentAt } from '~/helpers/message.helper';
import { useSkillVersions } from '~/hooks/use-skill-versions';
import { t } from '~/i18n/i18n';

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
      <div className="text-sm">
        <h2 id={titleId} className="font-medium">
          {t('skills.versions')}
        </h2>
        <p className="text-muted-foreground">{t('skills.versionsHint')}</p>
      </div>
      {status === 'failed' && <LoadError error={t('skills.versionsLoadError')} onRetry={retry} />}
      {status === 'loading' && versions.length === 0 && (
        <div role="status">
          <span className="sr-only">{t('skills.versionsLoading')}</span>
          <Skeleton className="h-12" />
        </div>
      )}
      {versions.length > 0 && (
        <ol aria-label={t('skills.versions')} className="flex flex-col divide-y rounded-xl border text-sm">
          {versions.map((version) => (
            <li key={version.version} className="flex min-h-12 items-center gap-3 px-4 py-2">
              <span className="font-medium">{t('skills.version', { version: version.version })}</span>
              {version.version === skill.version && <Badge variant="secondary">{t('skills.latest')}</Badge>}
              <time dateTime={version.createdAt} className="mr-auto text-muted-foreground">
                {formatSentAt(version.createdAt, now)}
              </time>
              {version.version !== skill.version && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label={t('skills.restoreVersion', { version: version.version })}
                  onClick={() => {
                    onRestore(version);
                  }}
                >
                  {t('skills.restore')}
                </Button>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
