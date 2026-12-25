import type { Thread, TokenUsage } from '@cortex/protocol';

/** How many threads are named as those that used the most. */
const TOP_THREADS = 5;

/** A kind of token, with how many there were. The kinds share no token, so together they are all of them. */
export interface UsagePart {
  readonly kind: 'input' | 'output' | 'cacheWrite' | 'cacheRead';
  readonly tokens: number;
}

/** A thread, with the tokens it used. */
export interface ThreadUsage {
  readonly id: string;
  readonly title: string;
  readonly tokens: number;
  /** Its part of what all the threads used, from 0 to 1. */
  readonly share: number;
}

/** What the threads of a project used together. */
export interface ProjectUsage {
  readonly threadCount: number;
  readonly totalTokens: number;
  /** The part of what the models read that came from the cache, from 0 to 1; null when they read nothing. */
  readonly cacheHit: number | null;
  /** Always all of them, in one order. */
  readonly parts: readonly UsagePart[];
  /** Those that used the most, the first the most of all; none that used nothing. */
  readonly topThreads: readonly ThreadUsage[];
}

function totalOf({ inputTokens, outputTokens }: TokenUsage): number {
  return inputTokens + outputTokens;
}

/** Adds up what the threads used, as each says of itself: a deleted thread and the turns a rewind took out are in none of it. */
export function usageOf(threads: readonly Pick<Thread, 'id' | 'title' | 'usage'>[]): ProjectUsage {
  const sum = (tokens: keyof TokenUsage): number => threads.reduce((total, { usage }) => total + usage[tokens], 0);
  const read = sum('inputTokens');
  const cacheRead = sum('cachedInputTokens');
  const cacheWrite = sum('cacheWriteInputTokens');
  const output = sum('outputTokens');
  const totalTokens = read + output;
  return {
    threadCount: threads.length,
    totalTokens,
    cacheHit: read === 0 ? null : cacheRead / read,
    parts: [
      // What a gateway counts may not add up: never fewer than none.
      { kind: 'input', tokens: Math.max(0, read - cacheRead - cacheWrite) },
      { kind: 'output', tokens: output },
      { kind: 'cacheWrite', tokens: cacheWrite },
      { kind: 'cacheRead', tokens: cacheRead }
    ],
    topThreads: threads
      .map(({ id, title, usage }) => ({ id, title, tokens: totalOf(usage), share: totalOf(usage) / totalTokens }))
      .filter(({ tokens }) => tokens > 0)
      .toSorted((one, other) => other.tokens - one.tokens)
      .slice(0, TOP_THREADS)
  };
}

/** A part of a whole, from 0 to 1, in percent. One that is there is not said to be nothing, nor one that is not all to be all. */
export function formatShare(share: number): string {
  const percent = Math.round(share * 100);
  if (share > 0 && percent === 0) {
    return '<1%';
  }
  return share < 1 && percent === 100 ? '>99%' : `${String(percent)}%`;
}
