import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '~/components/ui/collapsible';
import type { ToolUse } from '~/lib/conversation';
import { toolSummary } from '~/lib/tool-summary';

/** A tool the agent used, in one line that opens to the whole input. */
export function ToolUseBlock({ toolUse }: { readonly toolUse: ToolUse }) {
  const { toolName, toolInput } = toolUse;
  return (
    <Collapsible className="rounded border bg-muted/50">
      <CollapsibleTrigger className="group flex w-full items-center gap-2 p-2 text-left text-xs text-muted-foreground hover:bg-muted">
        <span className="font-semibold uppercase">{toolName}</span>
        <span className="min-w-0 flex-1 truncate">{toolSummary(toolName, toolInput)}</span>
        <span aria-hidden="true" className="transition-transform group-data-panel-open:rotate-90">
          ▶
        </span>
      </CollapsibleTrigger>
      <CollapsibleContent className="border-t p-2">
        <pre className="overflow-x-auto rounded bg-background p-2 text-xs">{JSON.stringify(toolInput, null, 2)}</pre>
      </CollapsibleContent>
    </Collapsible>
  );
}
