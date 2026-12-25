import { createWriteStream, readdirSync } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import type { SentMessage, ThreadFile } from '@cortex/protocol';

import type { DbClient } from '../platform/database/client.ts';
import { ConflictError } from '../platform/errors/conflict.error.ts';
import { NotFoundError } from '../platform/errors/not-found.error.ts';
import { PendingWork } from '../platform/lib/pending-work.ts';
import { logger } from '../platform/logger.ts';
import { toPrompt } from './helpers/message-prompt.helper.ts';
import { ThreadFileDao } from './storage/thread-file.dao.ts';
import { type FilesOf, toFilesOf, toThreadFile } from './storage/thread-file.mapper.ts';
import type { ThreadFileModel } from './storage/thread-file.schema.ts';
import { ThreadDao } from './storage/thread.dao.ts';
import type { Workspace } from './workspace.service.ts';

export interface ThreadFileServiceOptions {
  readonly db: DbClient;
  readonly workspaceService: Workspace;
}

/** What is known of a file before what is in it has come. */
export type NewThreadFile = Pick<ThreadFile, 'filename' | 'contentType'>;

/** A file to be read, and where it is. */
export interface StoredFile {
  readonly file: ThreadFile;
  readonly path: string;
}

/**
 * The files the user gave the threads, to go with their messages: the only way to what is in them, which is on the disk, and to what is
 * known of them, which is in the database. Each is uploaded on its own, goes with no message until a `send` names it, and is gone with
 * its thread. What is in it is written before its row and removed after it, so that no row is without its file.
 */
export class ThreadFileService {
  readonly #threadDao: ThreadDao;
  readonly #fileDao: ThreadFileDao;
  readonly #workspaceService: Workspace;
  /** What is being removed from the disk, which the server waits for as it closes. */
  readonly #removing = new PendingWork();

  constructor({ db, workspaceService }: ThreadFileServiceOptions) {
    this.#threadDao = new ThreadDao(db);
    this.#fileDao = new ThreadFileDao(db);
    this.#workspaceService = workspaceService;
  }

