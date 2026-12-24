import { KeyRoundIcon, PencilIcon, Trash2Icon } from 'lucide-react';
import { useReducer } from 'react';

import type { AccessToken } from '@cortex/protocol';

import { AccessTokenDialog } from '~/components/access-token-dialog';
import { ConfirmDestructive } from '~/components/confirm-destructive';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { describeUse, serversWithToken } from '~/helpers/access-token.helper';
import { useAccessTokenListActions } from '~/state/access-token-list/access-token-list.context';
import { useMcpServerList } from '~/state/mcp-server-list/mcp-server-list.context';

/** A token, with what includes it: change it or delete it. */
export function AccessTokenRow({ token }: { readonly token: AccessToken }) {
  const { servers } = useMcpServerList();
  const { remove } = useAccessTokenListActions();
  const [isEditing, setEditing] = useReducer((_isEditing: boolean, next: boolean) => next, false);
  const users = serversWithToken(token.id, servers);
  return (
    <div className="flex items-center gap-3 p-3">
      <KeyRoundIcon aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <h2 className="truncate font-mono text-sm font-medium">{token.name}</h2>
          {!token.isReadable && <Badge variant="destructive">Enter it again</Badge>}
        </div>
        <p className="text-sm wrap-anywhere text-muted-foreground">{describeUse(users)}</p>
      </div>
      <Button
        variant="outline"
        size="icon"
        aria-label={`Change ${token.name}`}
        onClick={() => {
          setEditing(true);
        }}
      >
        <PencilIcon />
      </Button>
      <AccessTokenDialog token={token} isOpen={isEditing} onOpenChange={setEditing} onSaved={() => undefined} />
      <ConfirmDestructive
        trigger={<Button variant="destructive" size="icon" aria-label={`Delete ${token.name}`} />}
        title={`Delete ${token.name}?`}
        description={
          users.length === 0
            ? 'It is deleted for good. No server uses it.'
            : `It is deleted for good, and so is each header that includes it. ${describeUse(users)}.`
        }
        onConfirm={() => void remove(token.id)}
      >
        <Trash2Icon />
      </ConfirmDestructive>
    </div>
  );
}
