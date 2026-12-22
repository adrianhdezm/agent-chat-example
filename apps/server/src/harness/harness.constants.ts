import { tmpdir } from 'node:os';
import path from 'node:path';

import type { TokenUsage } from '@cortex/protocol';

/** The variables the harnesses' logins are in. The server has them, and the commands an agent runs must not. */
export const CREDENTIAL_VARIABLES = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'OPENAI_API_KEY', 'CODEX_API_KEY'] as const;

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

/** What an agent does that shows a turn has begun, though the turn's own start did not come first. */
export const TURN_BEGINS = ['turn_started', 'text_delta', 'text', 'tool_started', 'trouble'] as const;

/** A turn, or a session, that has used nothing yet. */
export const NO_TOKENS: TokenUsage = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 };

/** What the clients are told of an agent whose session did not start, or did not take its message. */
export const START_FAILED_MESSAGE = 'The agent could not be started';

/** What the clients are told of an agent that ended unasked. The SDK's own message is for the log: it carries the process's raw stderr. */
export const AGENT_STOPPED_MESSAGE = 'The agent stopped unexpectedly. Your next message starts it again.';
