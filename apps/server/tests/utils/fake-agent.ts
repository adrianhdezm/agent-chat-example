import type { TurnOutcome } from '@agent-chat/protocol';

import { AsyncQueue } from '../../src/helpers/async-queue.helper.ts';
import type { Agent, AgentEvent, StartAgent } from '../../src/models/agent.model.ts';

/** An agent the test drives: it records what it was sent and yields what the test emits. */
export class FakeAgent implements Agent {
  readonly sent: string[] = [];
  readonly #events = new AsyncQueue<AgentEvent>();
  interrupts = 0;
  isClosed = false;

  get events(): AsyncIterable<AgentEvent> {
    return this.#events;
  }

  send(content: string): void {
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

/** A `StartAgent` and the agents it started, in order. */
export function fakeStarter(): { agents: FakeAgent[]; startAgent: StartAgent } {
  const agents: FakeAgent[] = [];
  return {
    agents,
    startAgent: () => {
      const agent = new FakeAgent();
      agents.push(agent);
      return agent;
    }
  };
}

/** The last event of a turn that took a second and cost a cent, with no message waiting after it unless the test says so. */
export function turnEnded(outcome: TurnOutcome = 'completed', isNextTurnQueued = false): AgentEvent {
  return { type: 'turn_ended', outcome, durationMs: 1000, costUsd: 0.01, isNextTurnQueued };
}
