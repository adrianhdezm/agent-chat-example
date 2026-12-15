import type { ToolInput } from '@agent-chat/shared';

/** What the agent did, reduced to what a thread shows. A `result` ends its turn. */
export type AgentEvent =
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'tool_use'; readonly toolName: string; readonly toolInput: ToolInput }
  | { readonly type: 'result'; readonly success: boolean };

/** A running agent: messages go in through `send`, and `events` yields what it does until it is closed. */
export interface Agent {
  readonly events: AsyncIterable<AgentEvent>;
  send(content: string): void;
  close(): void;
}

export type StartAgent = () => Agent;
