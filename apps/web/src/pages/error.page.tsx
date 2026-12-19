import { Link, useRouteError } from 'react-router';

import { Notice, NoticePage } from '~/components/notice';
import { ErrorPicture } from '~/components/pictures';
import { Button, buttonVariants } from '~/components/ui/button';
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
      title="Something went wrong"
      description={
        <>
          This page could not be shown. Your threads are safe on the server, and loading the page again often helps.
          <code className="mt-3 block rounded-md bg-muted px-2 py-1 text-xs">{error instanceof Error ? error.message : String(error)}</code>
        </>
      }
    >
      <Button
        onClick={() => {
          window.location.reload();
        }}
      >
        Load again
      </Button>
      <Link to="/" className={cn(buttonVariants({ variant: 'outline' }))}>
        Go to the start
      </Link>
    </Frame>
  );
  return hasSidebar ? notice : <main className="flex min-h-dvh">{notice}</main>;
}
