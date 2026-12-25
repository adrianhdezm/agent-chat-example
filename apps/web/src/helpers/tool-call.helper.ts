import { type CommonToolName, type ToolInput, commonToolNameSchema, fileChangeInputSchema } from '@cortex/protocol';

import { t } from '~/i18n/i18n';

const INPUT_LENGTH = 50;

/** Cortex's own tools for the repositories of a thread, as both harnesses name them. */
const COMMIT_TOOL = 'cortex_git: commit';
const PULL_REQUESTS_TOOL = 'cortex_git: pull_requests';
const PULL_REQUEST_TOOL = 'cortex_git: propose_pull_request';

/** What the screen calls a tool that has a common name, and no word for it in each language; any other goes by the harness's own. */
const TOOL_LABEL: Record<Exclude<CommonToolName, 'fileChange'>, string> = {
  bash: 'Bash',
  read: 'Read',
  write: 'Write',
  edit: 'Edit',
  glob: 'Glob',
  grep: 'Grep',
  webSearch: 'WebSearch'
};

/**
 * The input that says what a call of each tool is about. Its input is in the shape of the harness that made the call: Claude's file
 * tools name a `file_path`, and every harness's shell a `command`. `Skill` is Claude's own, with which it takes up a skill.
 */
const SUMMARY_FIELD: Partial<Record<string, string>> = {
  bash: 'command',
  read: 'file_path',
  write: 'file_path',
  edit: 'file_path',
  glob: 'pattern',
  webSearch: 'query',
  WebFetch: 'url',
  Skill: 'skill',
  [COMMIT_TOOL]: 'message',
  [PULL_REQUEST_TOOL]: 'title'
};

/** What the screen calls the tool: `toolName` is its common name, or the harness's own when it has none. */
export function toolLabel(toolName: string): string {
  if (toolName === COMMIT_TOOL) {
    return t('tools.commit');
  }
  if (toolName === PULL_REQUESTS_TOOL) {
    return t('tools.pullRequests');
  }
  if (toolName === PULL_REQUEST_TOOL) {
    return t('tools.pullRequest');
  }
  const common = commonToolNameSchema.safeParse(toolName);
  if (!common.success) {
    return toolName;
  }
  return common.data === 'fileChange' ? t('tools.files') : TOOL_LABEL[common.data];
}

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
  const changes = toolName === 'fileChange' ? fileChangeInputSchema.safeParse(toolInput).data?.changes : undefined;
  if (changes) {
    return changes.map(({ kind, path: changed }) => t(`tools.${kind}`, { path: shortPath(changed) })).join(', ');
  }
  if (toolName === 'grep' && typeof pattern === 'string') {
    return t('tools.patternIn', { pattern, path: typeof path === 'string' ? shortPath(path) : '.' });
  }
  const field = SUMMARY_FIELD[toolName];
  const value = field === undefined ? undefined : toolInput[field];
  if (typeof value !== 'string') {
    return Object.keys(toolInput).length === 0 ? '' : JSON.stringify(toolInput).slice(0, INPUT_LENGTH);
  }
  if (toolName === 'bash') {
    return shortCommand(value);
  }
  if (toolName === 'Skill') {
    // Claude names a skill for where it comes from too, as `cortex:release-notes`, which is the same for all of them.
    return value.replace(/^[^:]+:/, '');
  }
  if (field === 'message') {
    return value.split('\n', 1)[0] ?? '';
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
      return count === 1 ? toolLabel(name) : `${toolLabel(name)} ×${String(count)}`;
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
