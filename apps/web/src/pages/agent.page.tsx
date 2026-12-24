import { Trash2Icon } from 'lucide-react';
import { type SubmitEvent, useId, useReducer } from 'react';
import { Link, Navigate, useParams } from 'react-router';

import type { Agent } from '@cortex/protocol';

import { AgentFields } from '~/components/agent-fields';
import { AgentMcpServersField } from '~/components/agent-mcp-servers-field';
import { AgentSkillsField } from '~/components/agent-skills-field';
import { ConfirmDestructive } from '~/components/confirm-destructive';
import { FormActions } from '~/components/form-actions';
import { HarnessIcon } from '~/components/harness-icon';
import { LoadError } from '~/components/load-error';
import { NoticePage } from '~/components/notice';
import { PageHeader } from '~/components/page-header';
import { AgentNotFoundPicture } from '~/components/pictures';
import { Button, buttonVariants } from '~/components/ui/button';
import { Skeleton } from '~/components/ui/skeleton';
import { UnsavedChangesGuard } from '~/components/unsaved-changes-guard';
import { useAgentForm } from '~/hooks/use-agent-form';
import { useAgentToolsForm } from '~/hooks/use-agent-tools-form';
import { AGENTS_PATH } from '~/paths';
import { useAgentList, useAgentListActions } from '~/state/agent-list/agent-list.context';
import { describeAgent } from '~/state/agent-list/agent-list.selectors';

function EditAgentForm({ agent }: { readonly agent: Agent }) {
  const { fields, isChanged, status, error, edit, discard, submit } = useAgentForm(agent);

  const handleSubmit = (event: SubmitEvent): void => {
    event.preventDefault();
    void submit();
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <AgentFields fields={fields} onEdit={edit} />
      <p className="text-sm text-muted-foreground">
        Changes apply to new threads. Threads already using this agent stay as they are, but for its skills and its MCP servers.
      </p>
      <FormActions status={status} error={error} isChanged={isChanged} discard={discard} />
      <UnsavedChangesGuard isChanged={isChanged} what="agent" />
    </form>
  );
}

/** All there is to change of a built-in agent: the skills and the MCP servers it has. */
function BuiltInAgentForm({ agent }: { readonly agent: Agent }) {
  const { fields, isChanged, status, error, edit, discard, submit } = useAgentToolsForm(agent);

  const handleSubmit = (event: SubmitEvent): void => {
    event.preventDefault();
    void submit();
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <AgentSkillsField
        skillIds={fields.skillIds}
        onEdit={(skillIds) => {
          edit({ skillIds });
        }}
      />
      <AgentMcpServersField
        mcpServerIds={fields.mcpServerIds}
        onEdit={(mcpServerIds) => {
          edit({ mcpServerIds });
        }}
      />
      <FormActions status={status} error={error} isChanged={isChanged} discard={discard} />
      <UnsavedChangesGuard isChanged={isChanged} what="agent" />
    </form>
  );
}

/** Apart from the rest, at the end: what it does cannot be undone. */
function DeleteSection({ agent }: { readonly agent: Agent }) {
  const { remove } = useAgentListActions();
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="mt-4 flex flex-col gap-3 rounded-xl border border-destructive/40 p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
    >
      <div className="text-sm">
        <h2 id={titleId} className="font-medium">
          Delete this agent
        </h2>
        <p className="text-muted-foreground">Threads already using it go on with plain Claude or Codex.</p>
      </div>
      <ConfirmDestructive
        trigger={<Button variant="destructive" className="self-start sm:self-auto" />}
        title={`Delete ${agent.name}?`}
        description="You can no longer start a thread with it. Threads already using it go on with plain Claude or Codex, which will not remember what was said in them."
        onConfirm={() => void remove(agent.id)}
      >
        <Trash2Icon /> Delete agent
      </ConfirmDestructive>
    </section>
  );
}

function AgentDetails({ agent }: { readonly agent: Agent }) {
  const { harnesses } = useAgentList();
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 p-4 sm:p-6">
      <div className="flex items-center gap-3">
        <HarnessIcon harness={agent.harness} className="size-8" />
        <div className="min-w-0">
          <h1 className="truncate text-lg font-medium">{agent.name}</h1>
          <p className="truncate text-sm text-muted-foreground">{describeAgent(agent, harnesses)}</p>
        </div>
      </div>
      {agent.isBuiltIn ? (
        <>
          <p className="text-sm text-muted-foreground">
            This agent is built in: only its skills and its MCP servers can be changed, and it cannot be deleted. For other instructions or
            another model, make an agent of your own.
          </p>
          <BuiltInAgentForm agent={agent} />
        </>
      ) : (
        <>
          <EditAgentForm agent={agent} />
          <DeleteSection agent={agent} />
        </>
      )}
    </div>
  );
}

/** An agent's own page, where it is changed and deleted. One that is deleted while it is open leads back to the others. */
export function AgentPage() {
  const { agentId } = useParams();
  const { status, agents, error } = useAgentList();
  const { refresh } = useAgentListActions();
  const agent = agents.find(({ id }) => id === agentId);
  // Tells an agent that was here until now from one that never was.
  const [shownId, setShownId] = useReducer((_shownId: string | null, next: string) => next, null);
  if (agent && agent.id !== shownId) {
    setShownId(agent.id);
  }
  if (!agent && status === 'ready') {
    return agentId === shownId ? (
      <Navigate to={AGENTS_PATH} replace />
    ) : (
      <NoticePage picture={<AgentNotFoundPicture />} title="Agent not found" description="It may have been deleted, or the link is wrong.">
        <Link to={AGENTS_PATH} className={buttonVariants()}>
          See all agents
        </Link>
      </NoticePage>
    );
  }
  return (
    <>
      <PageHeader>
        <nav aria-label="Breadcrumb" className="min-w-0 flex-1 truncate text-sm">
          <Link to={AGENTS_PATH} className="text-muted-foreground hover:text-foreground">
            Agents
          </Link>
          {agent && <span aria-current="page"> / {agent.name}</span>}
        </nav>
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {agent && <AgentDetails key={agent.id} agent={agent} />}
        {!agent && status === 'loading' && (
          <div role="status" className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-4 sm:p-6">
            <span className="sr-only">Loading the agent</span>
            <Skeleton className="h-10 w-48" />
            <Skeleton className="h-64" />
          </div>
        )}
        {!agent && error !== null && <LoadError error={error} onRetry={refresh} className="mx-auto mt-6 max-w-2xl" />}
      </div>
    </>
  );
}
