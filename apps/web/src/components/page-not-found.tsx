import { CompassIcon } from 'lucide-react';
import { Link, useLocation } from 'react-router';

import { NotFound } from '~/components/not-found';
import { buttonVariants } from '~/components/ui/button';
import { AGENTS_PATH } from '~/lib/agent-route';
import { cn } from '~/lib/utils';

/** Where a URL leads that names no page of the app. */
export function PageNotFound() {
  const { pathname } = useLocation();
  return (
    <NotFound
      icon={CompassIcon}
      title="Page not found"
      description={
        <>
          There is nothing at <code className="rounded bg-muted px-1 py-0.5 text-foreground">{pathname}</code>. The link may be old, or
          mistyped.
        </>
      }
    >
      <Link to="/" className={buttonVariants()}>
        Go to the start
      </Link>
      <Link to={AGENTS_PATH} className={cn(buttonVariants({ variant: 'outline' }))}>
        See all agents
      </Link>
    </NotFound>
  );
}
