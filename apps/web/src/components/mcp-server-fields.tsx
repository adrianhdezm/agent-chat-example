import { useId } from 'react';

import type { McpServer } from '@cortex/protocol';

import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { type McpServerFieldValues, isMoved } from '~/helpers/mcp-server-form.helper';

interface McpServerFieldsProps {
  /** The server that is changed; none while one is made. */
  readonly server?: McpServer;
  readonly fields: McpServerFieldValues;
  readonly onEdit: (changes: Partial<McpServerFieldValues>) => void;
}

/** The token of the server. A saved one is never shown: it can be replaced or deleted. */
function TokenField({ server, fields, onEdit }: McpServerFieldsProps) {
  const id = useId();
  const hasToken = server?.hasToken === true;
  const losesToken = hasToken && isMoved(server, fields);
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={`${id}-token`}>{hasToken ? 'New token' : 'Token'}</Label>
      <Input
        id={`${id}-token`}
        name="token"
        type="password"
        // `off` would let a browser fill in a password it keeps for this page, which would then be sent to the server.
        autoComplete="new-password"
        spellCheck={false}
        aria-describedby={`${id}-token-hint`}
        value={fields.token}
        onChange={(event) => {
          onEdit({ token: event.target.value, isTokenRemoved: false });
        }}
        className="font-mono"
      />
      <p id={`${id}-token-hint`} className="text-sm text-muted-foreground">
        {!hasToken && 'Only if the server asks for one. It is saved encrypted, and never shown again.'}
        {hasToken && !losesToken && 'A token is saved. Paste another to replace it.'}
        {losesToken && 'The saved token is only for the old address, and is deleted with it. Paste one for the new address.'}
      </p>
      {hasToken && !losesToken && (
        <label className="flex items-center gap-2 self-start text-sm">
          <input
            type="checkbox"
            name="isTokenRemoved"
            checked={fields.isTokenRemoved}
            onChange={(event) => {
              onEdit({ isTokenRemoved: event.target.checked, token: '' });
            }}
            className="size-4 accent-primary"
          />
          Delete the saved token
        </label>
      )}
    </div>
  );
}

/** What makes up an MCP server, to be filled in. */
export function McpServerFields({ server, fields, onEdit }: McpServerFieldsProps) {
  const id = useId();
  return (
    <>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-name`}>Name</Label>
        <Input
          id={`${id}-name`}
          name="name"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="issue-tracker"
          aria-describedby={`${id}-name-hint`}
          value={fields.name}
          onChange={(event) => {
            onEdit({ name: event.target.value });
          }}
          className="font-mono"
        />
        <p id={`${id}-name-hint`} className="text-sm text-muted-foreground">
          Lowercase letters, digits and hyphens.
        </p>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-url`}>Address</Label>
        <Input
          id={`${id}-url`}
          name="url"
          inputMode="url"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="https://example.com/mcp"
          aria-describedby={`${id}-url-hint`}
          value={fields.url}
          onChange={(event) => {
            onEdit({ url: event.target.value });
          }}
          className="font-mono"
        />
        <p id={`${id}-url-hint`} className="text-sm text-muted-foreground">
          Starts with https://, or http:// for a server on this computer. It is shown as it is, so put no key in it.
        </p>
      </div>
      <TokenField server={server} fields={fields} onEdit={onEdit} />
    </>
  );
}
