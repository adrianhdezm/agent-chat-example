import { type CodexConfigObject, type Query, type ResumeFailure, query } from '@cortex/codex-agent';

import { AsyncQueue } from '../helpers/async-queue.helper.ts';
import { type CodexResumeData, codexResumeDataSchema, createCodexEventReader } from '../helpers/codex-event.helper.ts';
import { codexPermissions } from '../helpers/codex-permissions.helper.ts';
import { SANDBOX_VARIABLES } from '../helpers/command-variables.helper.ts';
import { environmentWithoutKeys } from '../helpers/run-command.helper.ts';
import { logger } from '../logger.ts';
import type { AgentEvent, AgentHarness, AgentSession, Place } from '../models/agent.model.ts';
import { CREDENTIAL_VARIABLES } from '../models/credentials.model.ts';

/** For an agent that names none, when `.env` does not either. */
const MODEL = 'gpt-6.1-sol';

/**
 * Why a thread cannot be resumed and goes on in a new one: Codex no longer has it, it is from before the gateway was set or after it
 * was removed, or its gateway is set no longer. Anything else ends the session.
 */
const START_NEW_IF_RESUME_FAILS: readonly ResumeFailure[] = ['threadNotFound', 'providerChanged', 'providerGone'];

/** The id of the provider of the gateway, as Codex records it with each thread. */
const GATEWAY_PROVIDER = 'gateway';

/** A server other than OpenAI's that speaks its Responses API, such as a local LLM proxy. */
export interface CodexGateway {
  /** Its address. */
  readonly baseUrl: string;
  /** What Codex calls it, as in its errors. */
  readonly name: string;
}

export interface CodexHarnessOptions {
  /** An OpenAI key; without one, Codex uses what `codex login` kept in its home. */
  readonly apiKey?: string;
  /** Where Codex reaches the model, with the same key; without one, at OpenAI. */
  readonly gateway?: CodexGateway;
  /** The model of an agent that names none. */
  readonly defaultModel?: string | undefined;
  /** What commands cannot read. */
  readonly privatePaths?: readonly string[];
  /** The `codex` to run in place of the one `@openai/codex` installed, as tests do. */
  readonly codexPath?: string;
}

/**
 * Whether Codex has what it needs to log in: a key, or what `codex login` kept in its home. That login is for OpenAI only: with a
 * gateway, Codex would send its tokens there.
 */
export function hasCodexCredentials({ apiKey, baseUrl, hasLogin }: { apiKey?: string; baseUrl?: string; hasLogin: boolean }): boolean {
  return apiKey !== undefined || (hasLogin && baseUrl === undefined);
}

/**
 * A provider of its own for the gateway. Codex's built-in one only takes another address, and tries websockets first, which many
 * gateways do not offer. Codex records the provider's id with each thread: another id could keep earlier threads from continuing.
 */
export function gatewayProvider({ baseUrl, name }: CodexGateway): CodexConfigObject {
  return {
    model_provider: GATEWAY_PROVIDER,
    model_providers: {
      [GATEWAY_PROVIDER]: { name, base_url: baseUrl, wire_api: 'responses', requires_openai_auth: true, supports_websockets: false }
    }
  };
}

/** What Codex runs with: what the server has without its keys, the variables, and `home` as the folder Codex keeps everything in. */
function environmentWith(home: string, variables: Place['variables']): Record<string, string> {
  return { ...environmentWithoutKeys(), ...variables, ...SANDBOX_VARIABLES, CODEX_HOME: home };
}

/** Settings the app gives every thread, on top of those of its sandbox. */
function configFor(gateway: CodexGateway | undefined): CodexConfigObject {
  return {
    // Through Codex itself, not its sandbox.
    web_search: 'live',
    // Codex has its own key in its environment when it is given one there, which its commands would get too.
    shell_environment_policy: { exclude: [...CREDENTIAL_VARIABLES] },
    // What `home` does not cover: the connectors and plugins of a ChatGPT account, and the skills in `~/.agents`.
    features: { apps: false, plugins: false },
    skills: { include_instructions: false },
    ...(gateway === undefined ? {} : gatewayProvider(gateway))
  };
}

/**
 * The session of a query: its events as the thread shows them, and its messages, which wait in the query while a turn is under way.
 * Codex starts a message's turn only once it has it, so one asked to stop before that is stopped as soon as it starts.
 */
function sessionOf(running: Query, prompts: AsyncQueue<string>, resumed: CodexResumeData | undefined): AgentSession {
  /** Messages given to Codex whose turn has not started yet, and whether the next to start is to be stopped. */
  let waiting = 0;
  let isTurnUnderWay = false;
  let stopNext = false;

  /** Stops the turn under way, with its commands. One that cannot be ended runs on: the turn is over all the same. */
  async function interrupt(): Promise<void> {
    const { commandErrors } = await running.interrupt();
    for (const err of commandErrors) {
      logger.warn({ err }, 'codex command did not stop');
    }
  }

  /** Stops the turn that has just started; one that cannot be goes on, and ends as it does. */
  async function stop(): Promise<void> {
    try {
      await interrupt();
    } catch (err) {
      logger.warn({ err }, 'codex turn did not stop');
    }
  }

  async function* run(): AsyncGenerator<AgentEvent, void> {
    const read = createCodexEventReader(resumed);
    for await (const event of running) {
      // Such as a sandbox it runs without what it needs, which would otherwise go unsaid.
      if (event.method === 'configWarning') {
        logger.warn({ summary: event.params.summary, details: event.params.details }, 'codex config warning');
      }
      if (event.method === 'turn/started') {
        waiting = Math.max(0, waiting - 1);
        isTurnUnderWay = true;
        if (stopNext) {
          stopNext = false;
          await stop();
        }
      } else if (event.method === 'turn/completed') {
        isTurnUnderWay = false;
      }
      yield* read(event);
    }
  }

  return {
    events: run(),
    // Codex takes no message during a turn; the query keeps them until the turn before has ended.
    prompt(content) {
      waiting += 1;
      prompts.push(content);
    },
    async interrupt() {
      // A message Codex has not started on yet is stopped as soon as it starts.
      if (!isTurnUnderWay && waiting > 0) {
        stopNext = true;
        return;
      }
      await interrupt();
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
    start({ profile, place, resumeFrom }) {
      const resumed = codexResumeDataSchema.safeParse(resumeFrom?.data).data;
      const prompts = new AsyncQueue<string>();
      const running = query({
        prompt: prompts,
        options: {
          cwd: place.cwd,
          model: profile.model ?? defaultModel,
          // Named, so that a thread of the other provider starts anew rather than going on with the one it was made with.
          modelProvider: gateway === undefined ? 'openai' : GATEWAY_PROVIDER,
          developerInstructions: profile.instructions,
          // Nobody can answer a question about a command, as with Claude's `dontAsk`.
          approvalPolicy: 'never',
          resume: resumed?.threadId,
          startNewIfResumeFails: START_NEW_IF_RESUME_FAILS,
          apiKey,
          config: configFor(gateway),
          configOverrides: codexPermissions(place.websites, privatePaths),
          env: environmentWith(home, place.variables),
          codexPath
        }
      });
      return sessionOf(running, prompts, resumed);
    }
  };
}
