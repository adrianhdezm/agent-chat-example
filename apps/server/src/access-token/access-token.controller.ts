import type { Express, RequestHandler } from 'express';
import createError from 'http-errors';
import { z } from 'zod';

import { accessTokenChangesSchema, newAccessTokenSchema } from '@cortex/protocol';

import type { Controller } from '../platform/transport/http/controller.interface.ts';
import type { AccessTokenService } from './access-token.service.ts';

const paramsSchema = z.strictObject({ id: z.uuid() });

/** The routes of the tokens. What is wrong with a body is not logged: it names the fields it has, and one can be the token by mistake. */
export class AccessTokenController implements Controller {
  readonly #accessTokenService: AccessTokenService;

  constructor(accessTokenService: AccessTokenService) {
    this.#accessTokenService = accessTokenService;
  }

  addRoutes(app: Express): void {
    app.get('/api/access-tokens', this.#listAccessTokens);
    app.post('/api/access-tokens', this.#createAccessToken);
    app.patch('/api/access-tokens/:id', this.#updateAccessToken);
    app.delete('/api/access-tokens/:id', this.#deleteAccessToken);
  }

  readonly #listAccessTokens: RequestHandler = async (req, res) => {
    res.json(this.#accessTokenService.list());
  };

  readonly #createAccessToken: RequestHandler = async (req, res) => {
    const body = newAccessTokenSchema.safeParse(req.body);
    if (!body.success) {
      throw createError(400, 'Invalid token', { expose: true });
    }
    res.status(201).json(this.#accessTokenService.create(body.data));
  };

  readonly #updateAccessToken: RequestHandler = async (req, res) => {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid token id', { expose: true, cause: z.flattenError(params.error) });
    }
    const body = accessTokenChangesSchema.safeParse(req.body);
    if (!body.success) {
      throw createError(400, 'Invalid token', { expose: true });
    }
    res.json(this.#accessTokenService.update(params.data.id, body.data));
  };

  readonly #deleteAccessToken: RequestHandler = async (req, res) => {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw createError(400, 'Invalid token id', { expose: true, cause: z.flattenError(params.error) });
    }
    this.#accessTokenService.delete(params.data.id);
    res.status(204).end();
  };
}
