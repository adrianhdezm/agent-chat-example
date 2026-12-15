import type { ToolInput } from '@agent-chat/shared';

const COMMAND_LENGTH = 60;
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

/** One line on what a tool call is about: the file it reads, the command it runs; the start of its input for other tools. */
export function toolSummary(toolName: string, toolInput: ToolInput): string {
  const { pattern, path } = toolInput;
  if (toolName === 'Grep' && typeof pattern === 'string') {
    return `"${pattern}" in ${typeof path === 'string' ? path : '.'}`;
  }
  const field = SUMMARY_FIELD[toolName];
  const value = field === undefined ? undefined : toolInput[field];
  if (typeof value !== 'string') {
    return JSON.stringify(toolInput).slice(0, INPUT_LENGTH);
  }
  return toolName === 'Bash' && value.length > COMMAND_LENGTH ? `${value.slice(0, COMMAND_LENGTH)}...` : value;
}
