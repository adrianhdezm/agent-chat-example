import { vi } from 'vitest';

import type {
  AccessToken,
  Agent,
  ChangedFile,
  HarnessId,
  HarnessStatus,
  Harnesses,
  McpServer,
  Project,
  Repository,
  RepositoryDiff,
  Skill,
  Thread
} from '@cortex/protocol';

/** A request the test answers when it wants to, so that it decides what is late. */
export interface PendingRequest {
  readonly request: string;
  /** What was sent with it, as it was written. */
  readonly body: unknown;
  readonly answer: (body?: unknown, status?: number) => void;
}

/** An agent someone made, unless it is named as its harness is. */
export function agentOf(digit: number, name: string, harness: HarnessId = 'claude'): Agent {
  return {
    id: `00000000-0000-4000-8000-0000000000a${String(digit)}`,
    name,
    harness,
    model: null,
    effort: null,
    instructions: '',
    skillIds: [],
    mcpServerIds: [],
    isBuiltIn: name.toLowerCase() === harness,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z'
  };
}

export const claude = agentOf(1, 'Claude');
export const codex = agentOf(2, 'Codex', 'codex');

export const bothHarnesses: Harnesses = {
  harnesses: [
    { id: 'claude', status: 'ready', defaultModel: 'claude-opus-5-5', home: '/cortex/data/claude' },
    { id: 'codex', status: 'ready', defaultModel: 'gpt-6.1-sol', home: '/cortex/data/codex' }
  ],
  defaultHarness: 'claude'
};

/** The harnesses with their logins as given. */
export function harnessesWith(claudeStatus: HarnessStatus, codexStatus: HarnessStatus): Harnesses {
  const statuses = { claude: claudeStatus, codex: codexStatus };
  return { ...bothHarnesses, harnesses: bothHarnesses.harnesses.map((harness) => ({ ...harness, status: statuses[harness.id] })) };
}

/** A skill at its first version, with no files. */
export function skillOf(digit: number, name: string): Skill {
  return {
    id: `00000000-0000-4000-8000-0000000000b${String(digit)}`,
    name,
    description: `What ${name} does.`,
    instructions: `How to do ${name}.`,
    files: [],
    invocableBy: 'anyone' as const,
    version: 1,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z'
  };
}

/** A token that can be read. */
export function accessTokenOf(digit: number, name: string): AccessToken {
  return {
    id: `00000000-0000-4000-8000-0000000000d${String(digit)}`,
    name,
    isReadable: true,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z'
  };
}

/** An MCP server without headers. */
export function mcpServerOf(digit: number, name: string): McpServer {
  return {
    id: `00000000-0000-4000-8000-0000000000e${String(digit)}`,
    name,
    url: `https://${name}.example.com/mcp`,
    headers: [],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z'
  };
}

export function projectOf(digit: number, name: string): Project {
  return {
    id: `00000000-0000-4000-8000-0000000000c${String(digit)}`,
    name,
    repositories: [],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z'
  };
}

export function repositoryOf(digit: number, name: string, changes: Partial<Repository> = {}): Repository {
  return {
    id: `00000000-0000-4000-8000-0000000000d${String(digit)}`,
    name,
    folder: `/home/me/code/${name}`,
    githubName: `acme/${name}`,
    branch: 'main',
    canPush: true,
    status: 'ready',
    error: null,
    setupCommand: null,
    ...changes
  };
}

export function threadOf(digit: number, title: string): Thread {
  const id = `00000000-0000-4000-8000-00000000000${String(digit)}`;
  return {
    id,
    title,
    projectId: null,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    usage: { inputTokens: 0, cachedInputTokens: 0, cacheWriteInputTokens: 0, outputTokens: 0 },
    agent: { id: claude.id, name: 'Claude', harness: 'claude' },
    model: 'claude-opus-5-5',
    effort: null,
    skills: [],
    status: 'waiting'
  };
}

/** A file whose first line was changed. */
export function changedFileOf(path: string, changes: Partial<ChangedFile> = {}): ChangedFile {
  return {
    path,
    previousPath: null,
    change: 'modified',
    additions: 1,
    deletions: 1,
    hunks: '@@ -1 +1 @@\n-old line\n+new line\n',
    size: null,
    ...changes
  };
}

export function repositoryDiffOf(name: string, files: ChangedFile[], changes: Partial<RepositoryDiff> = {}): RepositoryDiff {
  const count = (of: 'additions' | 'deletions'): number => files.reduce((sum, file) => sum + file[of], 0);
  return {
    name,
    files,
    fileCount: files.length,
    additions: count('additions'),
    deletions: count('deletions'),
    commits: [],
    uncommittedCount: files.length,
    error: null,
    ...changes
  };
}

/** Keeps the requests to the API from a server, in the order they were made. */
export function stubApi(): PendingRequest[] {
  const requests: PendingRequest[] = [];
  vi.spyOn(window, 'fetch').mockImplementation((input, init) => {
    const { promise, resolve } = Promise.withResolvers<Response>();
    requests.push({
      request: `${init?.method ?? 'GET'} ${input instanceof Request ? input.url : input.toString()}`,
      body: init?.body,
      answer: (body, status = 200) => {
        resolve(body === undefined ? new Response(null, { status: 204 }) : Response.json(body, { status }));
      }
    });
    return promise;
  });
  return requests;
}
