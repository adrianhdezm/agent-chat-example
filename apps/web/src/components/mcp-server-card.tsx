import { PlugIcon } from 'lucide-react';
import { Link } from 'react-router';

import type { McpServer } from '@cortex/protocol';

import { Badge } from '~/components/ui/badge';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '~/components/ui/card';
import { withTokenNames } from '~/helpers/access-token.helper';
import { describeHeaders } from '~/helpers/mcp-server.helper';
import { pathOfMcpServer } from '~/paths';
import { useAccessTokenList } from '~/state/access-token-list/access-token-list.context';

/** An MCP server at a glance. All of it leads to the server's own page. */
export function McpServerCard({ server }: { readonly server: McpServer }) {
  const { tokens } = useAccessTokenList();
  const headers = describeHeaders(server, tokens);
  return (
    <Card className="relative h-full transition-colors focus-within:ring-2 focus-within:ring-ring hover:bg-muted/50">
      <CardHeader>
        <CardTitle className="flex min-w-0 items-center gap-2">
          <PlugIcon aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
          {/* Stretched over the card, so that a click anywhere is one on the link. */}
          <Link to={pathOfMcpServer(server.id)} className="truncate font-mono outline-none after:absolute after:inset-0">
            {server.name}
          </Link>
        </CardTitle>
        {headers !== null && (
          <CardAction>
            <Badge variant="outline">{headers}</Badge>
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        <p className="line-clamp-2 wrap-anywhere text-muted-foreground">{withTokenNames(server.url, tokens)}</p>
      </CardContent>
    </Card>
  );
}
