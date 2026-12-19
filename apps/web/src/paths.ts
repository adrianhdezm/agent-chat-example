import { generatePath } from 'react-router';

import { threadSchema } from '@cortex/protocol';

/** Where a thread is, in the URL's hash. */
export const THREAD_PATH = '/threads/:threadId';

/** Where the agents are. */
export const AGENTS_PATH = '/agents';
export const AGENT_PATH = '/agents/:agentId';

/** Where the environments are. */
export const ENVIRONMENTS_PATH = '/environments';
export const ENVIRONMENT_PATH = '/environments/:environmentId';

/** The thread the URL names; null when it names none, or what it names is no id of one. */
export function readThreadId(param: string | undefined): string | null {
  return threadSchema.shape.id.safeParse(param).data ?? null;
}

export function pathOfThread(threadId: string): string {
  return generatePath(THREAD_PATH, { threadId });
}

export function pathOfAgent(agentId: string): string {
  return generatePath(AGENT_PATH, { agentId });
}

export function pathOfEnvironment(environmentId: string): string {
  return generatePath(ENVIRONMENT_PATH, { environmentId });
}
