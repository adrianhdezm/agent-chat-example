import type { ThreadDao } from '../daos/thread.dao.ts';
import type { CopyTurn, TurnRequest, WorkingCopyTurns } from './working-copy-turns.ts';

interface FileTurnEvents {
  /** Called when the agent can go on, if it had to wait. */
  readonly onStart: () => void;
  /** Called with the threads it waits for, when those are others than before; none once it goes on or gives up. */
  readonly onWait: (ahead: readonly string[]) => void;
}

/**
 * The turn of a thread's agent in the files it shares, or its place in line for one. A thread whose files are no working copy, as in an
 * environment without repositories, waits for nobody.
 */
export class ThreadFileTurn {
  readonly #threadId: string;
  readonly #threadDao: ThreadDao;
  readonly #turns: WorkingCopyTurns;
  readonly #events: FileTurnEvents;
  #turn: CopyTurn | undefined;

  constructor(threadId: string, threadDao: ThreadDao, turns: WorkingCopyTurns, events: FileTurnEvents) {
    this.#threadId = threadId;
    this.#threadDao = threadDao;
    this.#turns = turns;
    this.#events = events;
  }

  get isWaiting(): boolean {
    return this.#turn?.isOn === false;
  }

  /** The threads it waits for. */
  get ahead(): readonly string[] {
    return this.#turn?.ahead ?? [];
  }

  /** Asks for a turn. Whether the agent can go on now; `onStart` is called later when it cannot. */
  take(): boolean {
    this.#turn = this.#request((id, request) => this.#turns.ask(id, request));
    if (this.isWaiting) {
      this.#events.onWait(this.ahead);
    }
    return !this.isWaiting;
  }

  /** Says that the agent has begun by itself: it is in the files already. */
  enter(): void {
    this.#turn = this.#request((id, request) => this.#turns.enter(id, request));
  }

  /** Lets the next ones in, or gives up the place in line. */
  leave(): void {
    const turn = this.#turn;
    const wasWaiting = this.isWaiting;
    this.#turn = undefined;
    if (wasWaiting) {
      this.#events.onWait([]);
    }
    turn?.leave();
  }

  #request(make: (workingCopyId: string, request: TurnRequest) => CopyTurn): CopyTurn | undefined {
    const thread = this.#threadDao.get({ id: this.#threadId });
    if (thread?.workingCopyId == null) {
      return undefined;
    }
    const { onStart, onWait } = this.#events;
    const start = (): void => {
      onWait([]);
      onStart();
    };
    return make(thread.workingCopyId, { threadId: this.#threadId, canWrite: thread.canWrite, onStart: start, onWait });
  }
}
