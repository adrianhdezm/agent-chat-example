import { generatePath } from 'react-router';

/** Where the agents are, in the URL's hash. */
export const AGENTS_PATH = '/agents';
export const AGENT_PATH = '/agents/:agentId';

export function pathOfAgent(agentId: string): string {
  return generatePath(AGENT_PATH, { agentId });
}
