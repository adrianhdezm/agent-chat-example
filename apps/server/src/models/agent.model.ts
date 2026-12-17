import type { HarnessId, ToolInput, Turn } from '@cortex/protocol';

/** A value that comes back the same from JSON. */
export type JsonValue = string | number | boolean | null | readonly JsonValue[] | { readonly [key: string]: JsonValue };

/** What a harness needs to continue a session. Opaque to everything else, and kept on the server: it never goes to a client. */
export interface ResumeState {
  readonly harness: HarnessId;
  readonly data: JsonValue;
}

/**
 * What the agent did, reduced to what a thread shows. A turn runs from `turn_started` to `turn_ended`; the agent can also start one
 * unasked, as when a command it left running ends. A reply comes as `text_delta` pieces, then whole as `text`.
 *
 * `session_resumable` gives the state to keep as soon as the harness knows it, and again when it changes: a crash would skip any
 * hook at the end. `session_reset` says the saved session could not be continued, so this one starts without what was said.
 */
export type AgentEvent =
  | { readonly type: 'session_resumable'; readonly state: ResumeState }
  | { readonly type: 'session_reset' }
  | { readonly type: 'turn_started' }
  | { readonly type: 'text_delta'; readonly text: string }
  | { readonly type: 'text'; readonly text: string }
  | {
      readonly type: 'tool_started';
      readonly toolUseId: string;
      /** Its common name where it has one, else the harness's own: as the protocol's `tool_started` has it. */
      readonly toolName: string;
      readonly nativeToolName: string;
      readonly toolInput: ToolInput;
    }
  | { readonly type: 'tool_finished'; readonly toolUseId: string; readonly isError: boolean }
  | { readonly type: 'turn_ended'; readonly turn: Turn };

/**
 * A running agent: messages go in through `prompt`, and `events` yields what it does, across turns, until it is closed. One sent
 * during a turn may be answered within it, rather than in a turn of its own.
 */
export interface AgentSession {
  readonly events: AsyncIterable<AgentEvent>;
  prompt(content: string): void;
  /** Ends the current turn, with what it runs, as `stopped`. The session stays up and knows what was said. */
  interrupt(): Promise<void>;
  /** Ends the session; what was said stays with the harness, for a later session to continue. */
  close(): void;
}

/** The harnesses this server can run, as it has their credentials, and the one whose built-in agent a new thread is with. */
export interface HarnessChoice {
  readonly harnesses: ReadonlyMap<HarnessId, AgentHarness>;
  readonly defaultHarness: HarnessId;
}

/** What makes one agent of a harness differ from another. */
export interface AgentProfile {
  /** As the harness names it; null for the harness's default. */
  readonly model: string | null;
  readonly instructions: string;
  /** Whether it can change the files it works on. One that cannot starts in a folder of its own, for notes. */
  readonly canWrite: boolean;
}

/** Where a session works. */
export interface Place {
  /** The only folder it can change, besides the temporary ones. */
  readonly cwd: string;
  /** Where the files are that it works on: the same folder, unless it can only read them. */
  readonly files: string;
  /** What its commands have in their environment, besides what they get from the machine. */
  readonly variables: Readonly<Record<string, string>>;
  /** What its commands can reach, as `example.com` or `*.example.com`; nothing when there are none, and never this machine. */
  readonly websites: readonly string[];
}

/** An agent runtime, such as Claude through its Agent SDK, that runs the sessions of threads. */
export interface AgentHarness {
  readonly id: HarnessId;
  /** Starts a session of the agent that `profile` makes, which continues `resumeFrom` when the harness still has it. */
  start(options: { readonly profile: AgentProfile; readonly place: Place; readonly resumeFrom?: ResumeState }): AgentSession;
}
