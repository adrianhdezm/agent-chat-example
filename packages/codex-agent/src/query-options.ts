import type { CodexRpcError } from './codex-rpc-error.ts';
import type { CodexConfigObject } from './config.ts';
import type { ServerNotification } from './generated/ServerNotification.ts';
import type { AskForApproval } from './generated/v2/AskForApproval.ts';
import type { SandboxMode } from './generated/v2/SandboxMode.ts';
import type { Thread } from './generated/v2/Thread.ts';
import type { UserInput } from './generated/v2/UserInput.ts';

/** A message for Codex: text, or the app server's own inputs, such as images. */
export type QueryInput = string | readonly UserInput[];

export interface QueryOptions {
  /** The folder Codex works in. */
  readonly cwd: string;
  readonly model?: string;
  /** Instructions on top of Codex's own, as the developer's. */
  readonly developerInstructions?: string;
  /** `never` unless set: this client answers no approval request, and refuses any that comes. */
  readonly approvalPolicy?: AskForApproval;
  readonly sandbox?: SandboxMode;
  /** The id of a thread to continue rather than start one. */
  readonly resume?: string;
  /** Whether to start a new thread when the one to `resume` cannot be: otherwise the query fails with the error. */
  readonly startNewIfResumeFails?: (error: CodexRpcError) => boolean;
  /**
   * An OpenAI key. The app server reads none from its environment, unlike `codex exec`: it is given to the process alone, and
   * kept nowhere on disk, so a login saved in `CODEX_HOME` stays as it is.
   */
  readonly apiKey?: string;
  /** Settings as in `config.toml`, given as `-c` overrides. */
  readonly config?: CodexConfigObject;
  /** Overrides in `-c` form, `key=value` with a TOML value, given after `config`. */
  readonly configOverrides?: readonly string[];
  /** The whole environment of the process, which then has none of this one's. */
  readonly env?: Readonly<Record<string, string>>;
  /** A `codex` to run in place of the one `@openai/codex` installed, as tests do. */
  readonly codexPath?: string;
}

/** The first event of a query: the thread it runs, and why it is a new one when the one to resume could not be. */
export interface QueryStartedEvent {
  readonly method: 'query/started';
  readonly params: { readonly thread: Thread; readonly resumeError: CodexRpcError | null };
}

/** What a query yields: its start, then each notification of the app server, as Codex sends it. */
export type CodexEvent = QueryStartedEvent | ServerNotification;

/** What came of an interrupt. */
export interface Interrupted {
  /** Why commands of the turn could not be ended, one error for each: they may still run. */
  readonly commandErrors: readonly Error[];
}

/** A running Codex: what it does, as it does it, and ways to stop it. */
export interface Query extends AsyncGenerator<CodexEvent, void> {
  /**
   * Ends the turn under way, or the one whose start waits for an answer, as `interrupted`, with the commands it runs. The thread goes
   * on, as does a command that an earlier turn left running.
   */
  interrupt(): Promise<Interrupted>;
  /** Ends the process, mid-turn if need be. Codex keeps the thread, for a later query to resume. */
  close(): void;
}
