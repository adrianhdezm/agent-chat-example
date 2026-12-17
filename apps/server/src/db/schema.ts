import { agent } from './schemas/agent.schema.ts';
import { environment } from './schemas/environment.schema.ts';
import { threadMessage } from './schemas/thread-message.schema.ts';
import { threadSession } from './schemas/thread-session.schema.ts';
import { threadToolCall } from './schemas/thread-tool-call.schema.ts';
import { threadTurn } from './schemas/thread-turn.schema.ts';
import { thread } from './schemas/thread.schema.ts';
import { workingCopy } from './schemas/working-copy.schema.ts';

/**
 * Every Drizzle table, passed to `drizzle(…, { schema })`. Each is defined with its zod inputs in `schemas/<resource>.schema.ts`;
 * register new tables here.
 */
export const schema = { agent, environment, thread, threadMessage, threadSession, threadToolCall, threadTurn, workingCopy };
