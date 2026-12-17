import { z } from 'zod';

import { threadAgentSchema } from './agent.ts';
import { threadEnvironmentSchema } from './environment.ts';
import { tokenUsageSchema } from './turn.ts';

/**
 * `working` while its agent is on a turn, `finished` once the agent is done and nobody has had the thread open since, and `waiting` for
 * a message otherwise.
 */
export const threadStatusSchema = z.enum(['working', 'finished', 'waiting']);
export type ThreadStatus = z.infer<typeof threadStatusSchema>;

export const threadSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  /** The tokens of every turn that has ended in it. */
  usage: tokenUsageSchema,
  /** Who it is with: the default until its first message, which can choose another, and fixed from then on. */
  agent: threadAgentSchema,
  /** Where it is, chosen as its agent is; null for one from before there were environments, which is in the workspace itself. */
  environment: threadEnvironmentSchema.nullable(),
  /** The branch its agent works on, as last seen, or the one chosen until its files are copied; null for a new one until then, and without repositories. */
  branch: z.string().nullable(),
  status: threadStatusSchema
});
export type Thread = z.infer<typeof threadSchema>;

/** What was said in a thread. */
export const threadMessageSchema = z.object({
  id: z.uuid(),
  threadId: z.uuid(),
  role: z.enum(['user', 'assistant']),
  content: z.string(),
  createdAt: z.iso.datetime()
});
export type ThreadMessage = z.infer<typeof threadMessageSchema>;

/** The answer of `GET /api/threads/:id/unsaved-work`: what is lost with the thread, as nobody else has it. */
export const unsavedWorkSchema = z.object({
  /** Files and folders outside any repository, which nothing keeps but the thread. */
  otherFiles: z.int().nonnegative(),
  /** Files in repositories that are not committed. */
  changedFiles: z.int().nonnegative(),
  /** Commits that are not on GitHub. */
  unpushedCommits: z.int().nonnegative()
});
export type UnsavedWork = z.infer<typeof unsavedWorkSchema>;

/** The body of `POST /api/threads`. */
export const newThreadSchema = z.strictObject({ title: z.string().trim().min(1).max(200).optional() });
