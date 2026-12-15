import {
  FilePlusIcon,
  FileTextIcon,
  FolderSearchIcon,
  GlobeIcon,
  LinkIcon,
  type LucideIcon,
  PencilIcon,
  SearchIcon,
  TerminalIcon,
  WrenchIcon
} from 'lucide-react';
import type { ReactNode, TransitionEvent } from 'react';

import { CodeBlock, CodeBlockContent } from '~/components/ui/code-block';
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle
} from '~/components/ui/trace';
import { useReveal } from '~/hooks/use-reveal';
import type { ToolUse } from '~/lib/conversation';
import { toolCounts, toolInputText, toolSummary } from '~/lib/tool-summary';

const TOOL_ICON: Partial<Record<string, LucideIcon>> = {
  Bash: TerminalIcon,
  Read: FileTextIcon,
  Write: FilePlusIcon,
  Edit: PencilIcon,
  Glob: FolderSearchIcon,
  Grep: SearchIcon,
  WebSearch: GlobeIcon,
  WebFetch: LinkIcon
};

interface ToolSectionProps {
  readonly icon: LucideIcon;
  readonly name: string;
  readonly summary: string;
  readonly step?: string | undefined;
  readonly isRunning?: boolean;
  readonly children: ReactNode;
}

/** One line that opens to more. The line stays where it was clicked, and what it opens to is scrolled into view. */
function ToolSection({ icon: Icon, name, summary, step, isRunning = false, children }: ToolSectionProps) {
  const reveal = useReveal();

  const handleTransitionEnd = (event: TransitionEvent<HTMLElement>): void => {
    const panel = event.currentTarget;
    // A section within this one ends its own transition here too; a closed panel has no height left to show.
    if (event.target === panel && event.propertyName === 'height' && panel.offsetHeight > 0) {
      reveal(panel.parentElement ?? panel, 'smooth');
    }
  };

  return (
    <TraceCollapsible>
      <TraceCollapsibleTrigger>
        <TraceLine status={isRunning ? 'running' : undefined}>
          <TraceIcon>
            <Icon />
          </TraceIcon>
          <TraceTitle>
            <span className="font-medium">{name}</span> {summary}
          </TraceTitle>
          {step !== undefined && <TraceDescription>{step}</TraceDescription>}
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent onTransitionEnd={handleTransitionEnd}>{children}</TraceCollapsibleContent>
    </TraceCollapsible>
  );
}

function ToolInputBlock({ toolUse }: { readonly toolUse: ToolUse }) {
  return (
    <CodeBlock size="sm">
      <CodeBlockContent wrap className="max-h-64">
        {toolInputText(toolUse.toolInput)}
      </CodeBlockContent>
    </CodeBlock>
  );
}

interface ToolUsesProps {
  readonly toolUses: readonly ToolUse[];
  /** Whether the agent is still at it, so that more may follow. */
  readonly isRunning: boolean;
}

/**
 * Tools the agent used one after the other, in one line: the latest while it works, then how many there were. It opens to the list,
 * and each tool to its input; a single tool opens to its input at once.
 */
export function ToolUses({ toolUses, isRunning }: ToolUsesProps) {
  const latest = toolUses.at(-1);
  if (!latest) {
    return null;
  }
  const isSingle = toolUses.length === 1;
  const showsLatest = isSingle || isRunning;

  return (
    <Trace>
      <ToolSection
        icon={showsLatest ? (TOOL_ICON[latest.toolName] ?? WrenchIcon) : WrenchIcon}
        name={showsLatest ? latest.toolName : `${String(toolUses.length)} tool calls`}
        summary={showsLatest ? toolSummary(latest.toolName, latest.toolInput) : toolCounts(toolUses.map(({ toolName }) => toolName))}
        step={isRunning && !isSingle ? `step ${String(toolUses.length)}` : undefined}
        isRunning={isRunning}
      >
        {isSingle ? (
          <ToolInputBlock toolUse={latest} />
        ) : (
          <Trace>
            {toolUses.map((toolUse, index) => (
              <ToolSection
                key={index}
                icon={TOOL_ICON[toolUse.toolName] ?? WrenchIcon}
                name={toolUse.toolName}
                summary={toolSummary(toolUse.toolName, toolUse.toolInput)}
              >
                <ToolInputBlock toolUse={toolUse} />
              </ToolSection>
            ))}
          </Trace>
        )}
      </ToolSection>
    </Trace>
  );
}
