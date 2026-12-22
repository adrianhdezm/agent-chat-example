import { agent } from '../../agent/agent.schema.ts';
import { threadMessage } from '../../thread/storage/thread-message.schema.ts';
import { threadSession } from '../../thread/storage/thread-session.schema.ts';
import { threadToolCall } from '../../thread/storage/thread-tool-call.schema.ts';
import { threadTurn } from '../../thread/storage/thread-turn.schema.ts';
import { thread } from '../../thread/storage/thread.schema.ts';

/**
 * Every Drizzle table, passed to `drizzle(…, { schema })`. Each is defined with its zod inputs in a `<resource>.schema.ts` of its domain;
 * register new tables here.
 */
export const schema = { agent, thread, threadMessage, threadSession, threadToolCall, threadTurn };
