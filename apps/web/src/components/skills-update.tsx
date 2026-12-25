import { GraduationCapIcon } from 'lucide-react';

import { Button } from '~/components/ui/button';
import { useSkillChanges } from '~/hooks/use-skill-changes';
import { t } from '~/i18n/i18n';
import { useOpenThreadActions } from '~/state/open-thread/open-thread.context';

/** At the end of a thread whose agent has other skills by now than the thread took of it: which, and a button that has it take those. */
export function SkillsUpdate() {
  const changes = useSkillChanges();
  const { updateSkills } = useOpenThreadActions();
  if (changes === null) {
    return null;
  }
  return (
    <div className="mt-6 flex items-center gap-3 text-sm text-muted-foreground">
      <GraduationCapIcon aria-hidden="true" className="size-4 shrink-0" />
      <p className="min-w-0 wrap-anywhere">{t('skills.changedSince', { changes })}</p>
      <Button type="button" variant="outline" size="sm" onClick={updateSkills} className="ml-auto">
        {t('skills.update')}
      </Button>
    </div>
  );
}
