import { describe, expect, it } from 'vitest';

import type { Thread } from '@cortex/protocol';

import { agentNamesOf, sharersOf, waitText } from '~/lib/shared-files';

import { threadOf } from '../utils/stub-api';

const copy = '00000000-0000-4000-8000-0000000000c1';
const beside = (digit: number, title: string, agentName: string): Thread => {
  const thread = threadOf(digit, title);
  return { ...thread, workingCopyId: copy, agent: { ...thread.agent, name: agentName } };
};
const writer = beside(1, 'Write it', 'Writer');
const reviewer = beside(2, 'Review it', 'Reviewer');
const alone = threadOf(3, 'Alone');
const threads = [writer, reviewer, alone];

describe('shared-files', () => {
  it('finds who works in the same files, and nobody for a thread without any', () => {
    expect(sharersOf(writer, threads)).toEqual([reviewer]);
    expect(sharersOf(alone, [...threads, threadOf(4, 'Also alone')])).toEqual([]);
    expect(agentNamesOf([writer, reviewer, writer])).toBe('Writer, Reviewer');
  });

  it('says whom a thread waits for', () => {
    expect(waitText([writer.id], threads)).toBe('Waiting for Writer in “Write it”...');
    expect(waitText([writer.id, reviewer.id], threads)).toBe('Waiting for Writer in “Write it” and Reviewer in “Review it”...');
    expect(waitText(['not-in-the-list-yet'], threads)).toBe('Waiting for another agent...');
  });
});
