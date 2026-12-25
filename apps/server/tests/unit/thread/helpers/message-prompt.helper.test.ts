import { describe, expect, it } from 'vitest';

import { toPrompt } from '../../../../src/thread/helpers/message-prompt.helper.ts';
import { FILES_TEXT } from '../../../../src/thread/thread.constants.ts';

const file = { path: '/files/a plan.pdf', contentType: 'application/pdf', size: 12 };

describe('message-prompt.helper', () => {
  it.each([
    ['a message as it was typed when it has no files', '/review this', [], '/review this'],
    [
      'where each file is after what the message says',
      'Read it',
      [file],
      `Read it\n\n${FILES_TEXT}\n- ${file.path} (application/pdf, 12 bytes)`
    ],
    ['the files alone when the message says nothing', '', [file], `${FILES_TEXT}\n- ${file.path} (application/pdf, 12 bytes)`]
  ])('gives %s', (_case, content, files, prompt) => {
    expect(toPrompt(content, files)).toBe(prompt);
  });
});
