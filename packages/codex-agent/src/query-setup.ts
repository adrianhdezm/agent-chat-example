import type { AppServer, AppServerProcess } from './app-server.ts';
import { findCodex } from './codex-path.ts';
import { CodexRpcError } from './codex-rpc-error.ts';
import { toConfigOverrides } from './config.ts';
import type { UserInput } from './generated/v2/UserInput.ts';
import type { QueryInput, QueryOptions, QueryStartedEvent } from './query-options.ts';

const CLIENT_INFO = { name: 'cortex_codex_agent', title: null, version: '0.0.0' };

function inheritedEnvironment(): Record<string, string> {
  return Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined));
}

/** How to run the app server for these options. */
export function processFor(options: QueryOptions): AppServerProcess {
  const { executablePath, pathDirs } = options.codexPath === undefined ? findCodex() : { executablePath: options.codexPath, pathDirs: [] };
  const env = { ...(options.env ?? inheritedEnvironment()) };
  if (pathDirs.length > 0) {
    env.PATH = [...pathDirs, env.PATH].filter((dir) => dir !== undefined && dir !== '').join(process.platform === 'win32' ? ';' : ':');
  }
  const overrides = [
    ...toConfigOverrides(options.config ?? {}),
    ...(options.configOverrides ?? []),
    // The key given at login stays in the process: a saved login is neither used nor changed.
    ...(options.apiKey === undefined ? [] : ['cli_auth_credentials_store="ephemeral"'])
  ];
  return { executablePath, args: overrides.flatMap((override) => ['-c', override]), env, cwd: options.cwd };
}

export function toUserInput(input: QueryInput): UserInput[] {
  return typeof input === 'string' ? [{ type: 'text', text: input, text_elements: [] }] : [...input];
}

/** Starts the thread, or resumes it; a new one in its place when it cannot be resumed and the options say so. */
async function openThread(server: AppServer, options: QueryOptions): Promise<QueryStartedEvent['params']> {
  const { cwd, model, developerInstructions, sandbox, resume } = options;
  const settings = { cwd, model, developerInstructions, sandbox, approvalPolicy: options.approvalPolicy ?? 'never' };
  if (resume === undefined) {
    const { thread } = await server.request('thread/start', settings);
    return { thread, resumeError: null };
  }
  try {
    const { thread } = await server.request('thread/resume', { ...settings, threadId: resume, excludeTurns: true });
    return { thread, resumeError: null };
  } catch (err) {
    if (!(err instanceof CodexRpcError && options.startNewIfResumeFails?.(err) === true)) {
      throw err;
    }
    const { thread } = await server.request('thread/start', settings);
    return { thread, resumeError: err };
  }
}

/** Says who the client is, then logs in with the key, if there is one, and opens the thread. */
export async function open(server: AppServer, options: QueryOptions): Promise<QueryStartedEvent['params']> {
  // Codex refuses `thread/backgroundTerminals/terminate` without the experimental API.
  await server.request('initialize', { clientInfo: CLIENT_INFO, capabilities: { experimentalApi: true, requestAttestation: false } });
  server.initialized();
  if (options.apiKey !== undefined) {
    await server.request('account/login/start', { type: 'apiKey', apiKey: options.apiKey });
  }
  return openThread(server, options);
}
