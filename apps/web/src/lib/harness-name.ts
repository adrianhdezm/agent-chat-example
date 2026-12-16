import type { HarnessId } from '@agent-chat/protocol';

/** What each harness is called on the screen; the server only gives their ids. */
export const HARNESS_NAME: Record<HarnessId, string> = { claude: 'Claude', codex: 'Codex' };
