import { isModelOf } from '@cortex/protocol';

import type { AgentProfile } from '../../harness/harness.interface.ts';
import type { ThreadModel } from '../storage/thread.schema.ts';
import { AGENT_INSTRUCTIONS, NETWORK_TEXT } from '../thread.constants.ts';

/**
 * The agent of a thread for its harness: told what it is, then what its commands cannot reach. A thread goes on with the default once
 * its model is no longer one of the harness's.
 */
export function toAgentProfile({ harness, model, instructions }: ThreadModel): AgentProfile {
  return {
    model: model !== null && isModelOf(harness, model) ? model : null,
    instructions: `${instructions || AGENT_INSTRUCTIONS}\n\n${NETWORK_TEXT}`
  };
}
