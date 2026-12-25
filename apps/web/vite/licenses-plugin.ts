import type { Plugin } from 'vite';

import { readLicenses } from './read-licenses.ts';

const FILE_NAME = 'licenses.json';

/** Puts the licenses of what Cortex runs beside the client, as `/licenses.json`: read as it is built, and on each request in `pnpm dev`. */
export function licensesPlugin(): Plugin {
  return {
    name: 'cortex:licenses',
    async generateBundle() {
      const licenses = await readLicenses();
      this.emitFile({ type: 'asset', fileName: FILE_NAME, source: JSON.stringify(licenses) });
    },
    configureServer({ middlewares }) {
      middlewares.use(`/${FILE_NAME}`, (_req, res, next) => {
        readLicenses().then((licenses) => {
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(licenses));
        }, next);
      });
    }
  };
}
