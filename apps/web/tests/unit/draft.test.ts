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

  it('goes back through what was sent and forward again, to the empty box', () => {
    const messages = ['one', 'two'];
    const back: DraftAction = { type: 'recalled', messages, step: -1 };
    const forward: DraftAction = { type: 'recalled', messages, step: 1 };

    expect(draftAfter(back).text).toBe('two');
    expect(draftAfter(back, back).text).toBe('one');
    expect(draftAfter(back, back, back).text).toBe('one');
    expect(draftAfter(back, back, forward).text).toBe('two');
    expect(draftAfter(back, forward)).toEqual(emptyDraft);
  });

  it('keeps an earlier message only once it was changed', () => {
    const back: DraftAction = { type: 'recalled', messages: ['one'], step: -1 };

    expect(unsentText(draftAfter(back))).toBe('');
    expect(unsentText(draftAfter(back, { type: 'edited', text: 'one more' }))).toBe('one more');
  });
});
