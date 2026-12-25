import { z } from 'zod';

/** The largest file a message can have with it. The client checks it too, before it sends one. */
export const MAX_FILE_BYTES = 25 * 1024 * 1024;

/** The most files one message can have with it. */
export const MAX_MESSAGE_FILES = 10;

/** The most bytes the name of a file may have: what the file systems take. */
const MAX_FILE_NAME_BYTES = 255;

/** What would lead to another folder, or break the line an agent is told the file in. */
const UNSAFE_IN_NAME = /[/\p{Cc}\p{Zl}\p{Zp}]/u;

/** How many bytes a text takes in UTF-8, in which each character has one to four. */
function bytesIn(text: string): number {
  return Array.from(text).reduce((bytes, character) => {
    const code = character.codePointAt(0) ?? 0;
    return bytes + 1 + Number(code > 0x7f) + Number(code > 0x7ff) + Number(code > 0xffff);
  }, 0);
}

/** The name of a file, as it was on the computer it comes from: a name alone, and no path. */
export const fileNameSchema = z
  .string()
  .min(1)
  .refine((name) => bytesIn(name) <= MAX_FILE_NAME_BYTES && !UNSAFE_IN_NAME.test(name))
  .refine((name) => name !== '.' && name !== '..');

/**
 * A file the user gave a thread, to go with a message. It is uploaded first, on its own, and a `send` then names it by its id. What
 * is in it is at `/api/threads/<thread id>/files/<id>`.
 */
export const threadFileSchema = z.object({
  id: z.uuid(),
  filename: fileNameSchema,
  /** As the browser that sent it said, such as `image/png`: nobody checked it. */
  contentType: z.string(),
  /** In bytes. */
  size: z.int().nonnegative()
});
export type ThreadFile = z.infer<typeof threadFileSchema>;
