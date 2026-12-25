import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { playwright } from '@vitest/browser-playwright';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** Has a wide picture for every file of a thread, as an `img` asks for it by itself. One whose id ends in 0 cannot be shown. */
const pictures: Plugin = {
  name: 'pictures',
  configureServer: ({ middlewares }) => {
    middlewares.use((req, res, next) => {
      if (!/^\/api\/threads\/[^/]+\/files\/[^/]+$/.test(req.url ?? '')) {
        next();
        return;
      }
      res.setHeader('Content-Type', 'image/svg+xml');
      res.end(req.url?.endsWith('0') === true ? 'broken' : '<svg xmlns="http://www.w3.org/2000/svg" width="3000" height="1500"/>');
    });
  }
};

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    projects: [
      { extends: true, test: { name: 'unit', include: ['tests/unit/**/*.test.ts'], setupFiles: ['tests/setup-unit.ts'] } },
      {
        extends: true,
        plugins: [tailwindcss(), react(), pictures],
        // Scans the app up front: a dependency found only once a test runs is pre-bundled then, leaving two copies of React.
        optimizeDeps: { entries: ['src/main.tsx', 'tests/browser/**/*.test.tsx'] },
        test: {
          name: 'browser',
          include: ['tests/browser/**/*.test.tsx'],
          setupFiles: ['tests/setup.ts'],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            // As wide as a desktop: on a phone the sidebar is closed until it is asked for.
            viewport: { width: 1280, height: 720 },
            instances: [{ browser: 'chromium' }]
          }
        }
      }
    ]
  }
});
