import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    projects: [
      { extends: true, test: { name: 'unit', include: ['tests/unit/**/*.test.ts'], setupFiles: ['tests/setup-unit.ts'] } },
      {
        extends: true,
        plugins: [tailwindcss(), react()],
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
