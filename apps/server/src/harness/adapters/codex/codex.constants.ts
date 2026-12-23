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
  // What its home does not cover: the connectors and plugins of a ChatGPT account, and the skills in `~/.agents`. Codex would tell
  // its model of those with the agent's own, so `codex-options.ts` tells it of the agent's instead.
  features: { apps: false, plugins: false },
  skills: { include_instructions: false }
};

/**
 * What an agent with skills is told before the list of them, after what Codex tells its own model of skills. Each line of the list
 * then has a name, the description that says when to use the skill, and its file.
 */
export const SKILLS_TEXT = `## Skills
A skill is a set of instructions for a kind of task, stored in a \`SKILL.md\` file. Below are the skills you have. When a task matches the description of one, read its file first, and follow it. The files it names are in the same folder.`;

/** How a change to a file is shown, by Codex's own name for it. */
export const CHANGE_KIND = { add: 'added', update: 'updated', delete: 'deleted' } as const;

/** How a turn that has ended is shown: the app server's `interrupted` is a turn someone stopped. */
export const OUTCOME: Record<Exclude<Turn['status'], 'inProgress'>, TurnOutcome> = {
  completed: 'completed',
  interrupted: 'stopped',
  failed: 'failed'
};
