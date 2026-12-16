import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import readline from 'node:readline';
import { z } from 'zod';

import { logger } from '../logger.ts';

/** How long it may take to end by itself once its input is closed. */
const EXIT_GRACE_MS = 5000;

/** How long it may take until it can run threads. */
const START_LIMIT_MS = 30_000;

/** Every line it writes: the answer to a request, a notification, or a request of its own, which has both an id and a method. */
const messageSchema = z.object({
  id: z.union([z.number(), z.string()]).optional(),
  method: z.string().optional(),
  result: z.unknown().optional(),
  error: z.object({ code: z.number(), message: z.string() }).optional()
});

interface PendingRequest {
  readonly resolve: (result: unknown) => void;
  readonly reject: (err: Error) => void;
}

export interface CodexAppServerListener {
  /** Gets each notification as it came, of every thread the server runs. */
  readonly onNotification: (notification: unknown) => void;
  readonly onExit: () => void;
}

export interface CodexAppServerOptions {
  /** Its `CODEX_HOME`, which must exist. */
  readonly home: string;
  /** Settings as `codex -c` takes them, each a `key=value` with the value in TOML. */
  readonly config: readonly string[];
  readonly apiKey?: string | undefined;
  readonly onExit: () => void;
}

/** The launcher of the `codex` the SDK ships, as the SDK does not say where it is. */
function findCodexLauncher(): string {
  const sdk = import.meta.resolve('@openai/codex-sdk');
  return createRequire(sdk).resolve('@openai/codex/bin/codex.js');
}

/** A running `codex app-server`, spoken to in JSON lines over its stdin and stdout. One runs any number of threads. */
export class CodexAppServer {
  /** Fails when it could not be set up, or ended before. */
  readonly ready: Promise<void>;
  readonly #child: ChildProcessWithoutNullStreams;
  readonly #pending = new Map<number, PendingRequest>();
  readonly #listeners = new Set<CodexAppServerListener>();
  #lastId = 0;
  #hasExited = false;

  /** Starts one; `ready` says when it can run threads. It can be closed at any time. */
  constructor({ home, config, apiKey, onExit }: CodexAppServerOptions) {
    // A key is kept in its memory only. Without one it reads what `codex login` kept in its home.
    const settings = apiKey === undefined ? config : [...config, 'cli_auth_credentials_store="ephemeral"'];
    const args = [findCodexLauncher(), 'app-server', ...settings.flatMap((setting) => ['-c', setting])];
    this.#child = spawn(process.execPath, args, { env: { ...process.env, CODEX_HOME: home } });
    this.#follow(this.#child);
    this.subscribe({ onNotification: () => undefined, onExit });
    this.ready = this.#setUp(apiKey);
    // Also when nobody waits for it any longer.
    this.ready.catch(() => undefined);
  }

  request(method: string, params: unknown): Promise<unknown> {
    if (this.#hasExited) {
      return Promise.reject(new Error(`codex app-server has exited: ${method}`));
    }
    this.#lastId += 1;
    const id = this.#lastId;
    return new Promise((resolve, reject) => {
      this.#pending.set(id, { resolve, reject });
      this.#write({ id, method, params });
    });
  }

  /** Follows what it says, until the returned function is called. */
  subscribe(listener: CodexAppServerListener): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  /** Has it end, with every command it runs, once it has read what was sent. */
  close(): void {
    this.#child.stdin.end();
    const timer = setTimeout(() => this.#child.kill(), EXIT_GRACE_MS);
    this.#child.once('exit', () => {
      clearTimeout(timer);
    });
  }

  #follow(child: ChildProcessWithoutNullStreams): void {
    readline.createInterface({ input: child.stdout }).on('line', (line) => {
      this.#receive(line);
    });
    child.stderr.on('data', (chunk: Buffer) => {
      logger.debug({ stderr: chunk.toString() }, 'codex app-server');
    });
    // Written to after it died; its exit says so to everyone.
    child.stdin.on('error', (err) => {
      logger.debug({ err }, 'codex app-server input closed');
    });
    child.once('error', (err) => {
      logger.error({ err }, 'codex app-server did not start');
      this.#handleExit();
    });
    child.once('exit', () => {
      this.#handleExit();
    });
  }

  async #setUp(apiKey: string | undefined): Promise<void> {
    const timer = setTimeout(() => {
      logger.error('codex app-server took too long to start');
      this.close();
    }, START_LIMIT_MS);
    try {
      const clientInfo = { name: 'agent-chat-example', title: null, version: '0.0.0' };
      // Experimental, as ending the commands of a thread is.
      await this.request('initialize', { clientInfo, capabilities: { experimentalApi: true, requestAttestation: false } });
      this.#write({ method: 'initialized' });
      if (apiKey !== undefined) {
        // Unlike `codex exec`, it reads no key from its environment.
        await this.request('account/login/start', { type: 'apiKey', apiKey });
      }
    } catch (err) {
      this.close();
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  #write(message: unknown): void {
    this.#child.stdin.write(`${JSON.stringify(message)}\n`);
  }

  #receive(line: string): void {
    let json: unknown;
    try {
      json = JSON.parse(line);
    } catch {
      logger.warn({ line }, 'codex app-server wrote something else than JSON');
      return;
    }
    const message = messageSchema.safeParse(json).data;
    if (message === undefined) {
      logger.warn({ line }, 'codex app-server wrote an unknown message');
    } else if (message.method !== undefined && message.id !== undefined) {
      // It asks for approvals and the like, which `never` rules out. Unanswered, its turn would wait for ever.
      logger.warn({ method: message.method }, 'codex app-server asked for something nobody can answer');
      this.#write({ id: message.id, error: { code: -32_601, message: 'Not supported' } });
    } else if (message.method !== undefined) {
      for (const listener of this.#listeners) {
        listener.onNotification(json);
      }
    } else if (typeof message.id === 'number') {
      this.#settle(message.id, message);
    }
  }

  #settle(id: number, { result, error }: Pick<z.infer<typeof messageSchema>, 'result' | 'error'>): void {
    const request = this.#pending.get(id);
    this.#pending.delete(id);
    if (error) {
      request?.reject(new Error(error.message, { cause: error }));
    } else {
      request?.resolve(result);
    }
  }

  #handleExit(): void {
    if (this.#hasExited) {
      return;
    }
    this.#hasExited = true;
    for (const { reject } of this.#pending.values()) {
      reject(new Error('codex app-server has exited'));
    }
    this.#pending.clear();
    for (const { onExit } of this.#listeners) {
      onExit();
    }
  }
}
