import { describe, expect, it } from 'vitest';

import { fileNameSchema } from '../src/index.ts';

describe('thread-file', () => {
  it.each(['notes.md', 'Bildschirmfoto 2026.png', '.env.example', '名'.repeat(85)])('takes %s as the name of a file', (name) => {
    expect(fileNameSchema.safeParse(name).success).toBe(true);
  });

  it.each([
    ['none', ''],
    ['the folder itself', '.'],
    ['the folder above', '..'],
    ['a path', 'notes/today.md'],
    ['a line break', 'notes\n.md'],
    ['more than 255 bytes', '名'.repeat(86)]
  ])('refuses a name that is or has %s', (_case, name) => {
    expect(fileNameSchema.safeParse(name).success).toBe(false);
  });
});
