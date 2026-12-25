import { PickList } from '~/components/pick-list';
import { withTokenNames } from '~/helpers/access-token.helper';
import { t } from '~/i18n/i18n';
import { useAccessTokenList } from '~/state/access-token-list/access-token-list.context';
import { useMcpServerList } from '~/state/mcp-server-list/mcp-server-list.context';

interface AgentMcpServersFieldProps {
  /** The ids of the MCP servers the agent has. */
  readonly mcpServerIds: readonly string[];
  readonly onEdit: (mcpServerIds: readonly string[]) => void;
}

/** Which of the MCP servers there are an agent has: each can be given to it or taken from it. */
export function AgentMcpServersField({ mcpServerIds, onEdit }: AgentMcpServersFieldProps) {
  const { status, servers } = useMcpServerList();
  const { tokens } = useAccessTokenList();
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="text-sm font-medium">{t('common.mcpServers')}</legend>
      <p className="text-sm text-muted-foreground">{t('agents.serversHint')}</p>
      {status === 'loading' && <p className="text-sm text-muted-foreground">{t('agents.serversLoading')}</p>}
      {status === 'failed' && <p className="text-sm text-muted-foreground">{t('agents.serversFailed')}</p>}
      {status === 'ready' && servers.length === 0 && <p className="text-sm text-muted-foreground">{t('agents.serversEmpty')}</p>}
      {servers.length > 0 && (
        <PickList
          name="mcpServers"
          items={servers.map(({ id, name, url }) => ({ id, name, description: withTokenNames(url, tokens) }))}
          pickedIds={mcpServerIds}
          onPick={onEdit}
        />
      )}
    </fieldset>
  );
}
