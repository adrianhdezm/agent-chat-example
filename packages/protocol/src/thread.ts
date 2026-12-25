import { z } from 'zod';

import { threadAgentSchema } from './agent.ts';
import { effortSchema, modelIdSchema } from './model.ts';
import { skillSchema } from './skill.ts';
import { threadFileSchema } from './thread-file.ts';
import { seqSchema, tokenUsageSchema } from './turn.ts';

/** The title of a thread that was given none, until its first message gives it one. The screen says it in the user's language. */
export const DEFAULT_TITLE = 'New Thread';

/** The most characters a thread's title may have, once trimmed. */
export const MAX_TITLE_LENGTH = 200;

/**
 * `working` while its agent is on a turn, `finished` once the agent is done and nobody has had the thread open since, and `waiting` for
 * a message otherwise.
 */
export const threadStatusSchema = z.enum(['working', 'finished', 'waiting']);
export type ThreadStatus = z.infer<typeof threadStatusSchema>;

/**
 * A skill a thread has, as it was when the thread took it: which one, at which version, what a message calls it, what it does and who
 * can start it. The rest of it stays on the server.
 */
export const threadSkillSchema = skillSchema.pick({ id: true, version: true, name: true, description: true, invocableBy: true });
export type ThreadSkill = z.infer<typeof threadSkillSchema>;

export const threadSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  /** The project it was started in, and stays in; null for a thread outside any. */
  projectId: z.uuid().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  /** The tokens of every turn that has ended in it. */
  usage: tokenUsageSchema,
  /** Who it is with: the default until its first message, which can choose another, and fixed from then on. */
  agent: threadAgentSchema,
  /** The model its next turn runs on, by name: its agent's, or its harness's when that names none, until a message names another. */
  model: modelIdSchema,
  /** The effort asked of that model, its agent's until a message names another; null for the model's own. `effortOn` says which it works with. */
  effort: effortSchema.nullable(),
  /**
   * The skills it took of its agent, by name: with its first message, and again with one that switched it to another model or when it
   * was asked to with an `update_skills`. A message can call each with `/name`, unless it is the agent's alone. None until the first
   * message: what the agent that is picked has by then is what the thread will take.
   */
  skills: z.array(threadSkillSchema),
  status: threadStatusSchema
});
export type Thread = z.infer<typeof threadSchema>;

/** What was said in a thread. */
export const threadMessageSchema = z.object({
  id: z.uuid(),
  threadId: z.uuid(),
  role: z.enum(['user', 'assistant']),
  /** Empty for a message of the user's that is files alone. */
  content: z.string(),
  /** The files that go with a message of the user's, in the order they were given. */
  files: z.array(threadFileSchema),
  seq: seqSchema,
  /** The `send` that said it; null for what the agent said, and for a message said before ids were kept. */
  commandId: z.uuid().nullable(),
  /**
   * The model the turn of a message of the user's runs on, by name: where it is another than that of the message before, the thread
   * was switched to it. Null for what the agent said, and for a message no turn answered.
   */
  model: modelIdSchema.nullable(),
  /** The effort that turn's model works with; null with no model, and for a model that takes none. */
  effort: effortSchema.nullable(),
  createdAt: z.iso.datetime()
});
export type ThreadMessage = z.infer<typeof threadMessageSchema>;

/** A message of the user's on its way to the agent: what it says, the files that go with it, and the `send` that said it. */
export const sentMessageSchema = z.object({ content: z.string(), files: z.array(threadFileSchema), commandId: z.uuid() });
export type SentMessage = z.infer<typeof sentMessageSchema>;

/**
 * A message that waits for the agent's turn to end. One that was asked to go now, with a `send_now`, is `isNext`: it goes to the
 * agent with the next tool it uses, to be read in the turn under way, or starts the next turn when that one ends first. Those come
 * before the others.
 */
export const queuedMessageSchema = sentMessageSchema.extend({ isNext: z.boolean() });
export type QueuedMessage = z.infer<typeof queuedMessageSchema>;

/** A title someone gives a thread: trimmed, and not empty. */
const givenTitleSchema = z.string().trim().min(1).max(MAX_TITLE_LENGTH);

/** The body of `POST /api/threads`. Without a `projectId`, the thread is outside any project. */
export const newThreadSchema = z.strictObject({ title: givenTitleSchema.optional(), projectId: z.uuid().optional() });
export type NewThread = z.infer<typeof newThreadSchema>;

/** The body of `PATCH /api/threads/:id`: the title it is renamed to. */
export const threadChangesSchema = z.strictObject({ title: givenTitleSchema });
