import { Link, useRouteError } from 'react-router';

import { Notice, NoticePage } from '~/components/notice';
import { ErrorPicture } from '~/components/pictures';
import { Button, buttonVariants } from '~/components/ui/button';
import { t } from '~/i18n/i18n';
import { cn } from '~/lib/utils';

interface ErrorPageProps {
  /** Whether the sidebar is still there, as only the page beside it failed. */
  readonly hasSidebar: boolean;
}

/** Shown when the app fails to draw a page. The router has written the error to the console. */
export function ErrorPage({ hasSidebar }: ErrorPageProps) {
  const error = useRouteError();
  const Frame = hasSidebar ? NoticePage : Notice;
  const notice = (
    <Frame
      picture={<ErrorPicture />}
      title={t('errors.title')}
      description={
        <>
          {t('errors.hint')}
          <code className="mt-3 block rounded-md bg-muted px-2 py-1 text-xs">{error instanceof Error ? error.message : String(error)}</code>
        </>
      }
    >
      <Button
        onClick={() => {
          window.location.reload();
        }}
      >
        {t('errors.reload')}
      </Button>
      <Link to="/" className={cn(buttonVariants({ variant: 'outline' }))}>
        {t('common.goToStart')}
      </Link>
    </Frame>
  );
  return hasSidebar ? notice : <main className="flex min-h-dvh">{notice}</main>;
}
