import type { HarnessId } from '@cortex/protocol';

/** The agents that are each harness as it is. The migration that made the table added them. */
export const BUILT_IN_AGENT_ID: Record<HarnessId, string> = {
  claude: 'c1a0de00-0000-4000-8000-000000000001',
  codex: 'c0de0000-0000-4000-8000-000000000002'
};
