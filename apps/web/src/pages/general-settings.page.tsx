import { Trans } from 'react-i18next';
import { Link } from 'react-router';

import { needsSetup } from '@cortex/protocol';

import { DefaultHarnessField } from '~/components/default-harness-field';
import { DefaultModelField } from '~/components/default-model-field';
import { LanguageField } from '~/components/language-field';
import { LoadError } from '~/components/load-error';
import { NotificationsField } from '~/components/notifications-field';
import { Skeleton } from '~/components/ui/skeleton';
import { t } from '~/i18n/i18n';
import { HARNESSES_PATH } from '~/paths';
import { useAgentList, useAgentListActions } from '~/state/agent-list/agent-list.context';
import { isNothingSetUp } from '~/state/agent-list/agent-list.selectors';

/** The part of the settings with what holds for the whole app: what threads start with, the language, and whether
 * this browser tells of an agent that finished. Each is saved as it is picked. */
export function GeneralSettingsPage() {
  const { harnesses, error } = useAgentList();
  const { refresh } = useAgentListActions();
  return (
    <>
      <div>
        <h2 className="font-medium">{t('common.general')}</h2>
        <p className="text-sm text-muted-foreground">
          <Trans i18nKey="settings.hint" components={{ code: <code /> }} />
        </p>
      </div>
      {error !== null && <LoadError error={error} onRetry={refresh} />}
      {harnesses === null && error === null && (
        <div role="status" className="flex flex-col gap-2">
          <span className="sr-only">{t('settings.loading')}</span>
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      )}
      {isNothingSetUp(harnesses) && (
        <p className="text-sm text-muted-foreground">
          {t('settings.nothingToPick')}{' '}
          <Link to={HARNESSES_PATH} className="underline underline-offset-4 hover:text-foreground">
            {t('settings.setUpAny')}
          </Link>
        </p>
      )}
      {harnesses !== null && !isNothingSetUp(harnesses) && (
        <div className="divide-y rounded-xl border">
          <DefaultHarnessField harnesses={harnesses} />
          {harnesses.harnesses
            .filter(({ status }) => !needsSetup(status))
            .map((harness) => (
              <DefaultModelField key={harness.id} harness={harness} />
            ))}
        </div>
      )}
      <div className="divide-y rounded-xl border">
        <LanguageField />
        <NotificationsField />
      </div>
    </>
  );
}
