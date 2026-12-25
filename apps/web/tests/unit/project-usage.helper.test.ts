import { describe, expect, it } from 'vitest';

import { formatShare, usageOf } from '~/helpers/project-usage.helper';

import { threadOf } from '../utils/stub-api';

const threadWith = (digit: number, [read, cacheRead, cacheWrite, output]: readonly [number, number, number, number]) => ({
  ...threadOf(digit, `Thread ${String(digit)}`),
  usage: { inputTokens: read, cachedInputTokens: cacheRead, cacheWriteInputTokens: cacheWrite, outputTokens: output }
});

describe('project-usage.helper', () => {
  it('adds up what the threads used, with each token in one part alone', () => {
    const usage = usageOf([threadWith(1, [1000, 800, 150, 50]), threadWith(2, [600, 400, 100, 50])]);

    expect(usage).toMatchObject({
      threadCount: 2,
      totalTokens: 1700,
      cacheHit: 0.75,
      parts: [
        { kind: 'input', tokens: 150 },
        { kind: 'output', tokens: 100 },
        { kind: 'cacheWrite', tokens: 250 },
        { kind: 'cacheRead', tokens: 1200 }
      ]
    });
  });

  it('names the five threads that used the most, the first the most of all, with their part of it', () => {
    const outputs = [10, 60, 0, 20, 40, 30, 40];

    const { topThreads } = usageOf(outputs.map((output, index) => threadWith(index + 1, [0, 0, 0, output])));

    expect(topThreads.map(({ title, share }) => [title, share])).toEqual([
      ['Thread 2', 0.3],
      ['Thread 5', 0.2],
      ['Thread 7', 0.2],
      ['Thread 6', 0.15],
      ['Thread 4', 0.1]
    ]);
  });

  it('knows no cache hit and names no thread when nothing was used', () => {
    expect(usageOf([threadWith(1, [0, 0, 0, 0])])).toMatchObject({ threadCount: 1, totalTokens: 0, cacheHit: null, topThreads: [] });
  });

  it.each([
    [0, '0%'],
    [0.004, '<1%'],
    [0.518, '52%'],
    [0.996, '>99%'],
    [1, '100%']
  ])('writes the share %s as %s', (share, text) => {
    expect(formatShare(share)).toBe(text);
  });
});
