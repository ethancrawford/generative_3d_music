// Vite plugin: mounts the library API on the dev server under /api.
// Dev-server only — the production build is static and has no saving.

import { createLibraryMiddleware } from '../src/libraryApi.js';
import { resolveLibraryDir } from '../src/libraryConfig.js';

export function libraryPlugin({ toolRoot }) {
  return {
    name: 'snap-detector-library',
    configureServer(server) {
      const { libraryDir, source } = resolveLibraryDir({ toolRoot });

      // Always answer /api/status so the viewer can tell "no library
      // configured" apart from "server not running the API".
      const library = libraryDir ? createLibraryMiddleware({ libraryDir }) : null;
      server.middlewares.use('/api', (req, res, next) => {
        const pathname = new URL(req.url, 'http://localhost').pathname;
        if (req.method === 'GET' && pathname === '/status') {
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify({ configured: Boolean(libraryDir), source }));
          return;
        }
        if (!library) return next();
        return library(req, res, next);
      });

      if (libraryDir) {
        server.config.logger.info(`  snap-detector library: ${libraryDir} (${source})`);
      } else {
        server.config.logger.info('  snap-detector library: not configured (drag-and-drop only; reviews cannot be saved)');
      }
    },
  };
}
