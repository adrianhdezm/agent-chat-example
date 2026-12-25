import { describe, expect, it } from 'vitest';

import type { ThreadFile } from '@cortex/protocol';

import { type DraftAction, type DraftFile, draftReducer, emptyDraft, unsentIn } from '~/hooks/use-draft';

const draftAfter = (...actions: DraftAction[]) => actions.reduce(draftReducer, emptyDraft);

const fileOf = (filename: string): ThreadFile => ({ id: filename, filename, contentType: 'text/plain', size: 5 });
const [plan, later] = [fileOf('plan.txt'), fileOf('later.txt')];
const inBox = (file: ThreadFile, uploaded: ThreadFile | null): DraftFile => {
  return { key: file.id, name: file.filename, size: file.size, uploaded, error: null, source: null };
};

describe('draft', () => {
  it.each<[string, DraftAction[], string]>([
    ['is what was typed', [{ type: 'edited', text: 'hi' }], 'hi'],
    ['is nothing once it is sent', [{ type: 'edited', text: 'hi' }, { type: 'sent' }], ''],
    [
      'is what was set aside, with the message from the queue that took its place',
      [
        { type: 'edited', text: 'hi' },
        { type: 'edit_started', message: { commandId: 'a', content: 'later', files: [later] } }
      ],
      'hi\n\nlater'
    ],
    [
      'is what was set aside once that message is sent',
      [
        { type: 'edited', text: 'hi' },
        { type: 'edit_started', message: { commandId: 'a', content: 'later', files: [later] } },
        { type: 'sent' }
      ],
      'hi'
    ]
  ])('what is kept of it %s', (_case, actions, kept) => {
    expect(unsentIn(draftAfter(...actions)).text).toBe(kept);
  });

  it('keeps the files the server has, those set aside first, and none that is on its way', () => {
    const adding: DraftAction = { type: 'files_added', files: [inBox(plan, plan), inBox(fileOf('slow.txt'), null)] };
    const editing: DraftAction = { type: 'edit_started', message: { commandId: 'a', content: 'later', files: [later] } };

    expect(unsentIn(draftAfter(adding)).files).toEqual([plan]);
    expect(unsentIn(draftAfter(adding, editing)).files).toEqual([plan, later]);
    expect(unsentIn(draftAfter(adding, { type: 'sent' })).files).toEqual([]);
  });

  it('leaves the files in the box as earlier messages are brought back', () => {
    const adding: DraftAction = { type: 'files_added', files: [inBox(plan, plan)] };

    expect(unsentIn(draftAfter(adding, { type: 'recalled', messages: ['one'], step: -1 }))).toEqual({ text: '', files: [plan] });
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

    expect(unsentIn(draftAfter(back)).text).toBe('');
    expect(unsentIn(draftAfter(back, { type: 'edited', text: 'one more' })).text).toBe('one more');
  });
});
