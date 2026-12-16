import type { ToolInput, TurnOutcome } from '@agent-chat/shared';

/** What the agent did, reduced to what a thread shows. A `result` ends its turn. */
export type AgentEvent =
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'tool_use'; readonly toolName: string; readonly toolInput: ToolInput }
  | { readonly type: 'result'; readonly outcome: TurnOutcome };

/** A running agent: messages go in through `send`, and `events` yields what it does until it is closed. */
export interface Agent {
  readonly events: AsyncIterable<AgentEvent>;
  send(content: string): void;
  /** Ends the current turn, with what it runs, in a `stopped` result. The agent stays up and knows what was said. */
  interrupt(): Promise<void>;
  close(): void;
}

export type StartAgent = () => Agent;
