/** A thread that wants its agent to work in a working copy. */
export interface TurnRequest {
  readonly threadId: string;
  /** One that can change files works alone; the others can work together. */
  readonly canWrite: boolean;
  /** Called when its turn comes, if it had to wait. */
  readonly onStart: () => void;
  /** Called when others are ahead of it than before. */
  readonly onWait: (ahead: readonly string[]) => void;
}

/** The place of a thread in the line of a working copy. */
export interface CopyTurn {
  /** Whether its agent can work now. */
  readonly isOn: boolean;
  /** The threads it waits for. */
  readonly ahead: readonly string[];
  /** Ends the turn, or gives up the place. */
  leave(): void;
}

interface Place extends TurnRequest {
  isOn: boolean;
  ahead: readonly string[];
}

/** Who works in each working copy, and who waits: agents take turns, as two that write would work against each other. */
export class WorkingCopyTurns {
  /** Those that work come first. */
  readonly #lines = new Map<string, Place[]>();

  /** Asks for a turn. It is on at once when nobody is in the way; `onStart` is only for one that had to wait. */
  ask(workingCopyId: string, request: TurnRequest): CopyTurn {
    const line = this.#lineOf(workingCopyId);
    const ahead = aheadOf(request, line);
    return this.#add(workingCopyId, { ...request, isOn: ahead.length === 0, ahead }, line.length);
  }

  /** Says that a turn has begun by itself, as when a command the agent left running ends: it cannot wait, so the others do. */
  enter(workingCopyId: string, request: TurnRequest): CopyTurn {
    const line = this.#lineOf(workingCopyId);
    const turn = this.#add(workingCopyId, { ...request, isOn: true, ahead: [] }, line.filter(({ isOn }) => isOn).length);
    this.#advance(workingCopyId);
    return turn;
  }

  #lineOf(workingCopyId: string): readonly Place[] {
    return this.#lines.get(workingCopyId) ?? [];
  }

  #add(workingCopyId: string, place: Place, index: number): CopyTurn {
    this.#lines.set(workingCopyId, this.#lineOf(workingCopyId).toSpliced(index, 0, place));
    return {
      get isOn() {
        return place.isOn;
      },
      get ahead() {
        return place.ahead;
      },
      leave: () => {
        this.#leave(workingCopyId, place);
      }
    };
  }

  #leave(workingCopyId: string, place: Place): void {
    const line = this.#lineOf(workingCopyId);
    if (!line.includes(place)) {
      return;
    }
    const rest = line.filter((other) => other !== place);
    if (rest.length === 0) {
      this.#lines.delete(workingCopyId);
    } else {
      this.#lines.set(workingCopyId, rest);
      this.#advance(workingCopyId);
    }
  }

  /** Starts those whose turn it is now, and tells the others who is still ahead. One that starts can leave at once. */
  #advance(workingCopyId: string): void {
    const places = this.#lineOf(workingCopyId);
    for (const place of places) {
      const line = this.#lineOf(workingCopyId);
      const index = line.indexOf(place);
      if (!place.isOn && index !== -1) {
        const before = place.ahead;
        place.ahead = aheadOf(place, line.slice(0, index));
        if (place.ahead.length === 0) {
          place.isOn = true;
          place.onStart();
        } else if (place.ahead.join() !== before.join()) {
          place.onWait(place.ahead);
        }
      }
    }
  }
}

/** Of those that came before, the threads in the way: all of them for one that writes, and those that write for one that reads. */
function aheadOf({ canWrite }: TurnRequest, before: readonly Place[]): string[] {
  return before.filter((place) => canWrite || place.canWrite).map(({ threadId }) => threadId);
}