  /**
   * Keeps a file with the thread, as it comes. Throws `NotFoundError` when there is no such thread, and `ConflictError` when the file
   * did not come whole; then nothing of it stays.
   */
  async add(threadId: string, { filename, contentType }: NewThreadFile, content: Readable): Promise<ThreadFile> {
    this.#requireThread(threadId);
    // In a folder of its own, so that two can have one name, which the agent is to see.
    const key = path.join(threadId, crypto.randomUUID(), filename);
    const file = this.#placeOf({ threadId, key });
    try {
      await mkdir(path.dirname(file), { recursive: true });
      const written = createWriteStream(file, { flags: 'wx' });
      await pipeline(content, written);
      // It can be deleted while the file comes.
      this.#requireThread(threadId);
      return toThreadFile(this.#fileDao.create({ threadId, key, filename, contentType, size: written.bytesWritten }));
    } catch (err) {
      // Also when it came whole and cannot be saved.
      await rm(path.dirname(file), { recursive: true, force: true });
      const isCutShort = err instanceof Error && 'code' in err && (err.code === 'ECONNRESET' || err.code === 'ERR_STREAM_PREMATURE_CLOSE');
      throw isCutShort ? new ConflictError(`${filename} did not come whole. Try it again.`) : err;
    }
  }

  /** Where a file is, to be read. Throws `NotFoundError` when the thread has no such file. */
  open(threadId: string, id: string): StoredFile {
    const file = this.#require(threadId, id);
    return { file: toThreadFile(file), path: this.#placeOf(file) };
  }

  /** Takes a file that goes with no message out of the thread. Throws `NotFoundError` when there is none, and `ConflictError` for one that was sent. */
  remove(threadId: string, id: string): void {
    const file = this.#require(threadId, id);
    if (file.commandId !== null) {
      throw new ConflictError(`${file.filename} was sent already.`);
    }
    this.#delete(file);
  }

  /**
   * The files a message is to have, by their ids. Throws `ConflictError`, which says why, for one that is gone or goes with another
   * message, unless that is one of `replaced`: those are about to leave the thread.
   */
  choose(threadId: string, ids: readonly string[], replaced: readonly string[] = []): ThreadFile[] {
    return [...new Set(ids)].map((id, index) => {
      const file = this.#fileDao.get({ id, threadId });
      if (!file) {
        throw new ConflictError(`File ${String(index + 1)} of this message is no longer in the thread. Remove it, then add it again.`);
      }
      if (file.commandId !== null && !replaced.includes(file.commandId)) {
        throw new ConflictError(`${file.filename} went with another message already. Remove it, then add it again.`);
      }
      return toThreadFile(file);
    });
  }

  /** Has the files go with a message, by the id of its `send`. */
  attach({ files, commandId }: Pick<SentMessage, 'files' | 'commandId'>): void {
    this.#fileDao.attach({ ids: files.map(({ id }) => id), commandId });
  }

  /** Takes the files of messages that left the thread, by the ids of their `send`s, out of it too, but for those that are kept, to be sent again. */
  release(threadId: string, sendIds: readonly string[], isKept: (id: string) => boolean): void {
    const files = this.#fileDao.listByThread({ threadId }).filter(({ commandId }) => commandId !== null && sendIds.includes(commandId));
    this.#fileDao.detach({ ids: files.map(({ id }) => id).filter(isKept) });
    const dropped = files.filter(({ id }) => !isKept(id));
    for (const file of dropped) {
      this.#delete(file);
    }
  }

  /** Finds the files of each message of the thread. */
  filesOf(threadId: string): FilesOf {
    return toFilesOf(this.#fileDao.listByThread({ threadId }));
  }

  /** A message as the thread's agent is given it, which finds the files where this says. */
  promptOf(threadId: string, { content, files }: Pick<SentMessage, 'content' | 'files'>): string {
    const placed = files.flatMap(({ id }) => this.#fileDao.get({ id, threadId }) ?? []);
    return toPrompt(
      content,
      placed.map((file) => ({ ...file, path: this.#placeOf(file) }))
    );
  }

  /**
   * Clears up what a server that was killed left: what is on the disk without a row, as it was on its way or being removed, goes, and
   * the files of messages that waited and were lost go with no message again. Called before a file can come, as one has no row until then.
   */
  removeLeftOvers(): void {
    this.#fileDao.detachUnsaid();
    for (const threadId of this.#workspaceService.threadsWithFiles()) {
      const folder = this.#workspaceService.filesFolder(threadId);
      const known = new Set(this.#fileDao.listByThread({ threadId }).map((file) => path.dirname(this.#placeOf(file))));
      const folders = this.#threadDao.get({ id: threadId }) ? readdirSync(folder).map((name) => path.join(folder, name)) : [folder];
      const leftOvers = folders.filter((place) => !known.has(place));
      for (const leftOver of leftOvers) {
        this.#removeFolder(leftOver);
      }
    }
  }

  /** Settles once what is being removed is gone. */
  close(): Promise<void> {
    return this.#removing.settled();
  }

  #requireThread(threadId: string): void {
    if (!this.#threadDao.get({ id: threadId })) {
      throw new NotFoundError('Thread', threadId);
    }
  }

  #require(threadId: string, id: string): ThreadFileModel {
    const file = this.#fileDao.get({ id, threadId });
    if (!file) {
      throw new NotFoundError('File', id);
    }
    return file;
  }

  #placeOf({ threadId, key }: Pick<ThreadFileModel, 'threadId' | 'key'>): string {
    return path.join(path.dirname(this.#workspaceService.filesFolder(threadId)), key);
  }

  #delete(file: ThreadFileModel): void {
    this.#fileDao.delete({ id: file.id });
    this.#removeFolder(path.dirname(this.#placeOf(file)));
  }

  #removeFolder(folder: string): void {
    this.#removing.add(
      rm(folder, { recursive: true, force: true }).catch((err: unknown) => {
        logger.error({ err, folder }, 'files not removed');
      })
    );
  }
}
