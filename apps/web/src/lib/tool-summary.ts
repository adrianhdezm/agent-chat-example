import type { ToolInput } from '@agent-chat/protocol';

const INPUT_LENGTH = 50;

/** The input that says what a call of each tool is about. */
const SUMMARY_FIELD: Partial<Record<string, string>> = {
  Bash: 'command',
  Read: 'file_path',
  Write: 'file_path',
  Edit: 'file_path',
  Glob: 'pattern',
  WebSearch: 'query',
  WebFetch: 'url'
};

/** The end of a path, which tells files apart; the agent writes absolute ones that all start the same. */
function shortPath(path: string): string {
  const parts = path.split('/').filter((part) => part !== '');
  return parts.length > 2 ? `…/${parts.slice(-2).join('/')}` : path;
}

/**
 * What a tool call is about: the file it reads, the command it runs; the start of its input for other tools. It is one line, cut
 * to the width of the screen where it is shown.
 */
export function toolSummary(toolName: string, toolInput: ToolInput): string {
  const { pattern, path } = toolInput;
  if (toolName === 'Grep' && typeof pattern === 'string') {
    return `"${pattern}" in ${typeof path === 'string' ? shortPath(path) : '.'}`;
  }
  const field = SUMMARY_FIELD[toolName];
  const value = field === undefined ? undefined : toolInput[field];
  if (typeof value !== 'string') {
    return JSON.stringify(toolInput).slice(0, INPUT_LENGTH);
  }
  if (toolName === 'Bash') {
    return shortCommand(value);
  }
  return field === 'file_path' ? shortPath(value) : value;
}

/** A command without the `cd` the agent likes to start with, which would leave no room for the rest. */
function shortCommand(command: string): string {
  return command.replace(/^cd \S+ && /, '');
}

/** How often each tool was used, in the order they first were: `Read ×3, Bash`. */
export function toolCounts(toolNames: readonly string[]): string {
  return [...new Set(toolNames)]
    .map((name) => {
      const count = toolNames.filter((other) => other === name).length;
      return count === 1 ? name : `${name} ×${String(count)}`;
    })
    .join(', ');
}

/** The whole input to read: a field a line, and text of several lines as it is, where JSON would escape it. */
export function toolInputText(toolInput: ToolInput): string {
  return Object.entries(toolInput)
    .map(([name, value]) => {
      const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
      return `${name}:${text.includes('\n') ? '\n' : ' '}${text}`;
    })
    .join('\n');
}
