import { z } from 'zod';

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
