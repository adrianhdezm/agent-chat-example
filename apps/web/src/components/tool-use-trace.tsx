import { CircleAlertIcon, CircleCheckIcon, CircleStopIcon, LoaderCircleIcon } from 'lucide-react';

import type { ToolStatus, ToolUseMessage } from '@agent-chat/shared';

import { CodeBlock, CodeBlockContent } from '~/components/ui/code-block';
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceLine,
  TraceTitle
} from '~/components/ui/trace';
import { toolTitle } from '~/lib/tool-title';

const STATUS_ICON: Record<ToolStatus, typeof CircleCheckIcon> = {
  running: LoaderCircleIcon,
  done: CircleCheckIcon,
  failed: CircleAlertIcon,
  stopped: CircleStopIcon
};

const LINE_STATUS = { running: 'running', done: undefined, failed: 'error', stopped: undefined } as const;

/** The command itself for Bash; the whole input for the others. */
function inputText({ toolName, toolInput }: ToolUseMessage): string {
  const { command } = toolInput;
  return toolName === 'Bash' && typeof command === 'string' ? command : JSON.stringify(toolInput, null, 2);
}

function ToolUse({ message }: { readonly message: ToolUseMessage }) {
  const { status, output } = message;
  const Icon = STATUS_ICON[status];
  return (
    <TraceCollapsible>
      <TraceCollapsibleTrigger>
        <TraceLine status={LINE_STATUS[status]}>
          <TraceIcon>
            <Icon className={status === 'running' ? 'animate-spin' : undefined} />
          </TraceIcon>
          <TraceTitle>{toolTitle(message)}</TraceTitle>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent className="space-y-2">
        <CodeBlock size="sm">
          <CodeBlockContent wrap className="max-h-64" aria-label="Input">
            {inputText(message)}
          </CodeBlockContent>
        </CodeBlock>
        {output !== null && (
          <CodeBlock size="sm" variant={status === 'failed' ? 'destructive' : 'default'}>
            <CodeBlockContent wrap className="max-h-64" aria-label="Output">
              {output}
            </CodeBlockContent>
          </CodeBlock>
        )}
      </TraceCollapsibleContent>
    </TraceCollapsible>
  );
}

/** What the agent did between two replies: a line per tool call, which opens to its input and output. */
export function ToolUseTrace({ messages }: { readonly messages: readonly ToolUseMessage[] }) {
  return (
    <Trace>
      {messages.map((message) => (
        <ToolUse key={message.id} message={message} />
      ))}
    </Trace>
  );
}
