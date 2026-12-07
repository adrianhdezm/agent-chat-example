import type { ToolStatus, ToolUseMessage } from '@agent-chat/shared';

interface Wording {
  /** The verb as it happens, done, and after "Failed to". */
  readonly verb: readonly [running: string, done: string, base: string];
  /** The input that says what the call is about, and how it reads after the verb. */
  readonly field: string;
  readonly describe: (value: string) => string;
}

function fileName(path: string): string {
  return path.split('/').at(-1) ?? path;
}

const WORDING: Partial<Record<string, Wording>> = {
  Bash: { verb: ['Running', 'Ran', 'run'], field: 'command', describe: (command) => command },
  Read: { verb: ['Reading', 'Read', 'read'], field: 'file_path', describe: fileName },
  Write: { verb: ['Writing', 'Wrote', 'write'], field: 'file_path', describe: fileName },
  Edit: { verb: ['Editing', 'Edited', 'edit'], field: 'file_path', describe: fileName },
  Glob: { verb: ['Finding', 'Found', 'find'], field: 'pattern', describe: (pattern) => `files named ${pattern}` },
  Grep: { verb: ['Searching', 'Searched', 'search'], field: 'pattern', describe: (pattern) => `files for “${pattern}”` },
  WebSearch: { verb: ['Searching', 'Searched', 'search'], field: 'query', describe: (query) => `the web for “${query}”` },
  WebFetch: { verb: ['Fetching', 'Fetched', 'fetch'], field: 'url', describe: (url) => url }
};

function phrase(status: ToolStatus, [running, done, base]: Wording['verb']): string {
  switch (status) {
    case 'running':
      return running;
    case 'done':
      return done;
    case 'failed':
      return `Failed to ${base}`;
    case 'stopped':
      return `Stopped ${running.toLowerCase()}`;
  }
}

/** One line on what a tool call does or did: "Running pnpm test", "Failed to read notes.txt". */
export function toolTitle({ toolName, toolInput, status }: Pick<ToolUseMessage, 'toolName' | 'toolInput' | 'status'>): string {
  const wording = WORDING[toolName];
  const value = wording && toolInput[wording.field];
  if (!wording || typeof value !== 'string') {
    return `${phrase(status, ['Using', 'Used', 'use'])} ${toolName}`;
  }
  return `${phrase(status, wording.verb)} ${wording.describe(value)}`;
}
