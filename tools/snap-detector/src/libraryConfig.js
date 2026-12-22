// Resolves which folder the viewer treats as the kitbash library.
//
// Precedence: SNAP_LIBRARY_DIR environment variable, then `libraryDir` in
// config/local.json (git-ignored), then nothing — in which case the viewer
// behaves as before (bundled sample + drag-and-drop, no saving).
//
// Relative paths in config/local.json are resolved against the tool's root,
// not the current working directory, so the result doesn't depend on where
// the dev server was started from.

import fs from 'node:fs';
import path from 'node:path';

const ENV_VAR = 'SNAP_LIBRARY_DIR';

function readLocalConfig(toolRoot) {
  const file = path.join(toolRoot, 'config', 'local.json');
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`config/local.json is not valid JSON: ${error.message}`);
  }
}

/**
 * @returns {{ libraryDir: string|null, source: 'env'|'config'|null }}
 */
function resolveLibraryDir({ toolRoot, env = process.env } = {}) {
  let raw = null;
  let source = null;

  if (env[ENV_VAR]) {
    raw = env[ENV_VAR];
    source = 'env';
  } else {
    const config = readLocalConfig(toolRoot);
    if (config.libraryDir !== undefined) {
      if (typeof config.libraryDir !== 'string' || config.libraryDir === '') {
        throw new Error('config/local.json: "libraryDir" must be a non-empty string');
      }
      raw = config.libraryDir;
      source = 'config';
    }
  }

  if (raw === null) return { libraryDir: null, source: null };

  const libraryDir = path.resolve(toolRoot, raw);
  let stat;
  try {
    stat = fs.statSync(libraryDir);
  } catch {
    throw new Error(`Library folder does not exist: ${libraryDir} (from ${source === 'env' ? ENV_VAR : 'config/local.json'})`);
  }
  if (!stat.isDirectory()) {
    throw new Error(`Library path is not a folder: ${libraryDir}`);
  }
  return { libraryDir, source };
}

export { ENV_VAR, resolveLibraryDir };
