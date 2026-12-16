import { PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { useReducer } from 'react';

import type { Agent } from '@agent-chat/protocol';

import { AgentForm } from '~/components/agent-form';
import { HarnessIcon } from '~/components/harness-icon';
import { Alert, AlertDescription } from '~/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger
} from '~/components/ui/alert-dialog';
import { Button } from '~/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '~/components/ui/dialog';
import { Skeleton } from '~/components/ui/skeleton';
import { useAgentList } from '~/contexts/agent-list-context';
import { HARNESS_NAME } from '~/lib/harness-name';

type View = { readonly name: 'list' } | { readonly name: 'form'; readonly agent?: Agent };

type ViewAction = { readonly type: 'list_opened' } | { readonly type: 'form_opened'; readonly agent?: Agent };

function viewReducer(_view: View, action: ViewAction): View {
  if (action.type === 'list_opened') {
    return { name: 'list' };
  }
  return action.agent ? { name: 'form', agent: action.agent } : { name: 'form' };
}

function DeleteButton({ agent }: { readonly agent: Agent }) {
  const { remove } = useAgentList();
  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Delete ${agent.name}`} />}>
        <Trash2Icon />
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {agent.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            You can no longer start a thread with it. Threads already using it go on with plain Claude or Codex, which will not remember
            what was said in them.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={() => void remove(agent.id)}>
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** What tells an agent from the others at a glance. */
function describe({ isBuiltIn, harness, model }: Agent): string {
  return isBuiltIn ? 'Built in' : `${HARNESS_NAME[harness]}, ${model ?? 'default model'}`;
}

function AgentRow({ agent, onEdit }: { readonly agent: Agent; readonly onEdit: () => void }) {
  return (
    <li className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-muted/50">
      <HarnessIcon harness={agent.harness} className="size-5" />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{agent.name}</p>
        <p className="truncate text-xs text-muted-foreground">{describe(agent)}</p>
      </div>
      {!agent.isBuiltIn && (
        <>
          <Button variant="ghost" size="icon-sm" aria-label={`Edit ${agent.name}`} onClick={onEdit}>
            <PencilIcon />
          </Button>
          <DeleteButton agent={agent} />
        </>
      )}
    </li>
  );
}

function AgentList({ onOpenForm }: { readonly onOpenForm: (agent?: Agent) => void }) {
  const { status, agents, error } = useAgentList();
  return (
    <>
      {error !== null && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {status === 'loading' && (
        <div role="status" className="flex flex-col gap-2">
          <span className="sr-only">Loading agents</span>
          <Skeleton className="h-11" />
          <Skeleton className="h-11" />
        </div>
      )}
      <ul aria-label="Agents" className="-mx-2 max-h-[50dvh] overflow-y-auto">
        {agents.map((agent) => (
          <AgentRow
            key={agent.id}
            agent={agent}
            onEdit={() => {
              onOpenForm(agent);
            }}
          />
        ))}
      </ul>
      <Button
        variant="outline"
        onClick={() => {
          onOpenForm();
        }}
      >
        <PlusIcon /> New agent
      </Button>
    </>
  );
}

/** Mounted with the dialog, so that it always opens on the list. */
function AgentsManager() {
  const [view, dispatch] = useReducer(viewReducer, { name: 'list' });
  if (view.name === 'list') {
    return (
      <>
        <DialogHeader>
          <DialogTitle>Agents</DialogTitle>
          <DialogDescription>Start a thread with Claude, Codex, or an agent of your own.</DialogDescription>
        </DialogHeader>
        <AgentList
          onOpenForm={(agent) => {
            dispatch(agent ? { type: 'form_opened', agent } : { type: 'form_opened' });
          }}
        />
      </>
    );
  }
  return (
    <>
      <DialogHeader>
        <DialogTitle>{view.agent ? `Edit ${view.agent.name}` : 'New agent'}</DialogTitle>
        <DialogDescription>Leave the instructions empty to use those of the built-in agents.</DialogDescription>
      </DialogHeader>
      <AgentForm
        agent={view.agent}
        onDone={() => {
          dispatch({ type: 'list_opened' });
        }}
      />
    </>
  );
}

/** The screen to see, make, change and delete agents, over whatever is open. */
export function AgentsDialog() {
  const { isManaging, closeManager } = useAgentList();
  return (
    <Dialog
      open={isManaging}
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          closeManager();
        }
      }}
    >
      <DialogContent className="max-h-[calc(100dvh-2rem)] sm:max-w-lg">
        <AgentsManager />
      </DialogContent>
    </Dialog>
  );
}
