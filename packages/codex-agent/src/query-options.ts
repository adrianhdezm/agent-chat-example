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
  /**
   * The id of a turn of the thread to `resume`, where it is to go on from, as the Claude Agent SDK's with `forkSession`: the query
   * runs a fork of the thread that ends with that turn, through `thread/fork`. The fork has an id of its own and the ids of its
   * turns, and the thread it was taken from stays whole.
   */
  readonly resumeSessionAt?: string;
  /** Why a thread to `resume` that cannot be is replaced by a new one; for any other reason, the query fails with the error. */
  readonly startNewIfResumeFails?: readonly ResumeFailure[];
  /**
   * An OpenAI key. The app server reads none from its environment, unlike `codex exec`: it is given to the process alone, and
   * kept nowhere on disk, so a login saved in `CODEX_HOME` stays as it is.
   */
  readonly apiKey?: string;
  /**
   * Folders of skills, each skill in a folder of its own with its `SKILL.md`, besides those Codex looks in itself. A message can
   * then name one of them, as `$name`, and Codex gives its model what the skill says.
   */
  readonly skillRoots?: readonly string[];
  /**
   * What to tell the thread as its developer once it is open, before any message: one text for a thread that is started, which is
   * also one started in place of a thread that could not be resumed, and one for a thread that is resumed. `developerInstructions`
   * are a thread's from when it starts, and Codex takes no others when it resumes one: this is for what has changed since.
   */
  readonly developerNotes?: { readonly started?: string; readonly resumed?: string };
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
   * Ends the turn under way as `interrupted`, with the commands it runs. The thread goes on, as does a command that an earlier turn
   * left running. As the Claude Agent SDK's, it ends only a turn that has begun, which is from its `turn/started` on: without one, it
   * does nothing, and a later message is answered.
   */
  interrupt(): Promise<Interrupted>;
  /**
   * Ends the process, mid-turn if need be, and settles once it has ended: until then Codex can still write to the folder it works in.
   * Codex keeps the thread, for a later query to resume.
   */
  close(): Promise<void>;
}
