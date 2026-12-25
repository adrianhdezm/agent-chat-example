import { LicenseList } from '~/components/license-list';
import { LicenseRow } from '~/components/license-row';
import { LoadError } from '~/components/load-error';
import { Skeleton } from '~/components/ui/skeleton';
import { useLicenses } from '~/hooks/use-licenses';
import { t } from '~/i18n/i18n';

const REPOSITORY_URL = 'https://github.com/adrianhdezm/cortex';

/** The part of the settings about Cortex itself: its license, and those of the packages it uses. */
export function AboutPage() {
  const { status, licenses, retry } = useLicenses();
  return (
    <>
      <div>
        <h2 className="font-medium">{t('common.about')}</h2>
        <p className="text-sm text-muted-foreground">{t('about.hint')}</p>
      </div>
      {status === 'failed' && <LoadError error={t('about.loadError')} onRetry={retry} />}
      {status === 'loading' && (
        <div role="status" className="flex flex-col gap-2">
          <span className="sr-only">{t('about.loading')}</span>
          <Skeleton className="h-10" />
          <Skeleton className="h-64" />
        </div>
      )}
      {licenses !== null && (
        <>
          <ul aria-label={t('about.ownLicense')} className="overflow-hidden rounded-xl border">
            <LicenseRow name="Cortex" license="MIT" text={licenses.cortex} url={REPOSITORY_URL} />
          </ul>
          <LicenseList packages={licenses.packages} />
        </>
      )}
    </>
  );
}
