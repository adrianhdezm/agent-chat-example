import { AppServer } from './app-server.ts';
import { AsyncQueue } from './async-queue.ts';
import type { ServerNotification } from './generated/ServerNotification.ts';
import type { CodexEvent, Interrupted, QueryInput, QueryOptions } from './query-options.ts';
import { open, processFor, toUserInput } from './query-setup.ts';
import { RunningCommands } from './running-commands.ts';
import { TurnTracker } from './turn-tracker.ts';

type Item =
  | { readonly type: 'event'; readonly event: ServerNotification }
  | { readonly type: 'error'; readonly error: unknown }
  | { readonly type: 'end' };

const NOTHING_LEFT: Interrupted = { commandErrors: [] };

/** One query: its app server, the thread it runs, and the turn under way. `query()` gives it the shape of an async generator. */
export class CodexQuery {
  readonly #prompt: AsyncIterable<QueryInput>;
  readonly #options: QueryOptions;
  readonly #items = new AsyncQueue<Item>();
  readonly #turns = new TurnTracker();
  readonly #commands = new RunningCommands();
  #server: AppServer | undefined;
  #threadId: string | undefined;
  #isClosed = false;
  #stopOnceStarted = false;

  constructor(prompt: AsyncIterable<QueryInput>, options: QueryOptions) {
    this.#prompt = prompt;
    this.#options = options;
  }

  /** The thread's start, then each notification, until `prompt` and the last turn have ended, or the query is closed. */
  async *events(): AsyncGenerator<CodexEvent, void> {
    if (this.#isClosed) {
      return;
    }
    const server = new AppServer(processFor(this.#options), {
      notification: (event) => {
        this.#turns.observe(event);
        this.#commands.observe(event);
        this.#items.push({ type: 'event', event });
      },
      exit: (error) => {
        this.#items.push(error === undefined ? { type: 'end' } : { type: 'error', error });
      }
    });
    this.#server = server;
    try {
      const started = await open(server, this.#options);
      this.#threadId = started.thread.id;
      yield { method: 'query/started', params: started };
      void this.#pump(server, started.thread.id);
      yield* this.#notifications();
    } catch (err) {
      // Closed while it started: the requests it waited on end without an answer, which nobody needs now.
      if (this.#wasClosed()) {
        return;
      }
      throw err;
    } finally {
      this.#isClosed = true;
      // The query ends once the process has, so that nothing of it writes after.
      await server.close();
    }
  }

  /** Read through a call: `close()` can set it while the query waits, which TypeScript's narrowing of the field cannot see. */
  #wasClosed(): boolean {
    return this.#isClosed;
  }

  async interrupt(): Promise<Interrupted> {
    if (this.#turns.isStarting) {
      this.#stopOnceStarted = true;
      return NOTHING_LEFT;
    }
    return this.#interruptActive();
  }

  close(): Promise<void> {
    this.#isClosed = true;
    this.#items.push({ type: 'end' });
    return this.#server?.close() ?? Promise.resolve();
  }

  async *#notifications(): AsyncGenerator<ServerNotification, void> {
    for await (const item of this.#items) {
      if (item.type === 'error') {
        throw item.error;
      }
      if (item.type === 'end') {
        return;
      }
      yield item.event;
    }
  }

  async #interruptActive(): Promise<Interrupted> {
    const turnId = this.#turns.active;
    const server = this.#server;
    const threadId = this.#threadId;
    if (server === undefined || threadId === undefined || turnId === undefined) {
      return NOTHING_LEFT;
    }
    try {
      await server.request('turn/interrupt', { threadId, turnId });
    } catch (err) {
      // A turn that ended meanwhile has nothing left to stop.
      if (this.#turns.active === turnId) {
        throw err;
      }
      return NOTHING_LEFT;
    }
    return this.#endCommands(server, { threadId, turnId });
  }

  /** Ends the commands of a turn that was interrupted, which Codex leaves running. Not with `clean`, which ends those of every turn. */
  async #endCommands(server: AppServer, { threadId, turnId }: { threadId: string; turnId: string }): Promise<Interrupted> {
    const processes = this.#commands.processesOf(turnId);
    const outcomes = await Promise.allSettled(
      processes.map((processId) => server.request('thread/backgroundTerminals/terminate', { threadId, processId }))
    );
    const reasons = outcomes.flatMap((outcome): unknown[] => (outcome.status === 'rejected' ? [outcome.reason] : []));
    return { commandErrors: reasons.map((reason) => (reason instanceof Error ? reason : new Error(String(reason)))) };
  }

  async #startTurn(server: AppServer, threadId: string, input: QueryInput): Promise<void> {
    this.#turns.beginStart();
    let turnId: string | undefined;
    try {
      const { turn } = await server.request('turn/start', { threadId, input: toUserInput(input) });
      turnId = turn.id;
    } finally {
      this.#turns.endStart(turnId);
    }
    if (this.#stopOnceStarted) {
      this.#stopOnceStarted = false;
      await this.#interruptActive();
    }
  }

  /** Gives Codex each message once no turn is under way, then ends the query once the last turn has ended. */
  async #pump(server: AppServer, threadId: string): Promise<void> {
    try {
      for await (const input of this.#prompt) {
        await this.#turns.idle();
        if (this.#isClosed) {
          return;
        }
        await this.#startTurn(server, threadId, input);
      }
      await this.#turns.idle();
      this.#items.push({ type: 'end' });
    } catch (err) {
      this.#items.push({ type: 'error', error: err });
    }
  }
}
