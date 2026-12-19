import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, vi } from 'vitest';

import { AsyncQueue } from '../../src/async-queue.ts';
import { type CodexEvent, type Query, type QueryOptions, query } from '../../src/index.ts';

export const FAKE_CODEX = path.resolve(import.meta.dirname, 'fake-codex');

export interface LogEntry {
  kind: 'process' | 'request' | 'answer';
  pid?: number;
  args?: string[];
  cwd?: string;
  home?: string;
  project?: string;
  codexKey?: string;
  method?: string;
  params?: Record<string, unknown>;
  answer?: unknown;
}

/** A query of the fake Codex, its messages, and every event it gives, kept as they come. */
export function start(folder: string, options: Partial<QueryOptions> = {}) {
  const prompt = new AsyncQueue<string>();
  const running: Query = query({ prompt, options: { cwd: folder, codexPath: FAKE_CODEX, ...options } });
  const events: CodexEvent[] = [];
  const done = (async () => {
    for await (const event of running) {
      events.push(event);
    }
  })();
  const turnsEnded = (count: number) =>
    vi.waitFor(
      () => {
        expect(events.filter(({ method }) => method === 'turn/completed')).toHaveLength(count);
      },
      { timeout: 5000 }
    );
  return { prompt, running, events, done, turnsEnded };
}

/** What the fake Codex wrote of itself in the file `FAKE_CODEX_LOG` names; nothing while there is none. */
export function readLog(log: string): LogEntry[] {
  return existsSync(log)
    ? readFileSync(log, 'utf8')
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line) as LogEntry)
    : [];
}
