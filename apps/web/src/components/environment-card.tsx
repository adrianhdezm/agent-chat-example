import { BoxIcon } from 'lucide-react';
import { Link } from 'react-router';

import type { Environment } from '@cortex/protocol';

import { Badge } from '~/components/ui/badge';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '~/components/ui/card';
import { pathOfEnvironment } from '~/lib/environment-route';

function countOf(count: number, one: string, many: string): string[] {
  return count === 0 ? [] : [`${String(count)} ${count === 1 ? one : many}`];
}

/** The one thing to know of an environment besides its name. */
function badgeOf({ isArchived, isBuiltIn, setupStatus }: Environment): string | undefined {
  if (isArchived) {
    return 'Archived';
  }
  if (setupStatus !== 'ready') {
    return setupStatus === 'failed' ? 'Setup failed' : 'Setting up';
  }
  return isBuiltIn ? 'Built in' : undefined;
}

/** An environment at a glance. All of it leads to the environment's own page. */
export function EnvironmentCard({ environment }: { readonly environment: Environment }) {
  const { id, name, folder, description, repositories, variables } = environment;
  const facts = [
    folder,
    ...countOf(repositories.length, 'repository', 'repositories'),
    ...countOf(variables.length, 'variable', 'variables')
  ];
  const badge = badgeOf(environment);
  return (
    <Card className="relative h-full transition-colors focus-within:ring-2 focus-within:ring-ring hover:bg-muted/50">
      <CardHeader>
        <CardTitle className="flex min-w-0 items-center gap-2">
          <BoxIcon aria-hidden="true" className="size-5 shrink-0" />
          {/* Stretched over the card, so that a click anywhere is one on the link. */}
          <Link to={pathOfEnvironment(id)} className="truncate outline-none after:absolute after:inset-0">
            {name}
          </Link>
        </CardTitle>
        <CardDescription className="truncate">{facts.join(', ')}</CardDescription>
        {badge !== undefined && (
          <CardAction>
            <Badge variant={badge === 'Built in' ? 'secondary' : 'outline'}>{badge}</Badge>
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        <p className="line-clamp-3 wrap-anywhere text-muted-foreground">{description || 'No description.'}</p>
      </CardContent>
    </Card>
  );
}
