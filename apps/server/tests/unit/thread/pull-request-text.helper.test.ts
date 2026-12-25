import { describe, expect, it } from 'vitest';

import { pullRequestText } from '../../../src/thread/helpers/pull-request-text.helper.ts';

describe('pull-request-text.helper', () => {
  it.each([
    ['one commit, as it says', ['Fix it\n\nIt was\nwrong.\n'], { title: 'Fix it', body: 'It was\nwrong.' }],
    ['one without a body', ['Fix it\n'], { title: 'Fix it', body: '' }],
    ['several, with a list of them', ['Fix it\n\nIt was wrong.', 'Test it\n'], { title: 'Fix it', body: '- Fix it\n- Test it' }]
  ])('is of %s', (_what, messages, text) => {
    expect(pullRequestText(messages)).toEqual(text);
  });
});
