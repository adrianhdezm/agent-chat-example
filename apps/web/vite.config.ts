import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { defineConfig, loadEnv } from 'vite';

import { licensesPlugin } from './vite/licenses-plugin.ts';

export default defineConfig(({ command, mode }) => {
  // The root .env is the server's; only its port is read here, and nothing from it reaches the client.
  const { PORT: serverPort } = loadEnv(mode, path.resolve(import.meta.dirname, '../..'), 'PORT');
  if (command === 'serve' && !serverPort) {
    throw new Error('PORT is not set: copy .env.example to .env');
  }
  const target = `http://127.0.0.1:${serverPort ?? ''}`;
  return {
    plugins: [tailwindcss(), react(), licensesPlugin()],
    resolve: { tsconfigPaths: true },
    server: {
      port: 5173,
      strictPort: true,
      proxy: { '/api': target, '/ws': { target, ws: true } }
    }
  };
});
