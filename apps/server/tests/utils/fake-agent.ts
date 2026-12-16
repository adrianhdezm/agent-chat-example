import type { TurnOutcome } from '@agent-chat/protocol';

import { AsyncQueue } from '../../src/helpers/async-queue.helper.ts';
import type { AgentEvent, AgentHarness, AgentSession, ResumeState } from '../../src/models/agent.model.ts';

/** A session the test drives: it records what it continued and was sent, and yields what the test emits. */
export class FakeAgentSession implements AgentSession {
  readonly resumedFrom: ResumeState | undefined;
  readonly sent: string[] = [];
  readonly #events = new AsyncQueue<AgentEvent>();
  interrupts = 0;
  isClosed = false;

  get events(): AsyncIterable<AgentEvent> {
    return this.#events;
  }

  constructor(resumedFrom?: ResumeState) {
    this.resumedFrom = resumedFrom;
  }

  prompt(content: string): void {
    this.sent.push(content);
  }

  /** Only counted: the test emits the `turn_ended` that follows. */
  interrupt(): Promise<void> {
    this.interrupts += 1;
    return Promise.resolve();
  }

  emit(...events: AgentEvent[]): void {
    for (const event of events) {
      this.#events.push(event);
    }
  }

  close(): void {
    this.isClosed = true;
    this.#events.close();
  }
}

/** A Claude harness without Claude, and the sessions it started, in order. */
export function fakeHarness(): { agents: FakeAgentSession[]; harness: AgentHarness } {
  const agents: FakeAgentSession[] = [];
  return {
    agents,
    harness: {
      id: 'claude',
      start: ({ resumeFrom }) => {
        const agent = new FakeAgentSession(resumeFrom);
        agents.push(agent);
        return agent;
      }
    }
  };
}

/** What a session says to save, as Claude's says it. */
export function sessionResumable(sessionId: string): AgentEvent {
  return { type: 'session_resumable', state: { harness: 'claude', data: { sessionId } } };
}

/** The last event of a turn that took a second, read 1200 tokens, 900 of them cached, and wrote 30. */
export function turnEnded(outcome: TurnOutcome = 'completed'): AgentEvent {
  return { type: 'turn_ended', turn: { outcome, durationMs: 1000, inputTokens: 1200, cachedInputTokens: 900, outputTokens: 30 } };
}
