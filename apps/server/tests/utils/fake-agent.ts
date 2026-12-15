import { MessageQueue } from '../../src/agent/message-queue.ts';
import type { Agent, AgentEvent, StartAgent } from '../../src/models/agent.model.ts';

/** An agent the test drives: it records what it was sent and yields what the test emits. */
export class FakeAgent implements Agent {
  readonly sent: string[] = [];
  readonly #events = new MessageQueue<AgentEvent>();
  isClosed = false;

  get events(): AsyncIterable<AgentEvent> {
    return this.#events;
  }

  send(content: string): void {
    this.sent.push(content);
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
