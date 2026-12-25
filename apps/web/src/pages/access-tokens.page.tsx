import { KeyRoundIcon, PlusIcon } from 'lucide-react';
import { useReducer } from 'react';

import { AccessTokenDialog } from '~/components/access-token-dialog';
import { AccessTokenRow } from '~/components/access-token-row';
import { LoadError } from '~/components/load-error';
import { Button } from '~/components/ui/button';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '~/components/ui/empty';
import { Skeleton } from '~/components/ui/skeleton';
import { useAccessTokenList, useAccessTokenListActions } from '~/state/access-token-list/access-token-list.context';

/** The part of the settings with the tokens there are, where one is made, changed and deleted. */
export function AccessTokensPage() {
  const { status, tokens, error } = useAccessTokenList();
  const { refresh } = useAccessTokenListActions();
  const [isMaking, setMaking] = useReducer((_isMaking: boolean, next: boolean) => next, false);
  return (
    <>
      <div className="flex items-start gap-4">
        <div className="flex-1">
          <h2 className="font-medium">Tokens</h2>
          <p className="text-sm text-muted-foreground">
            Keys and tokens for the headers and addresses of MCP servers. They are saved encrypted, and never shown again.
          </p>
        </div>
        <Button
          size="sm"
          onClick={() => {
            setMaking(true);
          }}
        >
          <PlusIcon /> New token
        </Button>
        <AccessTokenDialog isOpen={isMaking} onOpenChange={setMaking} onSaved={() => undefined} />
      </div>
      {error !== null && <LoadError error={error} onRetry={refresh} />}
      {status === 'loading' && (
        <div role="status" className="flex flex-col gap-2">
          <span className="sr-only">Loading tokens</span>
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      )}
      {status === 'ready' && tokens.length === 0 && (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <KeyRoundIcon />
            </EmptyMedia>
            <EmptyTitle>No tokens yet</EmptyTitle>
            <EmptyDescription>Make the first one with New token.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
      {tokens.length > 0 && (
        <ul aria-label="Tokens" className="divide-y rounded-xl border">
          {tokens.map((token) => (
            <li key={token.id}>
              <AccessTokenRow token={token} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
