import type { ToolInput, TurnOutcome } from '@agent-chat/protocol';

/**
 * What the agent did, reduced to what a thread shows. A turn runs from `turn_started` to `turn_ended`; the agent can also start one
 * unasked, as when a command it left running ends. A reply comes as `text_delta` pieces, then whole as `text`.
 */
export type AgentEvent =
  | { readonly type: 'turn_started' }
  | { readonly type: 'text_delta'; readonly text: string }
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'tool_started'; readonly toolUseId: string; readonly toolName: string; readonly toolInput: ToolInput }
  | { readonly type: 'tool_finished'; readonly toolUseId: string; readonly isError: boolean }
  | {
      readonly type: 'turn_ended';
      readonly outcome: TurnOutcome;
      readonly durationMs: number;
      readonly inputTokens: number;
      /** The part of `inputTokens` that was read from the cache. */
      readonly cachedInputTokens: number;
      readonly outputTokens: number;
    };

/**
 * A running agent: messages go in through `send`, and `events` yields what it does until it is closed. One sent during a turn may
 * be answered within it, rather than in a turn of its own.
 */
export interface Agent {
  readonly events: AsyncIterable<AgentEvent>;
  send(content: string): void;
  /** Ends the current turn, with what it runs, as `stopped`. The agent stays up and knows what was said. */
  interrupt(): Promise<void>;
  close(): void;
}

export type StartAgent = () => Agent;
