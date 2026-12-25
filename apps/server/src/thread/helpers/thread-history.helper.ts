import type { ServerEvent } from '@cortex/protocol';

import type { ThreadDaos } from '../storage/thread-daos.factory.ts';
import type { FilesOf } from '../storage/thread-file.mapper.ts';
import { toThreadMessage } from '../storage/thread-message.mapper.ts';
import { toThreadToolCall } from '../storage/thread-tool-call.mapper.ts';
import { toThreadTurn } from '../storage/thread-turn.mapper.ts';

/** What is saved of a thread, as the clients get it: what was said, the turns that ended and the tool calls. */
export type ThreadHistory = Pick<Extract<ServerEvent, { type: 'subscribed' }>, 'messages' | 'turns' | 'toolCalls'>;

/** Reads it, with the files that go with each message. */
export function historyOf(
  { threadMessageDao, threadTurnDao, threadToolCallDao }: ThreadDaos,
  threadId: string,
  filesOf: FilesOf
): ThreadHistory {
  return {
    messages: threadMessageDao.listByThread({ threadId }).map((message) => toThreadMessage(message, filesOf(message))),
    turns: threadTurnDao.listByThread({ threadId }).map(toThreadTurn),
    toolCalls: threadToolCallDao.listByThread({ threadId }).map(toThreadToolCall)
  };
}
