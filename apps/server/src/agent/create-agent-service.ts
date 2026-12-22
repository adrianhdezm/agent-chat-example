import type { DbClient } from '../platform/database/client.ts';
import { AgentDao } from './agent.dao.ts';
import { type AgentHooks, AgentService } from './agent.service.ts';

/** The agents saved in the database. */
export function createAgentService(db: DbClient, hooks: AgentHooks): AgentService {
  return new AgentService(new AgentDao(db), hooks);
}
