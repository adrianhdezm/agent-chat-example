import type { Options } from '@anthropic-ai/claude-agent-sdk';
import { realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { effortOn } from '@cortex/protocol';

import type { ClaudeLogin } from '../../harness.config.ts';
import { CREDENTIAL_VARIABLES, MCP_PASS_VARIABLE, SANDBOX_VARIABLES } from '../../harness.constants.ts';
import type { AgentProfile, McpAccess } from '../../harness.interface.ts';
import { FREE_TOOLS, SKILL_TOOL, TOOLS } from './claude.constants.ts';

export interface ClaudeHarnessOptions {
  /** What agents cannot read. */
  readonly privatePaths: readonly string[];
  /** What the SDK logs in with, for the harness to try. Without it, it has none that it knows of. */
  readonly login?: ClaudeLogin;
}

/** Where a session works, and where it finds the skills and the MCP servers of its agent, when the agent has some. */
export interface ClaudePlaces {
  readonly cwd: string;
  readonly skillsFolder?: string | undefined;
  readonly mcp?: McpAccess | undefined;
}

/**
 * Where a session runs and what it can do: the same for a session that continues another. The sandbox is for commands only: what
 * the file tools may touch is up to the rules, which take an absolute path after one more `/`.
 *
 * The skills are a plugin to Claude, the folder they are in, which it names each of them for. Only those of the agent are on: the
 * SDK's own, and any other it finds, are neither listed nor taken up.
 *
 * The options go on Claude's command line, so its MCP servers name the variable that has the pass, and not the pass.
 */
export function claudeOptionsIn(
  { cwd, skillsFolder, mcp }: ClaudePlaces,
  { privatePaths }: ClaudeHarnessOptions,
  { model, effort, instructions, skills }: AgentProfile
): Options {
  const plugin = skillsFolder !== undefined && skills.length > 0 ? skillsFolder : undefined;
  const servers = mcp?.servers ?? [];
  // Said each time, so that what the thread shows is what the model is asked; left out for a model that takes none.
  const asked = effortOn(model, effort);
  return {
    cwd,
    model,
    ...(asked === null ? {} : { effort: asked }),
    maxTurns: 100,
    // Replies are shown as they are written.
    includePartialMessages: true,
    systemPrompt: instructions,
    // `tools` is what the agent has, `allowedTools` what runs unasked; `dontAsk` refuses the rest, as nobody can answer.
    tools: plugin === undefined ? TOOLS : [...TOOLS, SKILL_TOOL],
    ...(plugin === undefined ? {} : { plugins: [{ type: 'local', path: plugin }] }),
    // Said also when there are none: a session that continues one with skills would go on with those otherwise.
    skills: plugin === undefined ? [] : skills.map(({ name }) => `${path.basename(plugin)}:${name}`),
    // A rule for `Edit` is one for `Write` too.
    // One for an MCP server is for all of its tools.
    allowedTools: [...FREE_TOOLS, `Edit(/${cwd}/**)`, ...servers.map(({ name }) => `mcp__${name}`)],
    disallowedTools: privatePaths.flatMap((path) => [`Read(/${path})`, `Read(/${path}/**)`]),
    permissionMode: 'dontAsk',
    // What Claude's commands can reach: no network. They write in the thread's folder and the temporary ones, as Codex's do. The
    // sandbox also keeps a repository's git settings and hooks from them, so they can commit, and cannot clone or create a repository.
    sandbox: {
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
        allowedDomains: [],
        // All are refused, rather than asked about.
        strictAllowlist: true,
        // Or they could reach this server too, which asks for no login. It also keeps an agent from starting a dev server.
        allowLocalBinding: false
      }
    },
    env: { ...process.env, ...SANDBOX_VARIABLES, ...(mcp === undefined ? {} : { [MCP_PASS_VARIABLE]: mcp.pass }) },
    // Keeps the machine's own Claude Code settings, hooks and CLAUDE.md files out of the thread.
    settingSources: [],
    // Keeps out the connectors of the Claude account too, which the sources do not cover: tens of thousands of tokens in every
    // thread, for tools that `dontAsk` refuses.
    strictMcpConfig: true,
    mcpServers: Object.fromEntries(
      servers.map(({ name, url }) => {
        const headers = { Authorization: `Bearer \${${MCP_PASS_VARIABLE}}` };
        // The model has the tools from the start, as Codex's does, rather than a tool to search for them.
        return [name, { type: 'http', url, headers, alwaysLoad: true }];
      })
    )
  };
}
