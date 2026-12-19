import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import readline from 'node:readline';
import type { z } from 'zod';

import {
  type Method,
  type ParamsOf,
  type Responses,
  incomingSchema,
  isResponseTo,
  isServerNotification,
  isServerRequest
} from './app-server-protocol.ts';
import { CodexExitError } from './codex-exit-error.ts';
import { CodexRpcError } from './codex-rpc-error.ts';
import type { ServerNotification } from './generated/ServerNotification.ts';
import type { ServerRequest } from './generated/ServerRequest.ts';

/** How much of the end of what the app server writes to stderr is kept, for the error when it ends. */
const STDERR_KEPT = 8192;

/** JSON-RPC's code for a method the receiver does not handle. */
const METHOD_NOT_FOUND = -32601;

/** How long the process has to end once asked to, before it is killed. */
const KILL_AFTER_MS = 5000;

interface Pending {
  readonly method: string;
  readonly resolve: (result: unknown) => void;
  readonly reject: (error: Error) => void;
}

export interface AppServerProcess {
  readonly executablePath: string;
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string>>;
  readonly cwd: string;
}

export interface AppServerOptions {
  /** How long the process has to end once closed, before it is killed; tests make it short. */
  readonly killAfterMs?: number;
}

export interface AppServerHandlers {
  /** Each notification, in the order it was written. */
  readonly notification: (notification: ServerNotification) => void;
  /** Once, when the process has ended: with why, unless it was closed. */
  readonly exit: (error: CodexExitError | undefined) => void;
}

/** A line as a message; nothing for a line that is not one, such as a log line written to stdout by mistake. */
function parseLine(line: string): z.infer<typeof incomingSchema> | undefined {
  try {
    const json: unknown = JSON.parse(line);
    return incomingSchema.safeParse(json).data;
  } catch {
    return undefined;
  }
}

/** A `codex app-server` process, spoken to in JSON-RPC, one message a line, on its stdin and stdout. */
export class AppServer {
  readonly #child: ChildProcessWithoutNullStreams;
  readonly #handlers: AppServerHandlers;
  readonly #pending = new Map<string | number, Pending>();
  readonly #killAfterMs: number;
  /** Settles once the process has ended. */
  readonly #ended: Promise<void>;
  #markEnded: () => void = () => undefined;
  #nextId = 1;
  #stderr = '';
  #isClosed = false;
  #hasExited = false;

  constructor({ executablePath, args, env, cwd }: AppServerProcess, handlers: AppServerHandlers, options: AppServerOptions = {}) {
    this.#handlers = handlers;
    this.#killAfterMs = options.killAfterMs ?? KILL_AFTER_MS;
    this.#ended = new Promise((resolve) => {
      this.#markEnded = resolve;
    });
    this.#child = spawn(executablePath, ['app-server', ...args], { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] });
    this.#child.on('error', (err) => {
      this.#exited(new CodexExitError(err.message, this.#stderr));
    });
    this.#child.on('exit', (code, signal) => {
      this.#exited(new CodexExitError(signal === null ? `code ${String(code)}` : `signal ${signal}`, this.#stderr));
    });
    // Writing to a process that has ended fails here; its exit says why.
    this.#child.stdin.on('error', () => undefined);
    this.#child.stderr.on('data', (chunk: Buffer) => {
      this.#stderr = (this.#stderr + chunk.toString('utf8')).slice(-STDERR_KEPT);
    });
    const lines = readline.createInterface({ input: this.#child.stdout, crlfDelay: Infinity });
    lines.on('line', (line) => {
      this.#read(line);
    });
  }

  /** Sends a request, and gives what the app server answers; a `CodexRpcError` when it refuses it. */
  request<M extends Method>(method: M, params: ParamsOf<M>): Promise<Responses[M]> {
    if (this.#hasExited) {
      return Promise.reject(new CodexExitError('no process', this.#stderr));
    }
    const id = this.#nextId++;
    return new Promise((resolve, reject) => {
      const answer = (result: unknown): void => {
        if (isResponseTo(method, result)) {
          resolve(result);
        } else {
          reject(new CodexRpcError(method, 0, 'it answered with no result'));
        }
      };
      this.#pending.set(id, { method, resolve: answer, reject });
      this.#write({ id, method, params });
    });
  }

  /** Says the client is ready, as the protocol has it after `initialize`. */
  initialized(): void {
    this.#write({ method: 'initialized' });
  }

  /**
   * Ends the process, and settles once it has: until then it can still write, such as to its home or the folder it works in. One that
   * does not end when asked is killed. What waits for an answer gets none.
   */
  close(): Promise<void> {
    this.#isClosed = true;
    if (!this.#hasExited) {
      this.#child.kill();
      const kill = setTimeout(() => this.#child.kill('SIGKILL'), this.#killAfterMs);
      kill.unref();
      void this.#ended.then(() => {
        clearTimeout(kill);
      });
    }
    return this.#ended;
  }

  #write(message: object): void {
    if (!this.#hasExited) {
      this.#child.stdin.write(`${JSON.stringify(message)}\n`);
    }
  }

  #read(line: string): void {
    if (line.trim() === '') {
      return;
    }
    const message = parseLine(line);
    if (message === undefined) {
      return;
    }
    if ('error' in message || 'result' in message) {
      const pending = this.#pending.get(message.id);
      this.#pending.delete(message.id);
      if ('error' in message) {
        pending?.reject(new CodexRpcError(pending.method, message.error.code, message.error.message));
      } else {
        pending?.resolve(message.result);
      }
    } else if ('id' in message) {
      if (isServerRequest(message)) {
        this.#refuse(message);
      }
    } else if (isServerNotification(message)) {
      this.#handlers.notification(message);
    }
  }

  /** This client answers none of the app server's own requests, such as approvals, so that none waits for good. */
  #refuse({ id, method }: ServerRequest): void {
    this.#write({ id, error: { code: METHOD_NOT_FOUND, message: `${method} is not handled by this client` } });
  }

  #exited(error: CodexExitError): void {
    if (this.#hasExited) {
      return;
    }
    this.#hasExited = true;
    this.#markEnded();
    for (const { reject } of this.#pending.values()) {
      reject(error);
    }
    this.#pending.clear();
    this.#handlers.exit(this.#isClosed ? undefined : error);
  }
}
