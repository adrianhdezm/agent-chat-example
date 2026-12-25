import type { Effort, HarnessId, HarnessStatus, ModelId, SkillInvoker, ToolInput, Turn } from '@cortex/protocol';

/** A value that comes back the same from JSON. */
export type JsonValue = string | number | boolean | null | readonly JsonValue[] | { readonly [key: string]: JsonValue };

/** What a harness needs to continue a session. Opaque to everything else, and kept on the server: it never goes to a client. */
export interface ResumeState {
  readonly harness: HarnessId;
  readonly data: JsonValue;
}

/**
 * What the agent did, reduced to what a thread shows. A turn runs from `turn_started` to `turn_ended`; the agent can also start one
 * unasked, as when a command it left running ends. A reply comes as `text_delta` pieces, then whole as `text`. `trouble` is what holds
 * the agent up in a turn, as a connection it has lost, and does not end it.
 *
 * `session_resumable` gives the state to keep as soon as the harness knows it, and again when it changes: a crash would skip any
 * hook at the end. The one a turn ends with also says where the session is by then, for a later session to go back to.
 * `session_reset` says the saved session could not be continued, so this one starts without what was said.
 */
export type HarnessEvent =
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
  | { readonly type: 'trouble'; readonly message: string }
  | { readonly type: 'turn_ended'; readonly turn: Turn };

/**
 * A running agent: messages go in through `prompt`, and `events` yields what it does, across turns, until it is closed. One sent
 * during a turn is for that turn: the agent reads it once the tool call under way has ended, and answers it within the turn. With no
 * tool call under way the harnesses differ, Claude keeps it for a turn of its own and Codex leaves the reply it is writing, so the
 * thread machine gives one only while there is.
 */
export interface HarnessSession {
  readonly events: AsyncIterable<HarnessEvent>;
  prompt(content: string): void;
  /**
   * Ends the turn under way, with what it runs, also in the background, as `stopped`. What an earlier turn left running goes on.
   * The session stays up and knows what was said. Only for a turn that has begun: one that was asked for and has not, a session may
   * run all the same. `harness.actor.ts` holds such a stop back.
   */
  interrupt(): Promise<void>;
  /**
   * Ends the session; what was said stays with the harness, for a later session to continue. Settles once the agent's process has
   * ended, as far as its SDK says: the server waits for that before it stops.
   */
  close(): Promise<void>;
}

/** A skill an agent has: which one, at which version, what it is called, what tells the agent when to use it, and who can start it. */
export interface AgentSkill {
  readonly id: string;
  readonly version: number;
  readonly name: string;
  readonly description: string;
  readonly invocableBy: SkillInvoker;
}

/** An MCP server an agent has. A session that knew it by another name, or at another address, does not know its tools. */
export interface AgentMcpServer {
  readonly id: string;
  /** What the agent's tools of it are named with. */
  readonly name: string;
  /** Where it is, as the library has it. A harness is not to go there: `McpAccess` says where it asks. */
  readonly url: string;
}

/** What a session reaches the MCP servers of its agent with: addresses on this server, which has the tokens, and never the real ones. */
export interface McpAccess {
  /** Says which session asks. A harness keeps it off every command line, and out of the environment of the agent's commands. */
  readonly pass: string;
  readonly servers: readonly { readonly name: string; readonly url: string }[];
}

/** Lets a session of a thread reach MCP servers, until it closes what this gives. */
export type OpenMcpAccess = (threadId: string, servers: readonly AgentMcpServer[]) => McpAccess & { readonly close: () => void };

/** What makes one agent of a harness differ from another. */
export interface AgentProfile {
  /** By name, also for an agent that names none: which one that is can change, and the harness is not to know. */
  readonly model: ModelId;
  /** The effort asked of the model; null for the model's own. A harness gives its SDK what `effortOn` says for the model it runs. */
  readonly effort: Effort | null;
  readonly instructions: string;
  /** The skills it has, which a session reads from its `skillsFolder`. */
  readonly skills: readonly AgentSkill[];
  /** The MCP servers it has, which a session reaches with its `McpAccess`. */
  readonly mcpServers: readonly AgentMcpServer[];
}

/** What came of trying the login of a harness. */
export type LoginCheck = Extract<HarnessStatus, 'ready' | 'unverified' | 'refused'>;

/** An agent runtime, such as Claude through its Agent SDK, that runs the sessions of threads. */
export interface Harness {
  readonly id: HarnessId;
  /** The folder it keeps its files in, and its login when that is not a key. */
  readonly home: string;
  /** Whether it has a login, good or not. It can get one, or lose it, at any time, and is asked often. */
  hasCredentials(): boolean;
  /** Tries the login it has, at no cost. One that cannot be tried before the signal is `unverified`. */
  checkLogin(signal: AbortSignal): Promise<LoginCheck>;
  /**
   * Starts a session of the agent that `profile` makes, which continues `resumeFrom` when the harness still has it. `cwd` is the only
   * folder it can change, besides the temporary ones.
   *
   * `skillsFolder` has the skills of the profile, each in `skills/<name>/` with its `SKILL.md`, as an Agent Skill is laid out. The
   * harness has its SDK read them from there, and tells the agent of them as that SDK does. There is none for an agent without skills.
   *
   * `mcp` has the MCP servers of the profile, whose tools run unasked, as all others do. There is none for an agent without any. One
   * that cannot be reached, now or later, fails no turn.
   *
   * With `rewindTo`, a state the session to continue gave at an earlier time, the new session goes on from where that one was then,
   * and knows nothing of what came after. One that cannot go back there says `session_reset`, and starts without what was said.
   */
  start(options: {
    readonly profile: AgentProfile;
    readonly cwd: string;
    readonly skillsFolder?: string | undefined;
    readonly mcp?: McpAccess | undefined;
    readonly resumeFrom?: ResumeState;
    readonly rewindTo?: ResumeState;
  }): HarnessSession;
}

/** What a session is started with: all of it plain data. */
export interface SessionStart {
  readonly threadId: string;
  readonly harnessId: HarnessId;
  readonly profile: AgentProfile;
  readonly cwd: string;
  readonly skillsFolder?: string | undefined;
  readonly resumeFrom?: ResumeState;
  readonly rewindTo?: ResumeState;
}

/** What a harness says of itself, besides what its agent does. */
export type HarnessFailure = { readonly type: 'harness_failed'; readonly message: string } | { readonly type: 'interrupt_failed' };
