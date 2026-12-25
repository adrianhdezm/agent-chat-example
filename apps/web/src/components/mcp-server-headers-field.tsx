import { PlusIcon } from 'lucide-react';

import { MAX_MCP_SERVER_HEADERS, type McpServer } from '@cortex/protocol';

import { McpServerHeaderRow } from '~/components/mcp-server-header-row';
import { Alert, AlertDescription } from '~/components/ui/alert';
import { Button } from '~/components/ui/button';
import { tokensIn } from '~/helpers/access-token.helper';
import { type McpServerFieldValues, isMoved, nextHeader } from '~/helpers/mcp-server-form.helper';
import { t } from '~/i18n/i18n';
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
  const sent = tokensIn(fields, tokens).map(({ name }) => name);
  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className="text-sm font-medium">{t('mcp.headers')}</legend>
      <p className="text-sm text-muted-foreground">{t('mcp.headersHint')}</p>
      {headers.length > 0 && (
        <ul aria-label={t('mcp.headers')} className="flex flex-col gap-3">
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
          <PlusIcon /> {t('mcp.addHeader')}
        </Button>
      )}
      {server && sent.length > 0 && isMoved(server, fields) && (
        <Alert>
          <AlertDescription className="wrap-anywhere">{t('mcp.movedWarning', { names: sent.join(', ') })}</AlertDescription>
        </Alert>
      )}
    </fieldset>
  );
}
