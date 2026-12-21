import type { ServerEvent } from '@cortex/protocol';

import type { ThreadDaos } from '../models/thread-runtime.model.ts';
import { toThreadMessage, toThreadToolCall, toThreadTurn } from './thread-row.helper.ts';

type ThreadHistory = Pick<Extract<ServerEvent, { type: 'subscribed' }>, 'messages' | 'turns' | 'toolCalls'>;

/** What is saved of a thread, as the clients get it: what was said, the turns that ended and the tool calls. */
export function historyOf(threadId: string, { threadMessageDao, threadTurnDao, threadToolCallDao }: ThreadDaos): ThreadHistory {
  return {
    messages: threadMessageDao.listByThread({ threadId }).map(toThreadMessage),
    turns: threadTurnDao.listByThread({ threadId }).map(toThreadTurn),
    toolCalls: threadToolCallDao.listByThread({ threadId }).map(toThreadToolCall)
  };
}
