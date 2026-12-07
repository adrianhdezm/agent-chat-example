import { MessageQueue } from '../../src/agent/message-queue.ts';
import type { Agent, AgentEvent, StartAgent } from '../../src/models/agent.model.ts';

/** An agent the test drives: it records what it was sent and yields what the test emits. */
export class FakeAgent implements Agent {
  readonly sent: string[] = [];
  readonly resume: string | undefined;
  readonly #events = new MessageQueue<AgentEvent>();
  isClosed = false;
  stopCount = 0;

  constructor(resume: string | undefined) {
    this.resume = resume;
  }

  get events(): AsyncIterable<AgentEvent> {
    return this.#events;
  }

  send(content: string): void {
    this.sent.push(content);
  }

  stop(): Promise<void> {
    this.stopCount += 1;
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
    startAgent: ({ resume }) => {
      const agent = new FakeAgent(resume);
      agents.push(agent);
      return agent;
    }
  };
}
