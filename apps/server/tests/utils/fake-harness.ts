import type { HarnessId, TurnOutcome } from '@cortex/protocol';

import type {
  AgentProfile,
  Harness,
  HarnessEvent,
  HarnessSession,
  LoginCheck,
  McpAccess,
  OpenMcpAccess,
  ResumeState
} from '../../src/harness/harness.interface.ts';
import { HarnessService } from '../../src/harness/harness.service.ts';
import type { DbClient } from '../../src/platform/database/client.ts';
import { AsyncQueue } from '../../src/platform/lib/async-queue.ts';

/** The model of an agent that names none, on each harness of the tests. */
export const DEFAULT_MODELS = { claude: 'claude-opus-5-5', codex: 'gpt-6.1-sol' } as const;

/** A session the test drives: it records what it continued, where it went back to and what it was sent, and yields what the test emits. */
export class FakeHarnessSession implements HarnessSession {
  readonly harness: HarnessId;
  readonly profile: AgentProfile;
  readonly cwd: string;
  readonly skillsFolder: string | undefined;
  /** What it reaches the MCP servers of its agent with. */
  readonly mcp: McpAccess | undefined;
  readonly resumedFrom: ResumeState | undefined;
  readonly rewoundTo: ResumeState | undefined;
  readonly sent: string[] = [];
  readonly #events = new AsyncQueue<HarnessEvent>();
  interrupts = 0;
  isClosed = false;

  get events(): AsyncIterable<HarnessEvent> {
    return this.#events;
  }

  constructor(harness: HarnessId, { profile, cwd, skillsFolder, mcp, resumeFrom, rewindTo }: Parameters<Harness['start']>[0]) {
    this.harness = harness;
    this.profile = profile;
    this.cwd = cwd;
    this.skillsFolder = skillsFolder;
    this.mcp = mcp;
    this.resumedFrom = resumeFrom;
    this.rewoundTo = rewindTo;
  }

  prompt(content: string): void {
    this.sent.push(content);
  }

  /** Only counted: the test emits the `turn_ended` that follows. */
  interrupt(): Promise<void> {
    this.interrupts += 1;
    return Promise.resolve();
  }

  emit(...events: HarnessEvent[]): void {
    for (const event of events) {
      this.#events.push(event);
    }
  }

  /** What `close` settles with: a test can hold it, as a process that takes time to end. */
  closing: Promise<void> = Promise.resolve();

  close(): Promise<void> {
    this.isClosed = true;
    this.#events.close();
    return this.closing;
  }
}

/** How the login of a fake harness is: a test can change it, as someone who logs in or out does. */
export interface FakeLogin {
  hasCredentials: boolean;
  check: LoginCheck;
  /** How often it was tried. */
  checks: number;
}

/** A harness without its runtime, Claude's unless told, the sessions it started, in order, and its login, which works. */
export function fakeHarness(
  id: HarnessId = 'claude',
  agents: FakeHarnessSession[] = []
): { agents: FakeHarnessSession[]; harness: Harness; login: FakeLogin } {
  const login: FakeLogin = { hasCredentials: true, check: 'ready', checks: 0 };
  return {
    agents,
    login,
    harness: {
      id,
      home: `/data/${id}`,
      hasCredentials: () => login.hasCredentials,
      checkLogin: () => {
        login.checks += 1;
        return Promise.resolve(login.check);
      },
      start: (options) => {
        const agent = new FakeHarnessSession(id, options);
        agents.push(agent);
        return agent;
      }
    }
  };
}

/** For a test whose sessions ask nothing of an MCP server. */
export const noMcpAccess: OpenMcpAccess = (_threadId, servers) => ({
  pass: 'a-pass',
  servers: servers.map(({ id, name }) => ({ name, url: `http://127.0.0.1/mcp/${id}` })),
  close: () => undefined
});

/** Claude and Codex without their runtimes, Claude for new threads, and the sessions either started, in order. */
export function fakeHarnesses(
  db: DbClient,
  openMcpAccess: OpenMcpAccess = noMcpAccess
): { agents: FakeHarnessSession[]; harnesses: HarnessService; logins: Record<HarnessId, FakeLogin> } {
  const { agents, harness: claude, login: claudeLogin } = fakeHarness('claude');
  const { harness: codex, login: codexLogin } = fakeHarness('codex', agents);
  return {
    agents,
    logins: { claude: claudeLogin, codex: codexLogin },
    harnesses: new HarnessService(
      db,
      {
        harnesses: new Map([
          ['claude', claude],
          ['codex', codex]
        ]),
        defaultHarness: 'claude',
        defaultModels: DEFAULT_MODELS
      },
      openMcpAccess
    )
  };
}

/** What a session says to save, as Claude's says it, with where it is by then when the test says. */
export function sessionResumable(sessionId: string, lastMessageId?: string): HarnessEvent {
  return {
    type: 'session_resumable',
    state: { harness: 'claude', data: lastMessageId === undefined ? { sessionId } : { sessionId, lastMessageId } }
  };
}

/** The last event of a turn that took a second, read 1200 tokens, 900 of them cached, and wrote 30. */
export function turnEnded(outcome: TurnOutcome = 'completed'): HarnessEvent {
  return {
    type: 'turn_ended',
    turn: { outcome, durationMs: 1000, inputTokens: 1200, cachedInputTokens: 900, cacheWriteInputTokens: 200, outputTokens: 30 }
  };
}
