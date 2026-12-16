import { Codex, type Thread, type ThreadEvent, type ThreadOptions } from '@openai/codex-sdk';

import { AsyncQueue } from '../helpers/async-queue.helper.ts';
import { codexResumeDataSchema, createCodexEventReader } from '../helpers/codex-event.helper.ts';
import { NO_TOKENS } from '../helpers/token-usage.helper.ts';
import { logger } from '../logger.ts';
import type { AgentEvent, AgentHarness } from '../models/agent.model.ts';
import { AGENT_INSTRUCTIONS } from '../models/instructions.model.ts';

/** What `codex exec` says of a thread to resume that it no longer has, before it does anything else. The SDK has no way to ask first. */
const LOST_THREAD = 'no rollout found for thread id';

function threadOptionsIn(cwd: string): ThreadOptions {
  return {
    workingDirectory: cwd,
    // The workspace is no repository, and Codex refuses to work outside one unless told.
    skipGitRepoCheck: true,
    // Writes only in the workspace, and its commands stay offline; web search goes through Codex itself.
    sandboxMode: 'workspace-write',
    webSearchMode: 'live',
    // Nobody can answer a question about a command, as with Claude's `dontAsk`.
    approvalPolicy: 'never'
  };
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
  /** The `codex` to run in place of the one the SDK ships, as tests do. */
  readonly codexPath?: string;
}

/** The environment of the server, with `home` as the folder Codex keeps everything in. */
function environmentWith(home: string): Record<string, string> {
  const entries = Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined);
  return { ...Object.fromEntries(entries), CODEX_HOME: home };
}

/**
 * Runs Codex agents that work in `cwd`, in Codex's own sandbox. A session is a Codex thread, and continues one by its id: Codex keeps
 * what was said in `home`, under `sessions/`. That is a folder of the app's own, which must exist, rather than `~/.codex`: it keeps
 * the machine's own Codex settings, MCP servers, hooks and AGENTS.md out of the threads.
 */
export function createCodexHarness(cwd: string, home: string, { apiKey, codexPath }: CodexHarnessOptions = {}): AgentHarness {
  const codex = new Codex({
    env: environmentWith(home),
    config: {
      developer_instructions: AGENT_INSTRUCTIONS,
      // What `home` does not cover: the connectors and plugins of a ChatGPT account, and the skills in `~/.agents`.
      features: { apps: false, plugins: false },
      skills: { include_instructions: false }
    },
    ...(apiKey === undefined ? {} : { apiKey }),
    ...(codexPath === undefined ? {} : { codexPathOverride: codexPath })
  });
  return {
    id: 'codex',
    start({ resumeFrom }) {
      const resumed = codexResumeDataSchema.safeParse(resumeFrom?.data).data;
      let thread: Thread =
        resumed === undefined ? codex.startThread(threadOptionsIn(cwd)) : codex.resumeThread(resumed.threadId, threadOptionsIn(cwd));
      const read = createCodexEventReader(resumed);
      const prompts = new AsyncQueue<string>();
      let turn: AbortController | undefined;

      /** Codex's events for a message. One for a thread it has lost goes to a new thread, whose other id tells the reader. */
      async function* stream(content: string, signal: AbortSignal): AsyncGenerator<ThreadEvent, void> {
        try {
          const { events } = await thread.runStreamed(content, { signal });
          yield* events;
        } catch (err) {
          if (!(err instanceof Error && err.message.includes(LOST_THREAD))) {
            throw err;
          }
          thread = codex.startThread(threadOptionsIn(cwd));
          const { events } = await thread.runStreamed(content, { signal });
          yield* events;
        }
      }

      async function* run(): AsyncGenerator<AgentEvent, void> {
        for await (const content of prompts) {
          turn = new AbortController();
          const events = stream(content, turn.signal);
          yield* runTurn(events, turn.signal, read);
        }
      }

      return {
        events: run(),
        // Codex takes no message during a turn; the thread keeps them until the turn before has ended.
        prompt(content) {
          prompts.push(content);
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
