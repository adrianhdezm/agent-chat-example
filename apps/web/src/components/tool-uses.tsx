import {
  FilePenIcon,
  FilePlusIcon,
  FileTextIcon,
  FolderSearchIcon,
  GlobeIcon,
  GraduationCapIcon,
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
import { toolCounts, toolInputText, toolLabel, toolSummary } from '~/helpers/tool-call.helper';
import { useReveal } from '~/hooks/use-reveal';
import { t } from '~/i18n/i18n';
import type { ToolUse } from '~/state/open-thread/open-thread.reducer';

/** By a tool's common name, or by Claude's own for `WebFetch` and `Skill`, which have none. */
const TOOL_ICON: Partial<Record<string, LucideIcon>> = {
  bash: TerminalIcon,
  read: FileTextIcon,
  write: FilePlusIcon,
  edit: PencilIcon,
  glob: FolderSearchIcon,
  grep: SearchIcon,
  webSearch: GlobeIcon,
  fileChange: FilePenIcon,
  WebFetch: LinkIcon,
  Skill: GraduationCapIcon
};

interface ToolSectionProps {
  readonly icon: LucideIcon;
  readonly name: string;
  readonly summary: string;
  readonly step?: string | undefined;
  readonly status?: 'running' | 'error' | undefined;
  readonly children: ReactNode;
}

/** One line that opens to more. The line stays where it was clicked, and what it opens to is scrolled into view. */
function ToolSection({ icon: Icon, name, summary, step, status, children }: ToolSectionProps) {
  const { hold, reveal } = useReveal();

  const handleTransitionEnd = (event: TransitionEvent<HTMLElement>): void => {
    const panel = event.currentTarget;
    // A section within this one ends its own transition here too; a closed panel has no height left to show.
    if (event.target === panel && event.propertyName === 'height' && panel.offsetHeight > 0) {
      reveal(panel.parentElement ?? panel);
    }
  };

  return (
    <TraceCollapsible>
      <TraceCollapsibleTrigger
        onClick={(event) => {
          hold(event.currentTarget);
        }}
      >
        <TraceLine status={status}>
          <TraceIcon>
            <Icon />
          </TraceIcon>
          <TraceTitle>
            <span className="font-medium">{name}</span> {summary}
            {status === 'error' && <span className="sr-only"> {t('tools.failed')}</span>}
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

/** A tool call that failed is marked; one is running only while the agent still is, as a turn can end before a tool does. */
function toolStatus({ status }: ToolUse, isRunning: boolean): ToolSectionProps['status'] {
  if (status === 'failed') {
    return 'error';
  }
  return isRunning && status === 'running' ? 'running' : undefined;
}

/** The line of several tool calls runs while the agent works; a single one's is the tool's own. */
function lineStatus(toolUses: readonly ToolUse[], isRunning: boolean): ToolSectionProps['status'] {
  const [only, ...others] = toolUses;
  if (only && others.length === 0) {
    return toolStatus(only, isRunning);
  }
  return isRunning ? 'running' : undefined;
}

/** What the line of several tool calls says beside them: the step the agent is on, or how many failed once it is done. */
function groupStep(toolUses: readonly ToolUse[], isRunning: boolean): string | undefined {
  if (isRunning) {
    return t('tools.step', { number: toolUses.length });
  }
  const failed = toolUses.filter(({ status }) => status === 'failed').length;
  return failed > 0 ? t('tools.failedCount', { count: failed }) : undefined;
}

/**
 * Tools the agent used one after the other, in one line: the latest while it works, then how many there were and how many failed.
 * It opens to the list, where each tool shows whether it is running or failed and opens to its input; a single tool opens to its
 * input at once.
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
        name={showsLatest ? toolLabel(latest.toolName) : t('tools.calls', { count: toolUses.length })}
        summary={showsLatest ? toolSummary(latest.toolName, latest.toolInput) : toolCounts(toolUses.map(({ toolName }) => toolName))}
        step={isSingle ? undefined : groupStep(toolUses, isRunning)}
        status={lineStatus(toolUses, isRunning)}
      >
        {isSingle ? (
          <ToolInputBlock toolUse={latest} />
        ) : (
          <Trace>
            {toolUses.map((toolUse, index) => (
              <ToolSection
                key={index}
                icon={TOOL_ICON[toolUse.toolName] ?? WrenchIcon}
                name={toolLabel(toolUse.toolName)}
                summary={toolSummary(toolUse.toolName, toolUse.toolInput)}
                status={toolStatus(toolUse, isRunning)}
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
