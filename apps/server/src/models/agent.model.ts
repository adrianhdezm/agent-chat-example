import type { ToolInput, TurnOutcome } from '@agent-chat/protocol';

/** What the agent did, reduced to what a thread shows. `turn_ended` is the last event of a turn. */
export type AgentEvent =
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'tool_use'; readonly toolName: string; readonly toolInput: ToolInput }
  | { readonly type: 'turn_ended'; readonly outcome: TurnOutcome };

/** A running agent: messages go in through `send`, and `events` yields what it does until it is closed. */
export interface Agent {
  readonly events: AsyncIterable<AgentEvent>;
  send(content: string): void;
  /** Ends the current turn, with what it runs, as `stopped`. The agent stays up and knows what was said. */
  interrupt(): Promise<void>;
  close(): void;
}

export type StartAgent = () => Agent;
