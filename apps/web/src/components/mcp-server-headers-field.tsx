import { PlusIcon } from 'lucide-react';

import { MAX_MCP_SERVER_HEADERS, type McpServer } from '@cortex/protocol';

import { McpServerHeaderRow } from '~/components/mcp-server-header-row';
import { Alert, AlertDescription } from '~/components/ui/alert';
import { Button } from '~/components/ui/button';
import { tokensIn } from '~/helpers/access-token.helper';
import { type McpServerFieldValues, isMoved, nextHeader } from '~/helpers/mcp-server-form.helper';
import { useAccessTokenList } from '~/state/access-token-list/access-token-list.context';

interface McpServerHeadersFieldProps {
  /** The server that is changed; none while one is made. */
  readonly server: McpServer | undefined;
  readonly fields: Pick<McpServerFieldValues, 'url' | 'headers'>;
  readonly onEdit: (headers: McpServerFieldValues['headers']) => void;
}

/** The headers a server is sent with each request: add one, change one or take one out. */
export function McpServerHeadersField({ server, fields, onEdit }: McpServerHeadersFieldProps) {
  const { tokens } = useAccessTokenList();
  const { headers } = fields;
  const sent = tokensIn(headers, tokens).map(({ name }) => name);
  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className="text-sm font-medium">Headers</legend>
      <p className="text-sm text-muted-foreground">
        Sent with each request. A header says its text, then its token, as Bearer and a key. Text is shown as it is, so keep keys in tokens.
      </p>
      {headers.length > 0 && (
        <ul aria-label="Headers" className="flex flex-col gap-3">
          {headers.map((header, index) => (
            // A header has nothing of its own but its place: its name is being typed.
            <li key={index}>
              <McpServerHeaderRow
                header={header}
                number={String(index + 1)}
                onEdit={(changes) => {
                  onEdit(headers.map((other, at) => (at === index ? { ...other, ...changes } : other)));
                }}
                onRemove={() => {
                  onEdit(headers.filter((_other, at) => at !== index));
                }}
              />
            </li>
          ))}
        </ul>
      )}
      {headers.length < MAX_MCP_SERVER_HEADERS && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => {
            onEdit([...headers, nextHeader(headers)]);
          }}
        >
          <PlusIcon /> Add header
        </Button>
      )}
      {server && sent.length > 0 && isMoved(server, fields) && (
        <Alert>
          <AlertDescription className="wrap-anywhere">
            Saving sends {sent.join(', ')} to the new address. Take the token out if it is not meant for it.
          </AlertDescription>
        </Alert>
      )}
    </fieldset>
  );
}
