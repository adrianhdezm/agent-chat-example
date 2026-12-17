import { BoxIcon } from 'lucide-react';
import { Link } from 'react-router';

import type { Environment } from '@cortex/protocol';

import { Badge } from '~/components/ui/badge';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '~/components/ui/card';
import { pathOfEnvironment } from '~/lib/environment-route';

function countOf(variables: Environment['variables']): string {
  return variables.length === 1 ? '1 variable' : `${String(variables.length)} variables`;
}

/** An environment at a glance. All of it leads to the environment's own page. */
export function EnvironmentCard({ environment }: { readonly environment: Environment }) {
  const { id, name, folder, description, variables, isBuiltIn, isArchived } = environment;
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
        <CardDescription className="truncate">
          {folder}
          {variables.length > 0 && `, ${countOf(variables)}`}
        </CardDescription>
        {(isBuiltIn || isArchived) && (
          <CardAction>
            <Badge variant={isArchived ? 'outline' : 'secondary'}>{isArchived ? 'Archived' : 'Built in'}</Badge>
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        <p className="line-clamp-3 wrap-anywhere text-muted-foreground">{description || 'No description.'}</p>
      </CardContent>
    </Card>
  );
}
