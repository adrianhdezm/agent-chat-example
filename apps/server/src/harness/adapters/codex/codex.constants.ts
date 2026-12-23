import type { CodexConfigObject, ResumeFailure, Turn } from '@cortex/codex-agent';
import type { ModelId, TurnOutcome } from '@cortex/protocol';

import { CREDENTIAL_VARIABLES } from '../../harness.constants.ts';

/** The model of an agent that names none, when `.env` does not either. */
export const DEFAULT_MODEL: ModelId<'codex'> = 'gpt-6.1-sol';

/**
 * Why a thread cannot be resumed and goes on in a new one: Codex no longer has it, or the turn it was rewound to, it is from before
 * the gateway was set or after it was removed, or its gateway is set no longer. Anything else ends the session.
 */
export const START_NEW_IF_RESUME_FAILS: readonly ResumeFailure[] = ['threadNotFound', 'turnNotFound', 'providerChanged', 'providerGone'];

/** Settings the app gives every thread, on top of those of its sandbox. */
export const CONFIG: CodexConfigObject = {
  // Through Codex itself, not its sandbox.
  web_search: 'live',
  // Codex has its own key in its environment when it is given one there, which its commands would get too.
  shell_environment_policy: { exclude: [...CREDENTIAL_VARIABLES] },
  // What its home does not cover: the connectors and plugins of a ChatGPT account, and the skills in `~/.agents`.
  features: { apps: false, plugins: false },
  skills: { include_instructions: false }
};

/** How a change to a file is shown, by Codex's own name for it. */
export const CHANGE_KIND = { add: 'added', update: 'updated', delete: 'deleted' } as const;

/** How a turn that has ended is shown: the app server's `interrupted` is a turn someone stopped. */
export const OUTCOME: Record<Exclude<Turn['status'], 'inProgress'>, TurnOutcome> = {
  completed: 'completed',
  interrupted: 'stopped',
  failed: 'failed'
};
