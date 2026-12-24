import { KeyRoundIcon, PlusIcon } from 'lucide-react';
import { useReducer } from 'react';

import { AccessTokenDialog } from '~/components/access-token-dialog';
import { AccessTokenRow } from '~/components/access-token-row';
import { LoadError } from '~/components/load-error';
import { PageHeader } from '~/components/page-header';
import { Button } from '~/components/ui/button';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '~/components/ui/empty';
import { Skeleton } from '~/components/ui/skeleton';
import { useAccessTokenList, useAccessTokenListActions } from '~/state/access-token-list/access-token-list.context';

/** The tokens there are, where one is made, changed and deleted. */
export function AccessTokensPage() {
  const { status, tokens, error } = useAccessTokenList();
  const { refresh } = useAccessTokenListActions();
  const [isMaking, setMaking] = useReducer((_isMaking: boolean, next: boolean) => next, false);
  return (
    <>
      <PageHeader>
        <h1 className="flex-1 truncate text-sm font-medium">Tokens</h1>
        <Button
          size="sm"
          onClick={() => {
            setMaking(true);
          }}
        >
          <PlusIcon /> New token
        </Button>
        <AccessTokenDialog isOpen={isMaking} onOpenChange={setMaking} onSaved={() => undefined} />
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4 sm:p-6">
          <p className="text-sm text-muted-foreground">
            Keys and tokens for the headers and addresses of MCP servers. They are saved encrypted, and never shown again.
          </p>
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
        </div>
      </div>
    </>
  );
}
