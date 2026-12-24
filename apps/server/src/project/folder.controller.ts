import type { Express, RequestHandler } from 'express';
import createError from 'http-errors';
import { z } from 'zod';

import { folderQuerySchema } from '@cortex/protocol';

import type { Controller } from '../platform/transport/http/controller.interface.ts';
import type { FolderService } from './folder.service.ts';

/** The route that looks into the folders of the machine the server runs on. */
export class FolderController implements Controller {
  readonly #folderService: FolderService;

  constructor(folderService: FolderService) {
    this.#folderService = folderService;
  }

  addRoutes(app: Express): void {
    app.get('/api/folders', this.#listFolders);
  }

  readonly #listFolders: RequestHandler = async (req, res) => {
    const query = folderQuerySchema.safeParse(req.query);
    if (!query.success) {
      throw createError(400, 'Invalid folder', { expose: true, cause: z.flattenError(query.error) });
    }
    res.json(this.#folderService.list(query.data.folder));
  };
}
