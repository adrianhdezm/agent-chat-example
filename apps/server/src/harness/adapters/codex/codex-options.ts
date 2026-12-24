import { existsSync, realpathSync } from 'node:fs';
import path from 'node:path';

import type { CodexConfigObject, QueryOptions } from '@cortex/codex-agent';
import { type ModelId, effortOn } from '@cortex/protocol';

import { CREDENTIAL_VARIABLES, MCP_PASS_VARIABLE, SANDBOX_VARIABLES } from '../../harness.constants.ts';
import type { AgentProfile, McpAccess } from '../../harness.interface.ts';
import { CONFIG, DEFAULT_MODEL, START_NEW_IF_RESUME_FAILS } from './codex.constants.ts';

/** What Codex logs in with and where, and the `codex` to run in place of the one `@openai/codex` installed, as tests do. */
export interface CodexHarnessOptions extends Pick<QueryOptions, 'apiKey' | 'gateway' | 'codexPath'> {
  /** What commands cannot read. */
  readonly privatePaths?: readonly string[];
  /** The model of an agent that names none. */
  readonly defaultModel?: ModelId<'codex'> | undefined;
}

/** Where a session works, and where it finds the skills and the MCP servers of its agent, when the agent has some. */
export interface CodexPlaces {
  readonly cwd: string;
  readonly skillsFolder?: string | undefined;
  readonly mcp?: McpAccess | undefined;
}

/**
 * Where a session runs and what it can do: the same for a session that continues another. `home` is where Codex keeps everything.
 *
 * Codex is given the folder of the skills, so that a message can name one. What the agent is told of them is not here: a thread
 * keeps the instructions it began with, and its skills can change, so `CodexSession` tells it apart.
 */
export function codexOptionsIn(
  { cwd, skillsFolder, mcp }: CodexPlaces,
  { home, apiKey, gateway, codexPath, privatePaths = [], defaultModel = DEFAULT_MODEL }: CodexHarnessOptions & { readonly home: string },
  { model, effort, instructions, skills }: AgentProfile
): QueryOptions {
  const runsOn = model ?? defaultModel;
  const given = skillsFolder !== undefined && skills.length > 0 ? path.join(skillsFolder, 'skills') : undefined;
  // As Codex knows it: it finds a skill by where its file really is, whatever link leads there, and takes one that a message
  // calls only by that path.
  const skillsRoot = given !== undefined && existsSync(given) ? realpathSync(given) : given;
  // Said each time, as a setting of the session, so that what the thread shows is what the model is asked.
  const asked = effortOn(runsOn, effort);
  // The settings go on Codex's command line, so each names the variable that has the pass, and not the pass. Nobody can answer a
  // question about a tool, as about a command.
  const servers = mcp?.servers.map(({ name, url }): [string, CodexConfigObject] => [
    name,
    { url, bearer_token_env_var: MCP_PASS_VARIABLE, default_tools_approval_mode: 'approve' }
  ]);
  // The variables of the server without its keys: Codex is given its own as an option.
  const keys: readonly string[] = CREDENTIAL_VARIABLES;
  const environment = Object.fromEntries(
    Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined && !keys.includes(entry[0]))
  );
  return {
    cwd,
    model: runsOn,
    developerInstructions: instructions,
    ...(skillsRoot === undefined ? {} : { skillRoots: [skillsRoot] }),
    // Nobody can answer a question about a command, as with Claude's `dontAsk`.
    approvalPolicy: 'never',
    startNewIfResumeFails: START_NEW_IF_RESUME_FAILS,
    apiKey,
    gateway,
    // By where they really are: with a link on the way to one, its sandbox does not start on Linux.
    permissions: { privatePaths: privatePaths.map((file) => (existsSync(file) ? realpathSync(file) : file)) },
    config: {
      ...CONFIG,
      ...(asked === null ? {} : { model_reasoning_effort: asked }),
      ...(servers === undefined ? {} : { mcp_servers: Object.fromEntries(servers) })
    },
    env: { ...environment, ...SANDBOX_VARIABLES, ...(mcp === undefined ? {} : { [MCP_PASS_VARIABLE]: mcp.pass }), CODEX_HOME: home },
    codexPath
  };
}
