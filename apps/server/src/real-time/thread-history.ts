import type { ServerEvent } from '@cortex/protocol';

import { toThreadMessage, toThreadToolCall, toThreadTurn } from '../helpers/thread-row.helper.ts';
import type { ThreadDaos } from '../models/app-context.model.ts';

type ThreadHistory = Pick<Extract<ServerEvent, { type: 'subscribed' }>, 'messages' | 'turns' | 'toolCalls'>;

/** What is saved of a thread, as the clients get it: what was said, the turns that ended and the tool calls. */
export function historyOf(threadId: string, { threadMessageDao, threadTurnDao, threadToolCallDao }: ThreadDaos): ThreadHistory {
  return {
    messages: threadMessageDao.listByThread({ threadId }).map(toThreadMessage),
    turns: threadTurnDao.listByThread({ threadId }).map(toThreadTurn),
    toolCalls: threadToolCallDao.listByThread({ threadId }).map(toThreadToolCall)
  };
}
