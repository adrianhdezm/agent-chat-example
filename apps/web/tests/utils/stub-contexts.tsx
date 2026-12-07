import type { ReactNode } from 'react';

import { ConversationContext, type OpenConversation } from '~/contexts/conversation-context';
import { type Tasks, TasksContext } from '~/contexts/tasks-context';
import { noConversation } from '~/lib/conversation';
import { emptyTaskList } from '~/lib/task-list';

const stubTasks: Tasks = {
  ...emptyTaskList,
  refresh: () => Promise.resolve(),
  create: () => Promise.resolve(undefined),
  remove: () => Promise.resolve(false)
};

const stubConversation: OpenConversation = {
  conversation: noConversation,
  isConnected: true,
  open: () => undefined,
  send: () => undefined,
  stop: () => undefined
};

interface StubContextsProps {
  readonly tasks?: Partial<Tasks>;
  readonly open?: Partial<OpenConversation>;
  readonly children: ReactNode;
}

/** The contexts the components read, without a server: connected and empty, except for what the test passes. */
export function StubContexts({ tasks, open, children }: StubContextsProps) {
  return (
    <TasksContext value={{ ...stubTasks, ...tasks }}>
      <ConversationContext value={{ ...stubConversation, ...open }}>{children}</ConversationContext>
    </TasksContext>
  );
}
