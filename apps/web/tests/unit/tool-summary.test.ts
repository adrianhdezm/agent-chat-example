import { describe, expect, it } from 'vitest';

import { toolSummary } from '~/lib/tool-summary';

describe('tool-summary', () => {
  it.each([
    ['a file tool by its path', 'Read', { file_path: '/a/notes.txt' }, '/a/notes.txt'],
    ['a command', 'Bash', { command: 'pnpm test' }, 'pnpm test'],
    ['a long command by its start', 'Bash', { command: 'x'.repeat(61) }, `${'x'.repeat(60)}...`],
    ['a search with its folder', 'Grep', { pattern: 'todo', path: 'src' }, '"todo" in src'],
    ['a search without one', 'Grep', { pattern: 'todo' }, '"todo" in .'],
    ['an unknown tool by its input', 'Other', { a: 1 }, '{"a":1}'],
    ['a known tool without its input', 'Bash', {}, '{}']
  ])('sums up %s', (_case, toolName, toolInput, summary) => {
    expect(toolSummary(toolName, toolInput)).toBe(summary);
  });
});
