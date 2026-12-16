import type { HarnessId, TurnOutcome } from '@cortex/protocol';

import { AsyncQueue } from '../../src/helpers/async-queue.helper.ts';
import type { AgentEvent, AgentHarness, AgentProfile, AgentSession, HarnessChoice, ResumeState } from '../../src/models/agent.model.ts';

/** A session the test drives: it records what it continued and was sent, and yields what the test emits. */
export class FakeAgentSession implements AgentSession {
  readonly harness: HarnessId;
  readonly profile: AgentProfile;
  /** The folder it was started in. */
  readonly cwd: string;
  readonly resumedFrom: ResumeState | undefined;
  readonly sent: string[] = [];
  readonly #events = new AsyncQueue<AgentEvent>();
  interrupts = 0;
  isClosed = false;

  get events(): AsyncIterable<AgentEvent> {
    return this.#events;
  }

  constructor(harness: HarnessId, { profile, cwd, resumeFrom }: Parameters<AgentHarness['start']>[0]) {
    this.harness = harness;
    this.profile = profile;
    this.cwd = cwd;
    this.resumedFrom = resumeFrom;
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

/** A harness without its runtime, Claude's unless told, and the sessions it started, in order. */
export function fakeHarness(
  id: HarnessId = 'claude',
  agents: FakeAgentSession[] = []
): { agents: FakeAgentSession[]; harness: AgentHarness } {
  return {
    agents,
    harness: {
      id,
      start: (options) => {
        const agent = new FakeAgentSession(id, options);
        agents.push(agent);
        return agent;
      }
    }
  };
}

/** Claude and Codex without their runtimes, Claude for new threads, and the sessions either started, in order. */
export function fakeChoice(): { agents: FakeAgentSession[]; choice: HarnessChoice } {
  const { agents, harness: claude } = fakeHarness('claude');
  const { harness: codex } = fakeHarness('codex', agents);
  return {
    agents,
    choice: {
      harnesses: new Map([
        ['claude', claude],
        ['codex', codex]
      ]),
      defaultHarness: 'claude'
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
