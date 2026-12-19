import { setImmediate } from 'node:timers/promises';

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

/** What `prompt` gave: a message, or why it gives no more. */
type Given = { readonly type: 'message'; readonly input: QueryInput } | { readonly type: 'error'; readonly error: unknown };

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
  readonly #given = new AsyncQueue<Given>();
  /** How many messages wait for a turn to be asked for. */
  #waiting = 0;
  /** Whether a turn is under way to whoever reads the events, who can be behind. */
  #isTurnShown = false;
  /** Set while an interrupt waits for the next message's turn to begin. */
  #stop: PromiseWithResolvers<Interrupted> | undefined;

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
    void this.#readPrompt();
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
      this.#stop?.resolve(NOTHING_LEFT);
      // The query ends once the process has, so that nothing of it writes after.
      await server.close();
    }
  }

  /** Read through a call: `close()` can set it while the query waits, which TypeScript's narrowing of the field cannot see. */
  #wasClosed(): boolean {
    return this.#isClosed;
  }

  async interrupt(): Promise<Interrupted> {
    // Meant for a turn that has ended, which the caller has not read yet: the next one is to go on.
    if (this.#turns.active === undefined && this.#isTurnShown) {
      return NOTHING_LEFT;
    }
    if (this.#turns.active === undefined && !this.#turns.isStarting) {
      // A message given just before is still on its way through `prompt`.
      await setImmediate();
    }
    if (this.#isClosed) {
      return NOTHING_LEFT;
    }
    if (this.#turns.active === undefined && (this.#turns.isStarting || this.#waiting > 0)) {
      this.#stop ??= Promise.withResolvers();
      return this.#stop.promise;
    }
    return this.#interruptActive();
  }

  close(): Promise<void> {
    this.#isClosed = true;
    this.#stop?.resolve(NOTHING_LEFT);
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
      if (item.event.method === 'turn/started' || item.event.method === 'turn/completed') {
        this.#isTurnShown = item.event.method === 'turn/started';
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

  /** Asks for the turn of a message, and settles once it has begun. One that was asked to stop before is stopped then, not sooner. */
  async #startTurn(server: AppServer, threadId: string, input: QueryInput): Promise<void> {
    this.#waiting -= 1;
    this.#turns.beginStart();
    try {
      const { turn } = await server.request('turn/start', { threadId, input: toUserInput(input) });
      await this.#turns.begun(turn.id);
    } finally {
      this.#turns.endStart();
    }
    const stop = this.#stop;
    this.#stop = undefined;
    if (stop) {
      // What comes of it is for whoever asked: a turn that cannot be stopped goes on.
      await this.#interruptActive().then(stop.resolve, stop.reject);
    }
  }

  /** Takes each message as it is given, so that an interrupt knows of one whose turn has not begun. */
  async #readPrompt(): Promise<void> {
    try {
      for await (const input of this.#prompt) {
        this.#waiting += 1;
        this.#given.push({ type: 'message', input });
      }
    } catch (err) {
      this.#given.push({ type: 'error', error: err });
    }
    this.#given.close();
  }

  /** Gives Codex each message once no turn is under way, then ends the query once the last turn has ended. */
  async #pump(server: AppServer, threadId: string): Promise<void> {
    try {
      for await (const given of this.#given) {
        if (given.type === 'error') {
          throw given.error;
        }
        await this.#turns.idle();
        if (this.#isClosed) {
          return;
        }
        await this.#startTurn(server, threadId, given.input);
      }
      await this.#turns.idle();
      this.#items.push({ type: 'end' });
    } catch (err) {
      this.#items.push({ type: 'error', error: err });
    }
  }
}
