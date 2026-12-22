import type { Express } from 'express';

/** What answers the requests for one resource. */
export interface Controller {
  addRoutes(app: Express): void;
}
