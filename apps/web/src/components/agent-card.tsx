import { Link } from 'react-router';

import type { Agent } from '@cortex/protocol';

import { HarnessIcon } from '~/components/harness-icon';
import { Badge } from '~/components/ui/badge';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '~/components/ui/card';
import { t } from '~/i18n/i18n';
import { pathOfAgent } from '~/paths';
import { useAgentList } from '~/state/agent-list/agent-list.context';
import { describeAgent, lacksSetup } from '~/state/agent-list/agent-list.selectors';
import { useMcpServerList } from '~/state/mcp-server-list/mcp-server-list.context';
import { useSkillList } from '~/state/skill-list/skill-list.context';

/** An agent at a glance. All of it leads to the agent's own page. */
export function AgentCard({ agent }: { readonly agent: Agent }) {
  const { harnesses } = useAgentList();
  const { skills } = useSkillList();
  const { servers } = useMcpServerList();
  const isSetUp = !lacksSetup(agent.harness, harnesses);
  // By name, as they are listed; one that is not there yet, or no longer, is left out.
  const skillNames = skills.filter(({ id }) => agent.skillIds.includes(id)).map(({ name }) => name);
  const serverNames = servers.filter(({ id }) => agent.mcpServerIds.includes(id)).map(({ name }) => name);
  return (
    <Card className="relative h-full transition-colors focus-within:ring-2 focus-within:ring-ring hover:bg-muted/50">
      <CardHeader>
        <CardTitle className="flex min-w-0 items-center gap-2">
          <HarnessIcon harness={agent.harness} className="size-5" />
          {/* Stretched over the card, so that a click anywhere is one on the link. */}
          <Link to={pathOfAgent(agent.id)} className="truncate outline-none after:absolute after:inset-0">
            {agent.name}
          </Link>
        </CardTitle>
        {/* On as many lines as it needs: cut short beside the badge, it would not say the effort. */}
        <CardDescription>{describeAgent(agent, harnesses)}</CardDescription>
        {(agent.isBuiltIn || !isSetUp) && (
          <CardAction>
            <Badge variant={isSetUp ? 'secondary' : 'outline'}>{isSetUp ? t('agents.builtIn') : t('common.notSetUp')}</Badge>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        <p className="line-clamp-3 wrap-anywhere text-muted-foreground">{agent.instructions || t('agents.noInstructions')}</p>
        {skillNames.length > 0 && (
          <p className="truncate text-muted-foreground">
            {t('agents.skillsLabel')} <span className="font-mono">{skillNames.join(', ')}</span>
          </p>
        )}
        {serverNames.length > 0 && (
          <p className="truncate text-muted-foreground">
            {t('agents.mcpServersLabel')} <span className="font-mono">{serverNames.join(', ')}</span>
          </p>
        )}
      </CardContent>
    </Card>
  );
}
