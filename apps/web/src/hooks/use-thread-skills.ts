import type { ThreadSkill } from '@cortex/protocol';

import { useAgentList } from '~/state/agent-list/agent-list.context';
import { useOpenThread } from '~/state/open-thread/open-thread.context';
import { hasMessages } from '~/state/open-thread/open-thread.selectors';
import { useSkillList } from '~/state/skill-list/skill-list.context';
import { useThreadList } from '~/state/thread-list/thread-list.context';

/**
 * The skills the open thread's next message can call, by name: those of the thread that say a message can. The thread has its own
 * from its first message on, and takes those of its agent again when it is asked to, or with a message that switches it to another model. So until the
 * first message, and while another model is picked that no message has taken to the server yet, they are those of the agent, as
 * they are now: of the one that is picked at first, and of the thread's own after. None before the server said.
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
  const hasBegun = hasMessages(openThread);
  const isSwitching = openThread.chosenModel !== null && openThread.chosenModel !== thread.model;
  const agentId = hasBegun ? thread.agent.id : (openThread.chosenAgentId ?? thread.agent.id);
  const agent = agents.find(({ id }) => id === agentId);
  // An agent that is not there, as before the agents are in, has nothing to take: the thread's own stay.
  const ownStay = hasBegun && (!isSwitching || !agent);
  const skillIds = agent?.skillIds ?? [];
  const held: readonly ThreadSkill[] = ownStay ? thread.skills : skills.filter(({ id }) => skillIds.includes(id));
  return held.filter(({ invocableBy }) => invocableBy !== 'agent');
}
