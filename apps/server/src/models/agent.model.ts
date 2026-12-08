import type { ToolInput, ToolStatus } from '@agent-chat/shared';

export type EndedToolStatus = Exclude<ToolStatus, 'running'>;

/**
 * What the agent did, reduced to what a conversation shows. Its words come as a `text_start`, a `text_delta` for each piece, and a
 * `text` with the whole; a second `text_start` before the `text` means the model started over. A `tool_end` comes when the work itself ends, so for a background
 * command it can follow the `turn_end`, which carries the reason when the turn failed.
 */
export type AgentEvent =
  | { readonly type: 'text_start' }
  | { readonly type: 'text_delta'; readonly delta: string }
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'tool_start'; readonly toolUseId: string; readonly toolName: string; readonly toolInput: ToolInput }
  | { readonly type: 'tool_end'; readonly toolUseId: string; readonly status: EndedToolStatus; readonly output: string | null }
  | { readonly type: 'turn_end'; readonly sessionId: string; readonly error: string | null };

/** A running agent: messages go in through `send`, and `events` yields what it does until it is closed. */
export interface Agent {
  readonly events: AsyncIterable<AgentEvent>;
  send(content: string): void;
  /** Interrupts the turn and stops the background commands; the events that follow say when each has ended. */
  stop(): Promise<void>;
  close(): void;
}

/** Starts an agent, continuing the SDK session `resume` names when there is one. */
export type StartAgent = (options: { readonly resume: string | undefined }) => Agent;
