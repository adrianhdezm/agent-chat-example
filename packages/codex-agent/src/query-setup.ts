import type { AppServer, AppServerProcess } from './app-server.ts';
import { findCodex } from './codex-path.ts';
import { CodexRpcError } from './codex-rpc-error.ts';
import { toConfigOverrides } from './config.ts';
import { gatewayConfig, providerOf } from './gateway.ts';
import type { UserInput } from './generated/v2/UserInput.ts';
import { permissionOverrides } from './permissions.ts';
import type { QueryInput, QueryOptions, QueryStartedEvent } from './query-options.ts';
import { resumeFailureOf } from './resume-failure.ts';

/** Who this client is, as it tells the app server. */
export const CLIENT_INFO = { name: 'cortex_codex_agent', title: null, version: '0.0.0' };

function inheritedEnvironment(): Record<string, string> {
  return Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined));
}

/** What of a query's options says how its process runs. */
export type ProcessOptions = Pick<QueryOptions, 'cwd' | 'env' | 'config' | 'codexPath' | 'gateway' | 'permissions' | 'apiKey'>;

/** How to run the app server for these options. */
export function processFor(options: ProcessOptions): AppServerProcess {
  const { executablePath, pathDirs } = options.codexPath === undefined ? findCodex() : { executablePath: options.codexPath, pathDirs: [] };
  const env = { ...(options.env ?? inheritedEnvironment()) };
  if (pathDirs.length > 0) {
    env.PATH = [...pathDirs, env.PATH].filter((dir) => dir !== undefined && dir !== '').join(process.platform === 'win32' ? ';' : ':');
  }
  const overrides = [
    ...toConfigOverrides(options.config ?? {}),
    ...(options.gateway === undefined ? [] : toConfigOverrides(gatewayConfig(options.gateway))),
    ...(options.permissions === undefined ? [] : permissionOverrides(options.permissions)),
    // The key given at login stays in the process: a saved login is neither used nor changed.
    ...(options.apiKey === undefined ? [] : ['cli_auth_credentials_store="ephemeral"'])
  ];
  return { executablePath, args: overrides.flatMap((override) => ['-c', override]), env, cwd: options.cwd };
}

export function toUserInput(input: QueryInput): UserInput[] {
  return typeof input === 'string' ? [{ type: 'text', text: input, text_elements: [] }] : [...input];
}

/**
 * Starts the thread, or resumes it, as a fork that ends with a turn of it when the options name one; a new one in its place when it
 * cannot be resumed and the options say so.
 */
async function openThread(server: AppServer, options: QueryOptions): Promise<QueryStartedEvent['params']> {
  const { cwd, model, developerInstructions, sandbox, resume, resumeSessionAt } = options;
  const modelProvider = providerOf(options.gateway);
  const settings = { cwd, model, modelProvider, developerInstructions, sandbox, approvalPolicy: options.approvalPolicy ?? 'never' };
  if (resume === undefined) {
    const { thread } = await server.request('thread/start', settings);
    return { thread, resumeError: null, resumeFailure: null };
  }
  try {
    const resumed = { ...settings, threadId: resume, excludeTurns: true };
    const { thread } =
      resumeSessionAt === undefined
        ? await server.request('thread/resume', resumed)
        : await server.request('thread/fork', { ...resumed, lastTurnId: resumeSessionAt });
    return { thread, resumeError: null, resumeFailure: null };
  } catch (err) {
    const failure = err instanceof CodexRpcError ? resumeFailureOf(err) : undefined;
    if (!(err instanceof CodexRpcError) || failure === undefined || !(options.startNewIfResumeFails ?? []).includes(failure)) {
      throw err;
    }
    const { thread } = await server.request('thread/start', settings);
    return { thread, resumeError: err, resumeFailure: failure };
  }
}

/**
 * Says who the client is, then logs in with the key, if there is one, names the folders of skills, and opens the thread, which it
 * tells what the options have for a thread that is opened that way.
 */
export async function open(server: AppServer, options: QueryOptions): Promise<QueryStartedEvent['params']> {
  // Codex refuses `thread/backgroundTerminals/terminate` without the experimental API.
  await server.request('initialize', { clientInfo: CLIENT_INFO, capabilities: { experimentalApi: true, requestAttestation: false } });
  server.initialized();
  if (options.apiKey !== undefined) {
    await server.request('account/login/start', { type: 'apiKey', apiKey: options.apiKey });
  }
  if (options.skillRoots !== undefined && options.skillRoots.length > 0) {
    await server.request('skills/extraRoots/set', { extraRoots: [...options.skillRoots] });
  }
  const opened = await openThread(server, options);
  const wasResumed = options.resume !== undefined && opened.resumeFailure === null;
  const note = wasResumed ? options.developerNotes?.resumed : options.developerNotes?.started;
  if (note !== undefined) {
    // An item of the Responses API, as the thread keeps what its model is given.
    const item = { type: 'message', role: 'developer', content: [{ type: 'input_text', text: note }] };
    await server.request('thread/inject_items', { threadId: opened.thread.id, items: [item] });
  }
  return opened;
}
