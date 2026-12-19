import { type CodexConfigObject, type Query, type QueryOptions, type ResumeFailure, query } from '@cortex/codex-agent';

import { AsyncQueue } from '../helpers/async-queue.helper.ts';
import { type CodexResumeData, codexResumeDataSchema, createCodexEventReader } from '../helpers/codex-event.helper.ts';
import { SANDBOX_VARIABLES, environmentWithoutKeys } from '../helpers/command-variables.helper.ts';
import { logger } from '../logger.ts';
import type { AgentEvent, AgentHarness, AgentSession } from '../models/agent.model.ts';
import { CREDENTIAL_VARIABLES } from '../models/credentials.model.ts';

export { type CodexGateway, hasCredentials as hasCodexCredentials } from '@cortex/codex-agent';

/** For an agent that names none, when `.env` does not either. */
const MODEL = 'gpt-6.1-sol';

/**
 * Why a thread cannot be resumed and goes on in a new one: Codex no longer has it, it is from before the gateway was set or after it
 * was removed, or its gateway is set no longer. Anything else ends the session.
 */
const START_NEW_IF_RESUME_FAILS: readonly ResumeFailure[] = ['threadNotFound', 'providerChanged', 'providerGone'];

/** What Codex logs in with and where, and the `codex` to run in place of the one `@openai/codex` installed, as tests do. */
export interface CodexHarnessOptions extends Pick<QueryOptions, 'apiKey' | 'gateway' | 'codexPath'> {
  /** The model of an agent that names none. */
  readonly defaultModel?: string | undefined;
  /** What commands cannot read. */
  readonly privatePaths?: readonly string[];
}

/** What Codex runs with: what the server has without its keys, and `home` as the folder Codex keeps everything in. */
function environmentWith(home: string): Record<string, string> {
  return { ...environmentWithoutKeys(), ...SANDBOX_VARIABLES, CODEX_HOME: home };
}

/** Settings the app gives every thread, on top of those of its sandbox. */
const CONFIG: CodexConfigObject = {
  // Through Codex itself, not its sandbox.
  web_search: 'live',
  // Codex has its own key in its environment when it is given one there, which its commands would get too.
  shell_environment_policy: { exclude: [...CREDENTIAL_VARIABLES] },
  // What `home` does not cover: the connectors and plugins of a ChatGPT account, and the skills in `~/.agents`.
  features: { apps: false, plugins: false },
  skills: { include_instructions: false }
};

/** The session of a query: its events as the thread shows them, and its messages, which wait in the query while a turn is under way. */
function sessionOf(running: Query, prompts: AsyncQueue<string>, resumed: CodexResumeData | undefined): AgentSession {
  async function* run(): AsyncGenerator<AgentEvent, void> {
    const read = createCodexEventReader(resumed);
    for await (const event of running) {
      // Such as a sandbox it runs without what it needs, which would otherwise go unsaid.
      if (event.method === 'configWarning') {
        logger.warn({ summary: event.params.summary, details: event.params.details }, 'codex config warning');
      }
      yield* read(event);
    }
  }

  return {
    events: run(),
    prompt(content) {
      prompts.push(content);
    },
    async interrupt() {
      const { commandErrors } = await running.interrupt();
      for (const err of commandErrors) {
        logger.warn({ err }, 'codex command did not stop');
      }
    },
    close() {
      prompts.close();
      // It settles once Codex has ended; the session ends at once, as Claude's does.
      void running.close();
    }
  };
}

/**
 * Runs Codex agents, each in a folder of its own and in Codex's own sandbox, through `@cortex/codex-agent`: one app server for each
 * session. A session is a Codex thread, and continues one by its id: Codex keeps what was said in `home`, under `sessions/`. It must
 * exist, and is a folder of the app's own rather than `~/.codex`: that keeps the machine's own Codex settings, MCP servers, hooks and
 * AGENTS.md out of the threads.
 */
export function createCodexHarness(
  home: string,
  { apiKey, gateway, defaultModel = MODEL, codexPath, privatePaths = [] }: CodexHarnessOptions = {}
): AgentHarness {
  return {
    id: 'codex',
    start({ profile, cwd, resumeFrom }) {
      const resumed = codexResumeDataSchema.safeParse(resumeFrom?.data).data;
      const prompts = new AsyncQueue<string>();
      const running = query({
        prompt: prompts,
        options: {
          cwd,
          model: profile.model ?? defaultModel,
          developerInstructions: profile.instructions,
          // Nobody can answer a question about a command, as with Claude's `dontAsk`.
          approvalPolicy: 'never',
          resume: resumed?.threadId,
          startNewIfResumeFails: START_NEW_IF_RESUME_FAILS,
          apiKey,
          gateway,
          permissions: { privatePaths },
          config: CONFIG,
          env: environmentWith(home),
          codexPath
        }
      });
      return sessionOf(running, prompts, resumed);
    }
  };
}
