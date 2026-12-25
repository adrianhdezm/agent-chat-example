import { describe, expect, it } from 'vitest';

import { type DraftAction, draftReducer, emptyDraft, unsentText } from '~/hooks/use-draft';

const draftAfter = (...actions: DraftAction[]) => actions.reduce(draftReducer, emptyDraft);

describe('draft', () => {
  it.each<[string, DraftAction[], string]>([
    ['is what was typed', [{ type: 'edited', text: 'hi' }], 'hi'],
    ['is nothing once it is sent', [{ type: 'edited', text: 'hi' }, { type: 'sent' }], ''],
    [
      'is what was set aside, with the message from the queue that took its place',
      [
        { type: 'edited', text: 'hi' },
        { type: 'edit_started', message: { commandId: 'a', content: 'later' } }
      ],
      'hi\n\nlater'
    ],
    [
      'is what was set aside once that message is sent',
      [{ type: 'edited', text: 'hi' }, { type: 'edit_started', message: { commandId: 'a', content: 'later' } }, { type: 'sent' }],
      'hi'
    ]
  ])('what is kept of it %s', (_case, actions, kept) => {
    expect(unsentText(draftAfter(...actions))).toBe(kept);
  });
});
