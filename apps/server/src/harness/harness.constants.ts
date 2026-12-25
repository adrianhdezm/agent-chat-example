import { tmpdir } from 'node:os';
import path from 'node:path';

import type { HarnessStatus, TokenUsage } from '@cortex/protocol';

/** The variable a harness's process has the pass of its session in, `McpAccess`: a command line is there for every program to read. */
export const MCP_PASS_VARIABLE = 'CORTEX_MCP_PASS';

/**
 * The variables the logins are in: the harnesses', the one for the MCP servers, and those the GitHub CLI takes. The server has them, and the commands an agent runs
 * must not.
 */
export const CREDENTIAL_VARIABLES = [
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_AUTH_TOKEN',
  'OPENAI_API_KEY',
  'CODEX_API_KEY',
  'GH_TOKEN',
  'GITHUB_TOKEN',
  'GH_ENTERPRISE_TOKEN',
  'GITHUB_ENTERPRISE_TOKEN',
  MCP_PASS_VARIABLE
] as const;

/** What programs need in order to work in a sandbox: every agent's commands have these. */
export const SANDBOX_VARIABLES = {
  // Its own is in the home folder, where commands cannot write.
  npm_config_cache: path.join(tmpdir(), 'cortex-npm-cache')
};

/**
 * How long a session may sit between turns before it is closed; the next message continues it. Closing it ends what it left running,
 * such as a command in the background.
 */
export const IDLE_SESSION_MS = 30 * 60_000;

/** How long a login may take to be tried before it counts as one that could not be. */
export const LOGIN_CHECK_TIMEOUT_MS = 15_000;

/** What the log says of a login once it was tried. */
export const LOGIN_LOG: Record<HarnessStatus, string> = {
  checking: 'the login is being tried',
  ready: 'the login works',
  unverified: 'the login could not be tried, and may work',
  refused: 'the login was refused',
  not_set_up: 'there is no login'
};

/** How often the server looks whether a harness was logged in or out since. */
export const LOGIN_WATCH_MS = 2000;

/** How long after a login did not work it is tried again unasked. */
export const LOGIN_RETRY_MS = 60_000;

/** A turn, or a session, that has used nothing yet. */
export const NO_TOKENS: TokenUsage = { inputTokens: 0, cachedInputTokens: 0, cacheWriteInputTokens: 0, outputTokens: 0 };

/** What the clients are told of an agent whose session did not start, or did not take its message. */
export const START_FAILED_MESSAGE = 'The agent could not be started';

/** What the clients are told of an agent that ended unasked. The SDK's own message is for the log: it carries the process's raw stderr. */
export const AGENT_STOPPED_MESSAGE = 'The agent stopped unexpectedly. Your next message starts it again.';
