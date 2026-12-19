import type { CodexRpcError } from './codex-rpc-error.ts';
import type { CodexConfigObject } from './config.ts';
import type { CodexGateway } from './gateway.ts';
import type { ServerNotification } from './generated/ServerNotification.ts';
import type { AskForApproval } from './generated/v2/AskForApproval.ts';
import type { SandboxMode } from './generated/v2/SandboxMode.ts';
import type { Thread } from './generated/v2/Thread.ts';
import type { UserInput } from './generated/v2/UserInput.ts';
import type { CodexPermissions } from './permissions.ts';
import type { ResumeFailure } from './resume-failure.ts';

/** A message for Codex: text, or the app server's own inputs, such as images. */
export type QueryInput = string | readonly UserInput[];

export interface QueryOptions {
  /** The folder Codex works in. */
  readonly cwd: string;
  readonly model?: string;
  /** Where Codex reaches the model, with `apiKey`, which it needs then; without one, at OpenAI. */
  readonly gateway?: CodexGateway;
  /** Instructions on top of Codex's own, as the developer's. */
  readonly developerInstructions?: string;
  /** `never` unless set: this client answers no approval request, and refuses any that comes. */
  readonly approvalPolicy?: AskForApproval;
  /** One of Codex's own sandboxes, when `permissions` says nothing. */
  readonly sandbox?: SandboxMode;
  /** What commands can do: they write in `cwd` and the temporary folders only, and have no network. */
  readonly permissions?: CodexPermissions;
  /** The id of a thread to continue rather than start one. */
  readonly resume?: string;
  /** Why a thread to `resume` that cannot be is replaced by a new one; for any other reason, the query fails with the error. */
  readonly startNewIfResumeFails?: readonly ResumeFailure[];
  /**
   * An OpenAI key. The app server reads none from its environment, unlike `codex exec`: it is given to the process alone, and
   * kept nowhere on disk, so a login saved in `CODEX_HOME` stays as it is.
   */
  readonly apiKey?: string;
  /** Settings as in `config.toml`, given as `-c` overrides. */
  readonly config?: CodexConfigObject;
  /** The whole environment of the process, which then has none of this one's. */
  readonly env?: Readonly<Record<string, string>>;
  /** A `codex` to run in place of the one `@openai/codex` installed, as tests do. */
  readonly codexPath?: string;
}

/** The first event of a query: the thread it runs, and why it is a new one when the one to resume could not be. */
export interface QueryStartedEvent {
  readonly method: 'query/started';
  readonly params: {
    readonly thread: Thread;
    readonly resumeError: CodexRpcError | null;
    readonly resumeFailure: ResumeFailure | null;
  };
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
   * Ends the turn under way as `interrupted`, with the commands it runs. The turn of a message that was given and has not begun is ended
   * as soon as it does, also while Codex starts; it settles then. The thread goes on, as does a command that an earlier turn left
   * running. Without a turn to end, it does nothing, and a later message is answered.
   */
  interrupt(): Promise<Interrupted>;
  /**
   * Ends the process, mid-turn if need be, and settles once it has ended: until then Codex can still write to the folder it works in.
   * Codex keeps the thread, for a later query to resume.
   */
  close(): Promise<void>;
}
