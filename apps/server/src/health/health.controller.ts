import type { Express, RequestHandler } from 'express';
import createError from 'http-errors';

import type { Controller } from '../transport/http/controller.interface.ts';
import type { HealthIndicator } from './health.interface.ts';

/** The health probe: the server is up when everything it is given to ask answers. */
export class HealthController implements Controller {
  readonly #indicators: readonly HealthIndicator[];

  constructor(indicators: readonly HealthIndicator[]) {
    this.#indicators = indicators;
  }

  addRoutes(app: Express): void {
    app.get('/health', this.#getHealth);
  }

  readonly #getHealth: RequestHandler = async (req, res) => {
    const started = performance.now();
    for (const indicator of this.#indicators) {
      try {
        indicator.check();
      } catch (cause) {
        throw createError(503, indicator.failureMessage, { expose: true, cause });
      }
    }
    const up = Object.fromEntries(this.#indicators.map(({ key }) => [key, 'up']));
    res.json({ status: 'ok', ...up, latencyMs: Math.round(performance.now() - started), timestamp: new Date().toISOString() });
  };
}
