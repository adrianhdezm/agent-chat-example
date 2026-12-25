import { useId } from 'react';

import type { McpServer } from '@cortex/protocol';

import { FieldHelp } from '~/components/field-help';
import { McpServerHeadersField } from '~/components/mcp-server-headers-field';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { withTokenIds, withTokenNames } from '~/helpers/access-token.helper';
import type { McpServerFieldValues } from '~/helpers/mcp-server-form.helper';
import { useAccessTokenList } from '~/state/access-token-list/access-token-list.context';

interface McpServerFieldsProps {
  /** The server that is changed; none while one is made. */
  readonly server?: McpServer;
  readonly fields: McpServerFieldValues;
  readonly onEdit: (changes: Partial<McpServerFieldValues>) => void;
}

/** What makes up an MCP server, to be filled in. */
export function McpServerFields({ server, fields, onEdit }: McpServerFieldsProps) {
  const id = useId();
  // The address has the ids of its tokens, and the field their names: a name is taken for its token once its braces are closed.
  const { tokens } = useAccessTokenList();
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
        <div className="flex items-center gap-1">
          <Label htmlFor={`${id}-url`}>Address</Label>
          <FieldHelp about="the address">
            Starts with https://, or http:// for a server on this computer. For a key in it, write the name of a token in braces, as{' '}
            {'{github-work}'}. The rest is shown as it is.
          </FieldHelp>
        </div>
        <Input
          id={`${id}-url`}
          name="url"
          inputMode="url"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="https://example.com/mcp"
          value={withTokenNames(fields.url, tokens)}
          onChange={(event) => {
            onEdit({ url: withTokenIds(event.target.value, tokens) });
          }}
          className="font-mono"
        />
      </div>
      <McpServerHeadersField
        server={server}
        fields={fields}
        onEdit={(headers) => {
          onEdit({ headers });
        }}
      />
    </>
  );
}
