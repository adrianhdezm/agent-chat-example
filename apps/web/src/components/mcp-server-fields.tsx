import { useId } from 'react';

import type { McpServer } from '@cortex/protocol';

import { McpServerHeadersField } from '~/components/mcp-server-headers-field';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { withTokenIds, withTokenNames } from '~/helpers/access-token.helper';
import type { McpServerFieldValues } from '~/helpers/mcp-server-form.helper';
import { t } from '~/i18n/i18n';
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
        <Label htmlFor={`${id}-name`}>{t('common.name')}</Label>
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
          {t('common.nameHint')}
        </p>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-url`}>{t('mcp.address')}</Label>
        <Input
          id={`${id}-url`}
          name="url"
          inputMode="url"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="https://example.com/mcp"
          aria-describedby={`${id}-url-hint`}
          value={withTokenNames(fields.url, tokens)}
          onChange={(event) => {
            onEdit({ url: withTokenIds(event.target.value, tokens) });
          }}
          className="font-mono"
        />
        <p id={`${id}-url-hint`} className="text-sm text-muted-foreground">
          {t('mcp.addressHint')}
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
