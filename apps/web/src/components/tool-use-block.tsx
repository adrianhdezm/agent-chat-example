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

import { CodeBlock, CodeBlockContent } from '~/components/ui/code-block';
import {
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceLine,
  TraceTitle
} from '~/components/ui/trace';
import type { ToolUse } from '~/lib/conversation';
import { toolSummary } from '~/lib/tool-summary';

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

/** A tool the agent used, in one line that opens to the whole input. */
export function ToolUseBlock({ toolUse }: { readonly toolUse: ToolUse }) {
  const { toolName, toolInput } = toolUse;
  const Icon = TOOL_ICON[toolName] ?? WrenchIcon;
  return (
    <TraceCollapsible>
      <TraceCollapsibleTrigger>
        <TraceLine>
          <TraceIcon>
            <Icon />
          </TraceIcon>
          <TraceTitle>
            <span className="font-medium">{toolName}</span> {toolSummary(toolName, toolInput)}
          </TraceTitle>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        <CodeBlock size="sm">
          <CodeBlockContent wrap className="max-h-64">
            {JSON.stringify(toolInput, null, 2)}
          </CodeBlockContent>
        </CodeBlock>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  );
}
