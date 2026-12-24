import { describeSkillChanges } from '~/helpers/skill-changes.helper';
import { useAgentList } from '~/state/agent-list/agent-list.context';
import { useOpenThread } from '~/state/open-thread/open-thread.context';
import { hasMessages } from '~/state/open-thread/open-thread.selectors';
import { useSkillList } from '~/state/skill-list/skill-list.context';
import { useThreadList } from '~/state/thread-list/thread-list.context';

/**
 * How the skills of the open thread's agent have changed since the thread took them, in words, while the thread can take them again:
 * between turns. None before its first message, nor while another model is picked, as the message that takes either to the server has
 * the thread take them anyway.
 */
export function useSkillChanges(): string | null {
  const { threads } = useThreadList();
  const { agents } = useAgentList();
  const { status: skillsStatus, skills } = useSkillList();
  const openThread = useOpenThread();
  const thread = threads.find(({ id }) => id === openThread.threadId);
  const agent = agents.find(({ id }) => id === thread?.agent.id);
  const isSwitching = openThread.chosenModel !== null && openThread.chosenModel !== thread?.model;
  const canUpdate = openThread.isConnected && openThread.status === 'idle' && hasMessages(openThread) && !isSwitching;
  // Before the skills are in, each would seem to be gone.
  if (!thread || !agent || skillsStatus !== 'ready' || !canUpdate) {
    return null;
  }
  const current = skills.filter(({ id }) => agent.skillIds.includes(id));
  return describeSkillChanges(thread.skills, current);
}
