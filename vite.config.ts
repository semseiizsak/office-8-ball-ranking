import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, Plugin} from 'vite';

/** The party's short links, as vercel.json rewrites them in production. */
const partyLinks = (): Plugin => ({
  name: 'party-links',
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      const [pathname, query] = (req.url ?? '').split('?');
      if (['/buli', '/fal', '/szervezo', '/arcok'].includes(pathname.replace(/\/$/, ''))) {
        req.url = `/party.html${query ? `?${query}` : ''}`;
      }
      next();
    });
  },
});

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), partyLinks()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      rollupOptions: {
        // The default build only picks up index.html; the kiosk display is a
        // second, separate entry that needs listing explicitly to ship at all.
        input: {
          main: path.resolve(__dirname, 'index.html'),
          kiosk: path.resolve(__dirname, 'kiosk.html'),
          // The Christmas party: phones, organiser and LED wall.
          party: path.resolve(__dirname, 'party.html'),
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
