import type { Options } from '@anthropic-ai/claude-agent-sdk';
import { realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';

import type { AgentProfile, Place } from '../models/agent.model.ts';
import { CREDENTIAL_VARIABLES } from '../models/credentials.model.ts';
import { SANDBOX_VARIABLES } from './command-variables.helper.ts';

/** For an agent that names none, when `.env` does not either. */
const MODEL = 'claude-opus-5-5';

const TOOLS = ['Bash', 'Read', 'Write', 'Edit', 'Glob', 'Grep', 'WebSearch', 'WebFetch'];

/** Those that run unasked anywhere. `Write` and `Edit` do so only in the workspace, by a rule of their own. */
const FREE_TOOLS = TOOLS.filter((tool) => tool !== 'Write' && tool !== 'Edit');

/**
 * What Claude's commands can reach. They write in the workspace and the temporary folders, as Codex's do. The sandbox also keeps a
 * repository's git settings and hooks from them, so they can commit, and cannot clone or create a repository.
 */
function sandboxFor(privatePaths: readonly string[], websites: readonly string[]): NonNullable<Options['sandbox']> {
  return {
    enabled: true,
    // A machine that cannot have a sandbox fails the turn, rather than run commands without one.
    failIfUnavailable: true,
    allowUnsandboxedCommands: false,
    autoAllowBashIfSandboxed: true,
    filesystem: {
      // Both, as for Codex: `pnpm` needs a lock in the first. The SDK itself gives commands only a folder of its own there.
      allowWrite: ['/tmp', tmpdir()].map((folder) => realpathSync(folder)),
      denyRead: [...privatePaths]
    },
    credentials: { envVars: CREDENTIAL_VARIABLES.map((name) => ({ name, mode: 'deny' })) },
    network: {
      allowedDomains: [...websites],
      // The others are refused, rather than asked about.
      strictAllowlist: true,
      // Or they could reach this server too, which runs the setup scripts of environments in no sandbox. It also keeps an agent from
      // starting a dev server.
      allowLocalBinding: false,
      // Where programs written in Go, such as `gh`, have certificates checked.
      allowMachLookup: ['com.apple.trustd.agent']
    }
  };
}

export interface ClaudeHarnessOptions {
  /** What agents cannot read. */
  readonly privatePaths: readonly string[];
  /** The model of an agent that names none. */
  readonly defaultModel?: string | undefined;
}

/**
 * Where a session runs and what it can do: the same for a session that continues another. The sandbox is for commands only: what
 * the file tools may touch is up to the rules, which take an absolute path after one more `/`.
 */
export function claudeOptionsIn(
  { cwd, variables, websites }: Place,
  { privatePaths, defaultModel = MODEL }: ClaudeHarnessOptions,
  { model, instructions }: AgentProfile
): Options {
  return {
    cwd,
    model: model ?? defaultModel,
    maxTurns: 100,
    // Replies are shown as they are written.
    includePartialMessages: true,
    systemPrompt: instructions,
    // `tools` is what the agent has, `allowedTools` what runs unasked; `dontAsk` refuses the rest, as nobody can answer.
    tools: TOOLS,
    // A rule for `Edit` is one for `Write` too.
    allowedTools: [...FREE_TOOLS, `Edit(/${cwd}/**)`],
    disallowedTools: privatePaths.flatMap((path) => [`Read(/${path})`, `Read(/${path}/**)`]),
    permissionMode: 'dontAsk',
    sandbox: sandboxFor(privatePaths, websites),
    env: { ...process.env, ...variables, ...SANDBOX_VARIABLES },
    // Keeps the machine's own Claude Code settings, hooks and CLAUDE.md files out of the thread.
    settingSources: [],
    // Keeps out the connectors of the Claude account too, which the sources do not cover: tens of thousands of tokens in every
    // thread, for tools that `dontAsk` refuses.
    strictMcpConfig: true
  };
}
