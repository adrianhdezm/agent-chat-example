import { useId } from 'react';

import type { McpServer } from '@cortex/protocol';

import { McpServerHeadersField } from '~/components/mcp-server-headers-field';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import type { McpServerFieldValues } from '~/helpers/mcp-server-form.helper';

interface McpServerFieldsProps {
  /** The server that is changed; none while one is made. */
  readonly server?: McpServer;
  readonly fields: McpServerFieldValues;
  readonly onEdit: (changes: Partial<McpServerFieldValues>) => void;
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
