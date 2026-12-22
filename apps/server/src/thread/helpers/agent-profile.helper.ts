import type { AgentProfile } from '../../harness/harness.interface.ts';
import type { ThreadModel } from '../storage/thread.schema.ts';
import { AGENT_INSTRUCTIONS, NETWORK_TEXT } from '../thread.constants.ts';

/** The agent of a thread for its harness: told what it is, then what its commands cannot reach. */
export function toAgentProfile({ model, instructions }: ThreadModel): AgentProfile {
  return { model, instructions: `${instructions || AGENT_INSTRUCTIONS}\n\n${NETWORK_TEXT}` };
}
