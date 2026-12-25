import { z } from 'zod';

import type { CodexEvent, Thread, Turn } from '@cortex/codex-agent';
import { type TokenUsage, tokenUsageSchema } from '@cortex/protocol';

import { NO_TOKENS } from '../../harness.constants.ts';
import type { HarnessEvent } from '../../harness.interface.ts';
import { tokensSince } from '../../helpers/token-usage.helper.ts';
import { CodexItemReader } from './codex-item-reader.ts';
import { OUTCOME } from './codex.constants.ts';

/**
 * What a Codex session leaves to continue it: the id of its Codex thread, and the tokens the thread took so far, which Codex goes on
 * counting from. `lastTurnId` is where it was when its last turn ended, Codex's id of that turn: a later session can go back to there.
 * `skillsNote` is what the thread was told last of its agent's skills, when it was told of some: a later session tells it again only
 * when that has changed.
 */
export const codexResumeDataSchema = z.object({
  threadId: z.string().min(1),
  // One saved before the cache writes were counted has none: they are then all part of the next turn's, so that the thread's are right.
  tokensSoFar: tokenUsageSchema.extend({ cacheWriteInputTokens: tokenUsageSchema.shape.cacheWriteInputTokens.default(0) }),
  lastTurnId: z.string().min(1).optional(),
  skillsNote: z.string().min(1).optional()
});
export type CodexResumeData = z.infer<typeof codexResumeDataSchema>;

/**
 * Reads the events of one Codex session, across its turns, each reduced to what a thread shows of it. `resumed` is the thread the
 * session asked to continue: one with another id is a fork of it, which goes on from one of its turns with the tokens it had by then,
 * or has started in its place, as Codex no longer had it. Codex gives the tokens of the thread so far as it goes, and each turn is
 * given what it added, however it ended. `skillsNote` is what the session tells its thread of the agent's skills, which what
 * continues it says from then on.
 */
export class CodexEventReader {
  readonly #skillsNote: string;
  #threadId: string | undefined;
  #lastTurnId: string | undefined;
  #tokensSoFar: TokenUsage;
  #latestTotal: TokenUsage;
  #turnStartedAt = Date.now();
  #items = new CodexItemReader();
  /** The turns that are over. Codex still says when a command that one left running ends, which is part of no turn by then. */
  readonly #endedTurns = new Set<string>();

  constructor(resumed?: CodexResumeData, skillsNote = '') {
    this.#skillsNote = skillsNote;
    this.#threadId = resumed?.threadId;
    this.#lastTurnId = resumed?.lastTurnId;
    this.#tokensSoFar = resumed?.tokensSoFar ?? NO_TOKENS;
    this.#latestTotal = this.#tokensSoFar;
  }

  read(event: CodexEvent): HarnessEvent[] {
    switch (event.method) {
      case 'query/started':
        return this.#readThreadStarted(event.params.thread, event.params.resumeError !== null);
      case 'turn/started':
        this.#turnStartedAt = Date.now();
        // A stopped turn leaves items that never completed.
        this.#items = new CodexItemReader();
        return [{ type: 'turn_started' }];
      case 'item/started':
        return this.#endedTurns.has(event.params.turnId) ? [] : this.#items.started(event.params.item);
      case 'item/agentMessage/delta':
        return this.#endedTurns.has(event.params.turnId) ? [] : this.#items.delta(event.params.itemId, event.params.delta);
      case 'item/completed':
        return this.#endedTurns.has(event.params.turnId) ? [] : this.#items.completed(event.params.item);
      case 'thread/tokenUsage/updated': {
        // The tokens of the thread so far; the input counts the parts read from the cache and written to it too, as ours does.
        const { inputTokens, cachedInputTokens, cacheWriteInputTokens, outputTokens } = event.params.tokenUsage.total;
        this.#latestTotal = { inputTokens, cachedInputTokens, cacheWriteInputTokens, outputTokens };
        return [];
      }
      case 'turn/completed':
        this.#endedTurns.add(event.params.turn.id);
        this.#lastTurnId = event.params.turn.id;
        return this.#readTurnCompleted(event.params.turn);
      case 'error':
        // Codex says so each time it tries again; the last failure ends the turn, which says why.
        return event.params.willRetry ? [{ type: 'trouble', message: event.params.error.message }] : [];
      default:
        return [];
    }
  }

  #resumableFrom(id: string): HarnessEvent {
    const lastTurnId = this.#lastTurnId;
    const data = {
      threadId: id,
      tokensSoFar: this.#tokensSoFar,
      ...(lastTurnId === undefined ? {} : { lastTurnId }),
      ...(this.#skillsNote === '' ? {} : { skillsNote: this.#skillsNote })
    };
    return { type: 'session_resumable', state: { harness: 'codex', data } };
  }

  #readThreadStarted({ id, forkedFromId }: Pick<Thread, 'id' | 'forkedFromId'>, wasLost: boolean): HarnessEvent[] {
    if (id === this.#threadId && !wasLost) {
      return [];
    }
    // A fork of the thread to continue goes on where that one was, and counts from there; any other thread begins.
    const isFork = !wasLost && this.#threadId !== undefined && forkedFromId === this.#threadId;
    this.#threadId = id;
    if (!isFork) {
      this.#lastTurnId = undefined;
      this.#tokensSoFar = NO_TOKENS;
      this.#latestTotal = NO_TOKENS;
    }
    const resumable = this.#resumableFrom(id);
    return wasLost ? [{ type: 'session_reset' }, resumable] : [resumable];
  }

  /** Why a turn failed comes as the last thing said, as Claude gives it: so it is kept with the thread. */
  #readTurnCompleted({ status, error }: Turn): HarnessEvent[] {
    const tokens = tokensSince(this.#tokensSoFar, this.#latestTotal);
    this.#tokensSoFar = this.#latestTotal;
    const outcome = status === 'inProgress' ? 'completed' : OUTCOME[status];
    const reason: HarnessEvent[] =
      outcome === 'failed' && error && error.message.trim() !== '' ? [{ type: 'text', text: error.message }] : [];
    const resumable = this.#threadId === undefined ? [] : [this.#resumableFrom(this.#threadId)];
    const ended: HarnessEvent = {
      type: 'turn_ended',
      turn: { outcome, durationMs: Date.now() - this.#turnStartedAt, ...tokens }
    };
    return [...this.#items.unfinished(), ...reason, ...resumable, ended];
  }
}
