import { generatePath } from 'react-router';

import { threadSchema } from '@cortex/protocol';

/** Where a thread is, in the URL's hash. */
export const THREAD_PATH = '/threads/:threadId';

/** Where a project is, with what is general first, and each other part below. */
export const PROJECT_PATH = '/projects/:projectId';
export const PROJECT_USAGE_PATH = '/projects/:projectId/usage';

/** Where the agents are. */
export const AGENTS_PATH = '/agents';
export const AGENT_PATH = '/agents/:agentId';

/** Where the skills are. */
export const SKILLS_PATH = '/skills';
export const SKILL_PATH = '/skills/:skillId';

/** Where the MCP servers are. */
export const MCP_SERVERS_PATH = '/mcp-servers';
export const MCP_SERVER_PATH = '/mcp-servers/:serverId';

/** Where the settings are, with the general ones first, and each other part below. */
export const SETTINGS_PATH = '/settings';
export const HARNESSES_PATH = '/settings/agent-runners';
export const ACCESS_TOKENS_PATH = '/settings/tokens';
export const ABOUT_PATH = '/settings/about';

/** The thread the URL names; null when it names none, or what it names is no id of one. */
export function readThreadId(param: string | undefined): string | null {
  return threadSchema.shape.id.safeParse(param).data ?? null;
}

export function pathOfThread(threadId: string): string {
  return generatePath(THREAD_PATH, { threadId });
}

export function pathOfProject(projectId: string): string {
  return generatePath(PROJECT_PATH, { projectId });
}

export function pathOfProjectUsage(projectId: string): string {
  return generatePath(PROJECT_USAGE_PATH, { projectId });
}

export function pathOfAgent(agentId: string): string {
  return generatePath(AGENT_PATH, { agentId });
}

export function pathOfSkill(skillId: string): string {
  return generatePath(SKILL_PATH, { skillId });
}

export function pathOfMcpServer(serverId: string): string {
  return generatePath(MCP_SERVER_PATH, { serverId });
}
