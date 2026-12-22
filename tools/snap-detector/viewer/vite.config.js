import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { libraryPlugin } from './libraryPlugin.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const toolRoot = path.resolve(here, '..');

export default defineConfig({
  root: here,
  publicDir: path.join(here, 'public'),
  plugins: [libraryPlugin({ toolRoot })],
  server: {
    port: 5183,
  },
});
