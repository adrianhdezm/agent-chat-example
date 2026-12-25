import type { Express, RequestHandler } from 'express';
import createError from 'http-errors';
import { z } from 'zod';

import { MAX_FILE_BYTES, fileNameSchema } from '@cortex/protocol';

import type { Controller } from '../platform/transport/http/controller.interface.ts';
import type { ThreadFileService } from './thread-file.service.ts';
import { UNKNOWN_CONTENT_TYPE } from './thread.constants.ts';

const paramsSchema = z.strictObject({ id: z.uuid() });
const fileParamsSchema = z.strictObject({ id: z.uuid(), fileId: z.uuid() });
const querySchema = z.strictObject({ name: fileNameSchema });
/** What the browser says the file is, without what it says besides, such as how a text is encoded. */
const contentTypeSchema = z
  .string()
  .transform((type) => type.split(';', 1)[0]?.trim().toLowerCase())
  .pipe(z.string().regex(/^[\w.+-]{1,60}\/[\w.+-]{1,90}$/));

/**
 * The routes of the files that go with the messages of a thread. The body of an upload is the file itself, whatever it is, so this is
 * one of the raw controllers: a parser before it would read a file that is JSON.
 */
export class ThreadFileController implements Controller {
  readonly #fileService: ThreadFileService;

  constructor(fileService: ThreadFileService) {
    this.#fileService = fileService;
  }

  addRoutes(app: Express): void {
    app.post('/api/threads/:id/files', this.#addFile);
    app.get('/api/threads/:id/files/:fileId', this.#getFile);
    app.delete('/api/threads/:id/files/:fileId', this.#deleteFile);
  }

  readonly #addFile: RequestHandler = async (req, res) => {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid thread id', { expose: true, cause: z.flattenError(params.error) });
    }
    const query = querySchema.safeParse(req.query);
    if (!query.success) {
      throw createError(400, 'Invalid file name', { expose: true, cause: z.flattenError(query.error) });
    }
    // Node reads no more of a body than this says, so it is all there is to check.
    const size = Number(req.headers['content-length'] ?? Number.NaN);
    if (Number.isNaN(size)) {
      throw createError(411, 'The size of the file is missing', { expose: true });
    }
    if (size > MAX_FILE_BYTES) {
      throw createError(413, `The file is larger than ${String(MAX_FILE_BYTES / 1024 / 1024)} MB`, { expose: true });
    }
    const contentType = contentTypeSchema.safeParse(req.headers['content-type']).data ?? UNKNOWN_CONTENT_TYPE;
    const file = await this.#fileService.add(params.data.id, { filename: query.data.name, contentType }, req);
    res.status(201).json(file);
  };

  readonly #getFile: RequestHandler = async (req, res) => {
    const params = fileParamsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid file id', { expose: true, cause: z.flattenError(params.error) });
    }
    const { file, path } = this.#fileService.open(params.data.id, params.data.fileId);
    // The file is anybody's: opened by itself it is downloaded, as a page or an SVG could run a script as one of the app's own. The
    // browser is to take it for nothing else than what it is said to be. The client can still show a picture of it, and an SVG has its own styles there.
    res.attachment(file.filename).type(file.contentType).set({
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      'Cross-Origin-Resource-Policy': 'same-origin'
    });
    // What is in a file never changes. The folder of the files has a dot at its start, which Express would refuse.
    res.sendFile(path, { dotfiles: 'allow', immutable: true, maxAge: '1y' });
  };

  readonly #deleteFile: RequestHandler = async (req, res) => {
    const params = fileParamsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid file id', { expose: true, cause: z.flattenError(params.error) });
    }
    this.#fileService.remove(params.data.id, params.data.fileId);
    res.status(204).end();
  };
}
