import type { CommonToolName, ModelId } from '@cortex/protocol';

/** The model of an agent that names none, when `.env` does not either. */
export const DEFAULT_MODEL: ModelId<'claude'> = 'claude-opus-5-5';

/** Where Claude is, when `.env` names no gateway. */
export const ANTHROPIC_URL = 'https://api.anthropic.com';

/** What an agent has, and what runs without asking: nobody can answer a permission prompt, so anything else is refused. */
export const TOOLS = ['Bash', 'Read', 'Write', 'Edit', 'Glob', 'Grep', 'WebSearch', 'WebFetch'];

/** What an agent with skills has besides: Claude takes up a skill through it, and reads those it may from the session's `skills`. */
export const SKILL_TOOL = 'Skill';

/** Those that run unasked anywhere. `Write` and `Edit` do so only in the thread's folder, by a rule of their own. */
export const FREE_TOOLS = TOOLS.filter((tool) => tool !== 'Write' && tool !== 'Edit');

/** Claude's tools that have a common name; the rest keep their own, such as `WebFetch`. */
export const COMMON_TOOL_NAMES: Partial<Record<string, CommonToolName>> = {
  Bash: 'bash',
  Read: 'read',
  Write: 'write',
  Edit: 'edit',
  Glob: 'glob',
  Grep: 'grep',
  WebSearch: 'webSearch'
};
