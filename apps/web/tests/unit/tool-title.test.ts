import { describe, expect, it } from 'vitest';

import { toolTitle } from '~/lib/tool-title';

describe('tool-title', () => {
  it.each([
    ['running', 'Running pnpm test'],
    ['done', 'Ran pnpm test'],
    ['failed', 'Failed to run pnpm test'],
    ['stopped', 'Stopped running pnpm test']
  ] as const)('says a command is %s', (status, title) => {
    expect(toolTitle({ toolName: 'Bash', toolInput: { command: 'pnpm test' }, status })).toBe(title);
  });

  it.each([
    ['a file by its name', 'Read', { file_path: '/a/b/notes.txt' }, 'Read notes.txt'],
    ['a search by what it looks for', 'WebSearch', { query: 'node lts' }, 'Searched the web for “node lts”'],
    ['an unknown tool by its name', 'Other', { a: 1 }, 'Used Other'],
    ['a known tool without its input by its name', 'Bash', {}, 'Used Bash']
  ])('names %s', (_case, toolName, toolInput, title) => {
    expect(toolTitle({ toolName, toolInput, status: 'done' })).toBe(title);
  });
});
