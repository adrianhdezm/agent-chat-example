import { spawn } from 'node:child_process';

/** How long what a program wrote is waited for once it has ended, and how long it has to end once it is asked to. */
const GRACE_MS = 1000;

/** How a command ended and what it wrote. `exitCode` is null when a signal ended it. */
export interface CommandResult {
  readonly exitCode: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

export interface CommandOptions {
  readonly env: NodeJS.ProcessEnv;
  /** The folder it runs in; the server's own when left out. */
  readonly cwd?: string;
  /** What it reads; nothing when left out. */
  readonly input?: string | undefined;
  /** Ends the command with all it started, once aborted. */
  readonly signal: AbortSignal;
}

/**
 * Runs a program to its end, without a shell and with nobody to answer it: it has no terminal to ask on, so one that wants a password
 * fails and does not wait. What it leaves running is not waited for, though that has its output still. Fails when the program cannot be started, or with the signal's reason once it has ended after an abort.
 */
export function runCommand(
  command: string,
  args: readonly string[],
  { env, cwd, input = '', signal }: CommandOptions
): Promise<CommandResult> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    // A session of its own takes the server's terminal from it, and makes it a group that a signal reaches whole.
    const child = spawn(command, args, { env, cwd, detached: true, stdio: 'pipe' });
    // One that ends before it has read all of it says so by how it ends.
    child.stdin.on('error', () => undefined);
    child.stdin.end(input);
    const [stdout, stderr]: [Buffer[], Buffer[]] = [[], []];
    child.stdout.on('data', (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => stderr.push(chunk));
    const kill = (how: NodeJS.Signals): void => {
      try {
        process.kill(-(child.pid ?? Number.NaN), how);
      } catch {
        // It has ended by itself.
      }
    };
    let insist: NodeJS.Timeout | undefined;
    const end = (): void => {
      kill('SIGTERM');
      insist = setTimeout(kill, GRACE_MS, 'SIGKILL');
    };
    signal.addEventListener('abort', end, { once: true });
    child.once('error', (error) => {
      signal.removeEventListener('abort', end);
      reject(error);
    });
    child.once('exit', () => {
      // `close` comes once both are, by themselves or by this.
      setTimeout(() => {
        child.stdout.destroy();
        child.stderr.destroy();
      }, GRACE_MS).unref();
    });
    child.once('close', (exitCode) => {
      clearTimeout(insist);
      signal.removeEventListener('abort', end);
      if (signal.aborted) {
        reject(signal.reason instanceof Error ? signal.reason : new Error('The command was stopped'));
        return;
      }
      resolve({ exitCode, stdout: Buffer.concat(stdout).toString('utf8'), stderr: Buffer.concat(stderr).toString('utf8') });
    });
  });
}
