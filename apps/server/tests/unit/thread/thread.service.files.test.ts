import { globSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { WorkspaceService } from '../../../src/thread/workspace.service.ts';
import { turnEnded } from '../../utils/fake-harness.ts';
import { closeTestDbs, opened, setUp } from '../../utils/thread-setup.ts';

const ONE = '0b6f6a2e-3c1d-4f5e-8a9b-1c2d3e4f5a01';
const TWO = '0b6f6a2e-3c1d-4f5e-8a9b-1c2d3e4f5a02';

describe('thread.service, with files', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'files-test-'));
  });
  afterEach(() => {
    closeTestDbs();
    rmSync(root, { recursive: true, force: true });
  });

  /** A thread whose files are on the disk, and a way to give it one. */
  function withFiles() {
    const thread = setUp({ workspace: new WorkspaceService(root) });
    const { fileService, threadId } = thread;
    const add = (name: string) => fileService.add(threadId, { filename: name, contentType: 'text/plain' }, Readable.from([name]));
    /** Where a file is by now, by its name; nothing once it is gone. */
    const pathOf = (name: string) => globSync(path.join(root, '.files', threadId, '*', name))[0];
    return { ...thread, add, pathOf };
  }

  it('gives the agent a message with where its files are, and the clients with what they are, in the order they were given', async () => {
    const { add, agents, events, liveThread, pathOf } = withFiles();
    const [first, second] = [await add('a.txt'), await add('b.txt')];

    liveThread.send('Compare them', { fileIds: [second.id, first.id] });

    const added = events.find((event) => event.type === 'message_added');
    expect(added).toMatchObject({ message: { content: 'Compare them', files: [second, first] } });
    expect(agents[0]?.sent[0]).toMatch(/^Compare them\n\n/);
    expect(agents[0]?.sent[0]).toContain(`- ${pathOf('b.txt') ?? ''} (text/plain, 5 bytes)\n- ${pathOf('a.txt') ?? ''}`);
    expect(opened(liveThread)).toMatchObject({ messages: [{ files: [second, first] }] });
  });

  it('names a thread for the files of a first message that says nothing, and forgets the name as that is rewound', async () => {
    const { add, agents, daos, lastEventIs, liveThread, messagesOf, threadId } = withFiles();
    const file = await add('a.txt');
    daos.threadDao.update({ id: threadId, title: 'New Thread', hasOwnTitle: false });

    liveThread.send('', { fileIds: [file.id] });
    expect(daos.threadDao.get({ id: threadId })?.title).toBe('a.txt');
    agents[0]?.emit(turnEnded());
    await lastEventIs('turn_ended');
    liveThread.rewind(messagesOf(threadId)[0]?.id ?? '');

    expect(daos.threadDao.get({ id: threadId })?.title).toBe('New Thread');
  });

  it('refuses a message with a file that is gone or went with another, and changes nothing', async () => {
    const { add, liveThread, messagesOf, threadId } = withFiles();
    const file = await add('a.txt');
    liveThread.send('one', { fileIds: [file.id] });

    expect(() => {
      liveThread.send('two', { fileIds: [file.id] });
    }).toThrow('went with another message');
    expect(() => {
      liveThread.send('two', { fileIds: [TWO] });
    }).toThrow('no longer in the thread');

    expect(messagesOf(threadId)).toHaveLength(1);
    expect(opened(liveThread)).toMatchObject({ queuedMessages: [] });
  });

  it('takes the files of a message that is rewound out of the thread, but for those the message in its place has', async () => {
    const { add, agents, lastEventIs, liveThread, messagesOf, pathOf, threadId } = withFiles();
    const [kept, dropped] = [await add('kept.txt'), await add('dropped.txt')];
    liveThread.send('one', { commandId: ONE, fileIds: [kept.id, dropped.id] });
    agents[0]?.emit(turnEnded());
    await lastEventIs('turn_ended');

    liveThread.send('one, corrected', { commandId: TWO, fileIds: [kept.id], rewindTo: messagesOf(threadId)[0]?.id ?? '' });

    expect(opened(liveThread)).toMatchObject({ messages: [{ content: 'one, corrected', files: [kept] }] });
    expect(pathOf('kept.txt')).toBeDefined();
    await vi.waitFor(() => {
      expect(pathOf('dropped.txt')).toBeUndefined();
    });
  });

  it('keeps the files of a message taken out of the queue to be sent again, and else takes them out with it', async () => {
    const { add, events, liveThread, pathOf } = withFiles();
    const file = await add('a.txt');
    liveThread.send('one');
    liveThread.send('two', { commandId: ONE, fileIds: [file.id] });
    expect(events.at(-1)).toMatchObject({ type: 'message_queued', files: [file] });

    liveThread.unqueue(ONE, true);
    liveThread.send('two, corrected', { commandId: TWO, fileIds: [file.id] });
    expect(events.at(-1)).toMatchObject({ type: 'message_queued', content: 'two, corrected', files: [file] });

    liveThread.unqueue(TWO);
    await vi.waitFor(() => {
      expect(pathOf('a.txt')).toBeUndefined();
    });
  });

  it('keeps nothing of a file that came whole and cannot be saved, as its thread is gone by then', async () => {
    const { daos, fileService, threadId } = withFiles();
    const content = new Readable({
      read() {
        daos.threadDao.delete({ id: threadId });
        this.push('all of it');
        this.push(null);
      }
    });

    await expect(fileService.add(threadId, { filename: 'a.txt', contentType: 'text/plain' }, content)).rejects.toThrow('Thread not found');

    expect(globSync(path.join(root, '.files', '*', '*'))).toEqual([]);
  });

  it('clears up what a killed server left: folders no file has, and files of messages that were never said', async () => {
    // Arrange
    const { add, daos, fileService, liveThread, pathOf, threadId } = withFiles();
    const [said, waiting] = [await add('said.txt'), await add('waiting.txt')];
    liveThread.send('one', { fileIds: [said.id] });
    liveThread.send('two', { fileIds: [waiting.id] });
    const foldersOf = (id: string) => path.join(root, '.files', id);
    mkdirSync(path.join(foldersOf(threadId), ONE));
    mkdirSync(path.join(foldersOf(TWO), ONE), { recursive: true });

    // Act
    fileService.removeLeftOvers();
    await fileService.close();

    // Assert
    expect(readdirSync(foldersOf(threadId))).toHaveLength(2);
    expect(readdirSync(path.join(root, '.files'))).toEqual([threadId]);
    expect(daos.threadDao.get({ id: threadId })).not.toBeNull();
    fileService.remove(threadId, waiting.id);
    expect(() => {
      fileService.remove(threadId, said.id);
    }).toThrow('was sent already');
    expect(pathOf('said.txt')).toBeDefined();
  });

  it('keeps nothing of a file that does not come whole', async () => {
    const { fileService, threadId } = withFiles();
    const cut = new Readable({
      read() {
        this.push('half');
        this.destroy(Object.assign(new Error('aborted'), { code: 'ECONNRESET' }));
      }
    });

    await expect(fileService.add(threadId, { filename: 'a.txt', contentType: 'text/plain' }, cut)).rejects.toThrow('did not come whole');

    expect(readdirSync(path.join(root, '.files', threadId))).toEqual([]);
  });
});
