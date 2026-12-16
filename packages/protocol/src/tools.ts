import { z } from 'zod';

/** What a tool was given, in the shape of the harness that made the call. */
export const toolInputSchema = z.record(z.string(), z.unknown());
export type ToolInput = z.infer<typeof toolInputSchema>;

/**
 * The names of the tools harnesses share, whatever each calls its own. A harness names a tool by its common name where it has one,
 * and by its own otherwise; the tool's input keeps the harness's own shape.
 */
export const commonToolNameSchema = z.enum(['bash', 'read', 'write', 'edit', 'glob', 'grep', 'webSearch', 'fileChange']);
export type CommonToolName = z.infer<typeof commonToolNameSchema>;

/**
 * The input of a `fileChange`: files a harness changed without a tool of its own for it, as Codex does when it applies a patch. The
 * one input whose shape every harness shares, as it has no native one.
 */
export const fileChangeInputSchema = z.object({
  changes: z.array(z.object({ path: z.string(), kind: z.enum(['added', 'updated', 'deleted']) }))
});
export type FileChangeInput = z.infer<typeof fileChangeInputSchema>;

/** `running` until it finishes; one still running when its turn ended was cut short. */
export const toolCallStatusSchema = z.enum(['running', 'done', 'failed']);
export type ToolCallStatus = z.infer<typeof toolCallStatusSchema>;

/** A tool call as it is kept with its thread: what went in, and how it ended, but not what came out. */
export const threadToolCallSchema = z.object({
  /** The harness's id for the call, which a later turn can use again. */
  toolUseId: z.string(),
  /** The tool's common name, one of `CommonToolName`, or the harness's own for a tool that has none. */
  toolName: z.string(),
  /** The harness's own name for the tool. */
  nativeToolName: z.string(),
  toolInput: toolInputSchema,
  status: toolCallStatusSchema,
  /** The last message of the thread when the call started, which says where among them it belongs. */
  lastMessageId: z.uuid().nullable(),
  /** How many turns of the thread had ended by then, which says where among those after the same message it belongs. */
  turnsBefore: z.int().nonnegative()
});
export type ThreadToolCall = z.infer<typeof threadToolCallSchema>;
