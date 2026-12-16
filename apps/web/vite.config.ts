import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// Routing is code-based (src/app/router.tsx); the router-plugin is for
// file-based routes and would require a src/routes dir (added later if used).
const apiTarget = `http://localhost:${process.env.PRIME_PORT ?? 8080}`;

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectRegister: false,
      devOptions: { enabled: false },
    }),
  ],
  server: {
    port: 5173,
    proxy: {
      '/api': apiTarget,
      '/ics': apiTarget,
      '/healthz': apiTarget,
    },
  },
});
