import { Codex, type Thread, type ThreadEvent, type ThreadOptions } from '@openai/codex-sdk';

import { AsyncQueue } from '../helpers/async-queue.helper.ts';
import { codexResumeDataSchema, createCodexEventReader } from '../helpers/codex-event.helper.ts';
import { codexPermissions } from '../helpers/codex-permissions.helper.ts';
import { SANDBOX_VARIABLES } from '../helpers/command-variables.helper.ts';
import { environmentWithoutKeys } from '../helpers/run-command.helper.ts';
import { NO_TOKENS } from '../helpers/token-usage.helper.ts';
import { logger } from '../logger.ts';
import type { AgentEvent, AgentHarness, AgentProfile, Place } from '../models/agent.model.ts';
import { CREDENTIAL_VARIABLES } from '../models/credentials.model.ts';

/** What `codex exec` says of a thread to resume that it no longer has, before it does anything else. The SDK has no way to ask first. */
const LOST_THREAD = 'no rollout found for thread id';

function threadOptionsIn(cwd: string, { model }: AgentProfile): ThreadOptions {
  return {
    ...(model === null ? {} : { model }),
    workingDirectory: cwd,
    // The workspace need not be a repository, and Codex refuses to work outside one unless told.
    skipGitRepoCheck: true,
    // Through Codex itself, not its sandbox.
    webSearchMode: 'live',
    // Nobody can answer a question about a command, as with Claude's `dontAsk`.
    approvalPolicy: 'never'
  };
}

/**
 * Codex's events for a message, from a `codex exec` of its own. `signal` stops it once it has begun, not sooner: the SDK leaves the
 * error of a process that ends while it is given the message to nobody, which would end the server.
 */
async function* streamTurn(thread: Thread, content: string, signal: AbortSignal): AsyncGenerator<ThreadEvent, void> {
  // It can have been stopped while it waited for the process before it to end.
  signal.throwIfAborted();
  const running = new AbortController();
  const stop = (): void => {
    running.abort();
  };
  const { events } = await thread.runStreamed(content, { signal: running.signal });
  let hasBegun = false;
  try {
    for await (const event of events) {
      if (!hasBegun) {
        hasBegun = true;
        signal.addEventListener('abort', stop, { once: true });
        if (signal.aborted) {
          stop();
        }
      }
      yield event;
    }
  } finally {
    signal.removeEventListener('abort', stop);
  }
}

/**
 * One turn: Codex runs each as a `codex exec` of its own, which `signal` stops. A turn that ends without saying how, killed or
 * failed to start, ends here.
 */
async function* runTurn(
  events: AsyncIterable<ThreadEvent>,
  signal: AbortSignal,
  read: ReturnType<typeof createCodexEventReader>
): AsyncGenerator<AgentEvent, void> {
  const startedAt = Date.now();
  let hasEnded = false;
  try {
    for await (const event of events) {
      const agentEvents = read(event);
      for (const agentEvent of agentEvents) {
        hasEnded ||= agentEvent.type === 'turn_ended';
        yield agentEvent;
      }
    }
  } catch (err) {
    if (!signal.aborted) {
      // Its own words are for the log: they carry the process's raw stderr.
      logger.warn({ err }, 'codex turn failed');
    }
  }
  if (!hasEnded) {
    const outcome = signal.aborted ? 'stopped' : 'failed';
    yield { type: 'turn_ended', turn: { outcome, durationMs: Date.now() - startedAt, ...NO_TOKENS } };
  }
}

export interface CodexHarnessOptions {
  /** An OpenAI key, which `codex exec` reads only as `CODEX_API_KEY`; without one it uses what `codex login` kept in its home. */
  readonly apiKey?: string;
  /** What commands cannot read. */
  readonly privatePaths?: readonly string[];
  /** The `codex` to run in place of the one the SDK ships, as tests do. */
  readonly codexPath?: string;
}

/** What Codex runs with: what the server has without its keys, the variables, and `home` as the folder Codex keeps everything in. The SDK adds Codex's key. */
function environmentWith(home: string, variables: Place['variables']): Record<string, string> {
  return { ...environmentWithoutKeys(), ...variables, ...SANDBOX_VARIABLES, CODEX_HOME: home };
}

/**
 * Runs Codex agents, each in a folder of its own and in Codex's own sandbox. A session is a Codex thread, and continues one by its id: Codex keeps
 * what was said in `home`, under `sessions/`. It must exist, and is a folder of the app's own rather than `~/.codex`: that keeps
 * the machine's own Codex settings, MCP servers, hooks and AGENTS.md out of the threads.
 */
export function createCodexHarness(home: string, { apiKey, codexPath, privatePaths = [] }: CodexHarnessOptions = {}): AgentHarness {
  const createCodex = ({ instructions }: AgentProfile, { variables, websites }: Place): Codex =>
    new Codex({
      env: environmentWith(home, variables),
      config: {
        developer_instructions: instructions,
        // Codex has its own key in its environment, which its commands would get too.
        shell_environment_policy: { exclude: [...CREDENTIAL_VARIABLES] },
        // What `home` does not cover: the connectors and plugins of a ChatGPT account, and the skills in `~/.agents`.
        features: { apps: false, plugins: false },
        skills: { include_instructions: false }
      },
      configOverrides: codexPermissions(websites, privatePaths),
      ...(apiKey === undefined ? {} : { apiKey }),
      ...(codexPath === undefined ? {} : { codexPathOverride: codexPath })
    });
  return {
    id: 'codex',
    start({ profile, place, resumeFrom }) {
      const codex = createCodex(profile, place);
      const threadOptions = threadOptionsIn(place.cwd, profile);
      const resumed = codexResumeDataSchema.safeParse(resumeFrom?.data).data;
      let thread: Thread = resumed === undefined ? codex.startThread(threadOptions) : codex.resumeThread(resumed.threadId, threadOptions);
      const read = createCodexEventReader(resumed);
      const prompts = new AsyncQueue<{ readonly content: string; readonly signal: AbortSignal }>();
      /** Of the last message: its turn begins only once the process of the one before has ended, but can be stopped from the start. */
      let turn: AbortController | undefined;

      /** Codex's events for a message. One for a thread it has lost goes to a new thread, whose other id tells the reader. */
      async function* stream(content: string, signal: AbortSignal): AsyncGenerator<ThreadEvent, void> {
        try {
          yield* streamTurn(thread, content, signal);
        } catch (err) {
          if (!(err instanceof Error && err.message.includes(LOST_THREAD))) {
            throw err;
          }
          thread = codex.startThread(threadOptions);
          yield* streamTurn(thread, content, signal);
        }
      }

      async function* run(): AsyncGenerator<AgentEvent, void> {
        for await (const { content, signal } of prompts) {
          const events = stream(content, signal);
          yield* runTurn(events, signal, read);
        }
      }

      return {
        events: run(),
        // Codex takes no message during a turn; the thread keeps them until the turn before has ended.
        prompt(content) {
          turn = new AbortController();
          prompts.push({ content, signal: turn.signal });
        },
        interrupt() {
          turn?.abort();
          return Promise.resolve();
        },
        close() {
          prompts.close();
          turn?.abort();
        }
      };
    }
  };
}
