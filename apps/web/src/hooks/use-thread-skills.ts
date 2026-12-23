import type { ThreadSkill } from '@cortex/protocol';

import { useAgentList } from '~/state/agent-list/agent-list.context';
import { useOpenThread } from '~/state/open-thread/open-thread.context';
import { hasMessages } from '~/state/open-thread/open-thread.selectors';
import { useSkillList } from '~/state/skill-list/skill-list.context';
import { useThreadList } from '~/state/thread-list/thread-list.context';

/**
 * The skills the open thread's next message can call, by name. The thread has its own from its first message on. Until then they are
 * those of the agent that is picked, as they are now, which the thread takes with that message. None before the server said.
 */
export function useThreadSkills(): readonly ThreadSkill[] {
  const { threads } = useThreadList();
  const { agents } = useAgentList();
  const { skills } = useSkillList();
  const openThread = useOpenThread();
  const thread = threads.find(({ id }) => id === openThread.threadId);
  if (!thread) {
    return [];
  }
  if (hasMessages(openThread)) {
    return thread.skills;
  }
  const agentId = openThread.chosenAgentId ?? thread.agent.id;
  const skillIds = agents.find(({ id }) => id === agentId)?.skillIds ?? [];
  return skills.filter(({ id }) => skillIds.includes(id)).map(({ name, description }) => ({ name, description }));
}
