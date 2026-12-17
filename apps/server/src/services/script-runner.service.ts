import { spawn } from 'node:child_process';

import { environmentWithoutKeys } from '../helpers/run-command.helper.ts';
import type { ScriptRunner } from '../models/script-runner.model.ts';

const TIME_LIMIT_MS = 15 * 60_000;
const OUTPUT_LENGTH = 10_000;

/** Runs scripts with Bash, as they would run in a terminal: in no sandbox, but without the server's keys. `timeLimitMs` is shorter in tests. */
export function createScriptRunner(timeLimitMs = TIME_LIMIT_MS): ScriptRunner {
  return {
    run: ({ script, cwd, variables, signal }) =>
      new Promise((resolve, reject) => {
        // `detached` gives it a process group, so that what it started stops with it.
        const child = spawn('bash', ['-e', '-o', 'pipefail', '-c', script], {
          cwd,
          env: { ...environmentWithoutKeys(), ...variables, CI: '1' },
          stdio: ['ignore', 'pipe', 'pipe'],
          detached: true
        });
        let output = '';
        let note = '';
        const keep = (chunk: Buffer): void => {
          output = (output + chunk.toString()).slice(-OUTPUT_LENGTH);
        };
        const stop = (reason: string): void => {
          note = reason;
          if (child.pid !== undefined) {
            try {
              process.kill(-child.pid, 'SIGKILL');
            } catch {
              // It has ended by itself in the meantime.
            }
          }
        };
        const timer = setTimeout(() => {
          stop(`\nStopped: it took longer than ${String(Math.round(timeLimitMs / 60_000))} minutes.`);
        }, timeLimitMs);
        const abort = (): void => {
          stop('\nStopped.');
        };
        signal?.addEventListener('abort', abort, { once: true });
        if (signal?.aborted === true) {
          abort();
        }
        child.stdout.on('data', keep);
        child.stderr.on('data', keep);
        child.on('error', reject);
        child.on('close', (code) => {
          clearTimeout(timer);
          signal?.removeEventListener('abort', abort);
          resolve({ isOk: code === 0 && note === '', output: `${output}${note}`.trim() });
        });
      })
  };
}
