import type { AgentProfile } from '../harness/harness.interface.ts';
import type { ThreadModel } from './storage/thread.schema.ts';

/** What an agent without instructions of its own is told about its work, whichever harness runs it. */
export const AGENT_INSTRUCTIONS = `You are a helpful AI assistant. You can help users with a wide variety of tasks including:
- Answering questions
- Writing and editing text
- Coding and debugging
- Analysis and research
- Creative tasks

Be concise but thorough in your responses.`;

/** What an agent is told of the network, which it would otherwise find out by trying. */
const NETWORK_TEXT =
  'Your commands have no network. They cannot open a port either, so do not start a server. Your own web tools are not limited by this.';

/** The agent of a thread for its harness: told what it is, then what its commands cannot reach. */
export function toAgentProfile({ model, instructions }: ThreadModel): AgentProfile {
  return { model, instructions: `${instructions || AGENT_INSTRUCTIONS}\n\n${NETWORK_TEXT}` };
}
