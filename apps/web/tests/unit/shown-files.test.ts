import { describe, expect, it } from 'vitest';

import { noOpenThread } from '~/state/open-thread/open-thread.reducer';
import { noShownFiles, shownFilesReducer } from '~/state/shown-files/shown-files.reducer';
import { areShown, filesStillThere } from '~/state/shown-files/shown-files.selectors';

const fileOf = (filename: string) => ({ id: filename, filename, contentType: 'text/plain', size: 5 });
const [plan, photo] = [fileOf('plan.txt'), fileOf('photo.png')];

describe('shown-files', () => {
  it('shows files in place of others, until they are hidden or another thread is opened', () => {
    const opened = shownFilesReducer(noShownFiles, { type: 'thread_opened', threadId: 'a' });
    const shown = shownFilesReducer(opened, { type: 'shown', files: [plan, photo], areSent: true });

    expect(areShown(shown, [plan, photo])).toBe(true);
    expect(areShown(shown, [plan])).toBe(false);
    expect(shownFilesReducer(shown, { type: 'shown', files: [photo], areSent: false }).files).toEqual([photo]);
    expect(shownFilesReducer(shown, { type: 'hidden' }).files).toEqual([]);
    expect(shownFilesReducer(shown, { type: 'thread_opened', threadId: 'a' })).toBe(shown);
    expect(shownFilesReducer(shown, { type: 'thread_opened', threadId: 'b' })).toEqual({ ...noShownFiles, threadId: 'b' });
  });

  it('has those of a message for as long as it is in the thread or waits, and one of the message box all along', () => {
    const files = [plan, photo];
    const queuedMessages = [{ content: '', files, commandId: 'one', isNext: false }];

    expect(filesStillThere({ files, areSent: true }, noOpenThread)).toEqual([]);
    expect(filesStillThere({ files, areSent: true }, { ...noOpenThread, queuedMessages })).toEqual(files);
    expect(
      filesStillThere({ files, areSent: true }, { ...noOpenThread, entries: [{ role: 'user', content: '', files: [photo] }] })
    ).toEqual([photo]);
    expect(filesStillThere({ files, areSent: false }, noOpenThread)).toEqual(files);
  });
});
