import { describe, expect, it } from 'vitest';

import { toolCounts, toolInputText, toolSummary } from '~/lib/tool-summary';

describe('tool-summary', () => {
  it.each([
    ['a file tool by its path', 'Read', { file_path: '/a/notes.txt' }, '/a/notes.txt'],
    ['a long path by its end', 'Read', { file_path: '/home/me/app/src/notes.txt' }, '…/src/notes.txt'],
    ['a command', 'Bash', { command: 'pnpm test' }, 'pnpm test'],
    ['a command without the folder it goes to first', 'Bash', { command: 'cd /a/b && ls' }, 'ls'],
    ['a search with its folder', 'Grep', { pattern: 'todo', path: 'src' }, '"todo" in src'],
    ['a search without one', 'Grep', { pattern: 'todo' }, '"todo" in .'],
    ['an unknown tool by its input', 'Other', { a: 1 }, '{"a":1}'],
    ['a known tool without its input', 'Bash', {}, '{}']
  ])('sums up %s', (_case, toolName, toolInput, summary) => {
    expect(toolSummary(toolName, toolInput)).toBe(summary);
  });

  it('counts the tools in the order they were first used', () => {
    expect(toolCounts(['Read', 'Bash', 'Read'])).toBe('Read ×2, Bash');
  });

  it('writes out an input with its lines as they are', () => {
    const text = toolInputText({ file_path: 'a.ts', content: 'one\ntwo', limit: 5 });

    expect(text).toBe('file_path: a.ts\ncontent:\none\ntwo\nlimit: 5');
  });
});
