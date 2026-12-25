import { describe, expect, it } from 'vitest';

import { toolCounts, toolInputText, toolLabel, toolSummary } from '~/helpers/tool-call.helper';

describe('tool-call.helper', () => {
  it.each([
    ['a file tool by its path', 'read', { file_path: '/a/notes.txt' }, '/a/notes.txt'],
    ['a long path by its end', 'read', { file_path: '/home/me/app/src/notes.txt' }, '…/src/notes.txt'],
    ['a command', 'bash', { command: 'pnpm test' }, 'pnpm test'],
    ['a command without the folder it goes to first', 'bash', { command: 'cd /a/b && ls' }, 'ls'],
    ['a search with its folder', 'grep', { pattern: 'todo', path: 'src' }, '"todo" in src'],
    ['a search without one', 'grep', { pattern: 'todo' }, '"todo" in .'],
    ['a tool without a common name, by its own field', 'WebFetch', { url: 'https://example.com' }, 'https://example.com'],
    ['a skill that is taken up, by its name alone', 'Skill', { skill: 'cortex:release-notes', args: 'v2' }, 'release-notes'],
    [
      'files changed without a tool, each with how',
      'fileChange',
      {
        changes: [
          { path: '/home/me/app/src/a.ts', kind: 'updated' },
          { path: 'b.ts', kind: 'added' }
        ]
      },
      'edited …/src/a.ts, added b.ts'
    ],
    ['a commit by the first line of its message', 'cortex_git: commit', { repository: 'api', message: 'Fix it\n\nAt last' }, 'Fix it'],
    ['an unknown tool by its input', 'Other', { a: 1 }, '{"a":1}'],
    ['a tool without any input by nothing', 'bash', {}, '']
  ])('sums up %s', (_case, toolName, toolInput, summary) => {
    expect(toolSummary(toolName, toolInput)).toBe(summary);
  });

  it('counts the tools in the order they were first used, by what the screen calls them', () => {
    expect(toolCounts(['read', 'bash', 'read', 'WebFetch'])).toBe('Read ×2, Bash, WebFetch');
  });

  it.each([
    ['bash', 'Bash'],
    ['webSearch', 'WebSearch'],
    ['fileChange', 'Files'],
    ['WebFetch', 'WebFetch'],
    ['cortex_git: commit', 'Commit'],
    ['cortex_git: propose_pull_request', 'Pull request'],
    ['cortex_git: pull_requests', 'Pull requests']
  ])('calls %s %s', (toolName, label) => {
    expect(toolLabel(toolName)).toBe(label);
  });

  it('writes out an input with its lines as they are', () => {
    const text = toolInputText({ file_path: 'a.ts', content: 'one\ntwo', limit: 5 });

    expect(text).toBe('file_path: a.ts\ncontent:\none\ntwo\nlimit: 5');
  });
});
