import { Trans } from 'react-i18next';
import { Link, useLocation } from 'react-router';

import { NoticePage } from '~/components/notice';
import { PageNotFoundPicture } from '~/components/pictures';
import { buttonVariants } from '~/components/ui/button';
import { t } from '~/i18n/i18n';
import { cn } from '~/lib/utils';
import { AGENTS_PATH } from '~/paths';

/** Where a URL leads that names no page of the app. */
export function NotFoundPage() {
  const { pathname } = useLocation();
  return (
    <NoticePage
      picture={<PageNotFoundPicture />}
      title={t('errors.pageNotFound')}
      description={
        <Trans
          i18nKey="errors.pageNotFoundHint"
          components={{ path: <code className="rounded bg-muted px-1 py-0.5 text-foreground">{pathname}</code> }}
        />
      }
    >
      <Link to="/" className={buttonVariants()}>
        {t('common.goToStart')}
      </Link>
      <Link to={AGENTS_PATH} className={cn(buttonVariants({ variant: 'outline' }))}>
        {t('common.seeAllAgents')}
      </Link>
    </NoticePage>
  );
}
