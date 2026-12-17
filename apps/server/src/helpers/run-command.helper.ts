import { execFile } from 'node:child_process';

import { CREDENTIAL_VARIABLES } from '../models/credentials.model.ts';

/** Thrown when a command fails, with the end of what it said. */
export class CommandError extends Error {
  readonly exitCode: number | undefined;
  /** Whether there is no such program. */
  readonly isMissing: boolean;

  constructor(message: string, { exitCode, isMissing }: { readonly exitCode: number | undefined; readonly isMissing: boolean }) {
    super(message);
    this.name = 'CommandError';
    this.exitCode = exitCode;
    this.isMissing = isMissing;
  }
}

/** The variables of the server without its keys, for a program that is not to have them. */
export function environmentWithoutKeys(): Record<string, string> {
  const keys: readonly string[] = CREDENTIAL_VARIABLES;
  return Object.fromEntries(
    Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined && !keys.includes(entry[0]))
  );
}

/** So that neither `git` nor `gh` waits for an answer nobody can give. */
const NO_QUESTIONS = {
  GIT_TERMINAL_PROMPT: '0',
  GIT_SSH_COMMAND: 'ssh -o BatchMode=yes',
  GH_PROMPT_DISABLED: '1',
  GH_NO_UPDATE_NOTIFIER: '1'
};

export interface RunOptions {
  readonly signal?: AbortSignal | undefined;
  readonly timeoutMs?: number;
  /** Variables it gets besides the server's. */
  readonly variables?: Readonly<Record<string, string>>;
}

/** Runs a program with its arguments as they are, never through a shell, and gives what it wrote. Throws a `CommandError` when it fails. */
export function runCommand(
  program: string,
  args: readonly string[],
  { signal, timeoutMs = 60_000, variables = {} }: RunOptions = {}
): Promise<string> {
  return new Promise((resolve, reject) => {
    const env = { ...environmentWithoutKeys(), ...NO_QUESTIONS, ...variables };
    const options = { env, timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024 };
    execFile(program, [...args], signal ? { ...options, signal } : options, (err, stdout, stderr) => {
      if (!err) {
        resolve(stdout);
        return;
      }
      const said = stderr.trim().split('\n').slice(-5).join('\n');
      const message = err.killed === true && said === '' ? `${program} took too long` : said || err.message;
      reject(
        new CommandError(message, { exitCode: typeof err.code === 'number' ? err.code : undefined, isMissing: err.code === 'ENOENT' })
      );
    });
  });
}
