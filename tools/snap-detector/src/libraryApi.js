import fs from 'node:fs/promises';
import path from 'node:path';
import { validateReview } from './review.js';

/**
 * Serves a folder of kitbash parts to the viewer and saves review files back
 * into it. Node only. Written as a plain Connect-style handler so it can be
 * mounted on the viewer's Vite dev server (one process, one command) or on
 * any http server - it doesn't know or care where `libraryDir` came from.
 *
 *   GET  /parts                  list models, with their sidecar/review if present
 *   GET  /file?path=<relative>   a .glb, .gltf or .json under the library
 *   PUT  /review?path=<model>    write <stem>.review.json next to that model
 *
 * Paths are relative to `libraryDir`, written with forward slashes. Mounted
 * with `server.middlewares.use('/api', handler)`, Connect strips the `/api`
 * prefix, which is why the routes above don't carry it.
 *
 * This reads and writes files on disk from a browser request, so it's
 * deliberately narrow: nothing outside the library is reachable (including via
 * symlinks), only model/JSON files are served, the only thing that can be
 * written is a review file, and request bodies are capped.
 */

const MODEL_EXTENSIONS = new Set(['.glb', '.gltf']);
const CONTENT_TYPES = {
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.json': 'application/json',
};
const SIDECAR_SUFFIX = '.detected.json';
const REVIEW_SUFFIX = '.review.json';
const SKIPPED_DIRECTORIES = new Set(['node_modules']);
const MAX_BODY_BYTES = 1_000_000;

class LibraryError extends Error {
  constructor(status, message, details) {
    super(message);
    this.name = 'LibraryError';
    this.status = status;
    this.details = details;
  }
}

const toPosix = (p) => p.split(path.sep).join('/');

/** Last-modified time in ms, or null if the file doesn't exist. */
async function modifiedTime(filePath) {
  try {
    return (await fs.stat(filePath)).mtimeMs;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Path safety
// ---------------------------------------------------------------------------

function isOutside(root, target) {
  const relative = path.relative(root, target);
  return (
    relative === '' ||
    relative === '..' ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  );
}

/** Where `target` really is on disk, even if it doesn't exist yet (resolves its nearest existing parent). */
async function realLocation(target) {
  try {
    return await fs.realpath(target);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return path.join(await realLocation(path.dirname(target)), path.basename(target));
  }
}

/**
 * Resolve a client-supplied relative path to an absolute one, refusing
 * anything that lands outside the library - by `..`, an absolute path, or a
 * symlink pointing out.
 */
async function resolveInside(libraryDir, relativePath) {
  if (typeof relativePath !== 'string' || relativePath === '' || relativePath.includes('\0')) {
    throw new LibraryError(400, 'a "path" parameter is required');
  }

  const root = path.resolve(libraryDir);
  const target = path.resolve(root, relativePath);
  if (isOutside(root, target)) throw new LibraryError(403, 'path is outside the library');

  let realRoot;
  try {
    realRoot = await fs.realpath(root);
  } catch {
    throw new LibraryError(500, 'library directory not found');
  }
  if (isOutside(realRoot, await realLocation(target))) {
    throw new LibraryError(403, 'path is outside the library');
  }
  return target;
}

// ---------------------------------------------------------------------------
// Operations
// ---------------------------------------------------------------------------

/**
 * Every model under the library, with its detector sidecar and review file if
 * they exist. A sidecar belongs to the model beside it with the same stem,
 * which is where `snap-detect` writes it by default. Hidden folders and
 * node_modules are skipped.
 */
async function scanLibrary(libraryDir) {
  const root = path.resolve(libraryDir);
  try {
    if (!(await fs.stat(root)).isDirectory()) throw new Error('not a directory');
  } catch {
    throw new LibraryError(500, 'library directory not found');
  }

  const parts = [];

  async function walk(directory) {
    for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const fullPath = path.join(directory, entry.name);

      if (entry.isDirectory()) {
        if (!SKIPPED_DIRECTORIES.has(entry.name)) await walk(fullPath);
        continue;
      }
      const extension = path.extname(entry.name);
      if (!entry.isFile() || !MODEL_EXTENSIONS.has(extension.toLowerCase())) continue;

      const stem = path.basename(entry.name, extension);
      const sidecar = path.join(directory, stem + SIDECAR_SUFFIX);
      const review = path.join(directory, stem + REVIEW_SUFFIX);
      const [sidecarModified, reviewModified] = await Promise.all([modifiedTime(sidecar), modifiedTime(review)]);
      const relative = (p) => toPosix(path.relative(root, p));

      parts.push({
        id: relative(fullPath),
        name: stem,
        modelPath: relative(fullPath),
        sidecarPath: sidecarModified !== null ? relative(sidecar) : null,
        reviewPath: reviewModified !== null ? relative(review) : null,
        // Last-modified times (ms), so a client re-scanning the library can
        // reload only the files that changed.
        sidecarModified,
        reviewModified,
      });
    }
  }

  await walk(root);
  return parts.sort((a, b) => a.modelPath.localeCompare(b.modelPath));
}

async function readServedFile(libraryDir, relativePath) {
  const target = await resolveInside(libraryDir, relativePath);
  const contentType = CONTENT_TYPES[path.extname(target).toLowerCase()];
  if (!contentType) throw new LibraryError(403, 'this file type is not served');

  try {
    return { bytes: await fs.readFile(target), contentType };
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'EISDIR') throw new LibraryError(404, 'file not found');
    throw error;
  }
}

/**
 * Write `<stem>.review.json` beside the model at `modelPath`. The document is
 * validated first, and written via a temp file and rename so an interrupted
 * save can't leave a half-written review behind.
 *
 * @returns {Promise<string>} the review file's path, relative to the library
 */
async function writeReview(libraryDir, modelPath, doc) {
  const modelAbsolute = await resolveInside(libraryDir, modelPath);

  const extension = path.extname(modelAbsolute);
  if (!MODEL_EXTENSIONS.has(extension.toLowerCase())) {
    throw new LibraryError(400, 'path must point at a .glb or .gltf model');
  }
  try {
    if (!(await fs.stat(modelAbsolute)).isFile()) throw new Error('not a file');
  } catch {
    throw new LibraryError(404, 'model not found');
  }

  const validation = validateReview(doc);
  if (!validation.valid) throw new LibraryError(400, 'invalid review', validation.errors);

  const reviewAbsolute = path.join(
    path.dirname(modelAbsolute),
    path.basename(modelAbsolute, extension) + REVIEW_SUFFIX
  );
  const temporary = `${reviewAbsolute}.${process.pid}.${Date.now()}.tmp`;
  try {
    await fs.writeFile(temporary, `${JSON.stringify(doc, null, 2)}\n`);
    await fs.rename(temporary, reviewAbsolute);
  } catch (error) {
    await fs.rm(temporary, { force: true });
    throw error;
  }

  return toPosix(path.relative(path.resolve(libraryDir), reviewAbsolute));
}

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function sendError(res, error) {
  if (error instanceof LibraryError) {
    return sendJson(res, error.status, { error: error.message, ...(error.details && { details: error.details }) });
  }
  console.error('[library]', error);
  return sendJson(res, 500, { error: 'internal error' });
}

/**
 * The body is always read to its end, even once over the limit, so the client
 * gets a clean 413 rather than a reset connection.
 */
function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;

    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        tooLarge = true;
      } else if (!tooLarge) {
        chunks.push(chunk);
      }
    });
    req.on('error', reject);
    req.on('end', () => {
      if (tooLarge) return reject(new LibraryError(413, 'request body too large'));
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new LibraryError(400, 'body must be valid JSON'));
      }
    });
  });
}

const ROUTES = new Set(['/parts', '/file', '/review']);

function createLibraryMiddleware({ libraryDir }) {
  return async function libraryMiddleware(req, res, next) {
    const url = new URL(req.url, 'http://localhost');
    if (!ROUTES.has(url.pathname)) return next();

    try {
      const queryPath = url.searchParams.get('path');

      if (req.method === 'GET' && url.pathname === '/parts') {
        return sendJson(res, 200, { parts: await scanLibrary(libraryDir) });
      }

      if (req.method === 'GET' && url.pathname === '/file') {
        const { bytes, contentType } = await readServedFile(libraryDir, queryPath);
        res.statusCode = 200;
        res.setHeader('Content-Type', contentType);
        res.setHeader('Cache-Control', 'no-store');
        return res.end(bytes);
      }

      if (req.method === 'PUT' && url.pathname === '/review') {
        const doc = await readJsonBody(req);
        const reviewPath = await writeReview(libraryDir, queryPath, doc);
        return sendJson(res, 200, { reviewPath });
      }

      throw new LibraryError(405, 'method not allowed');
    } catch (error) {
      return sendError(res, error);
    }
  };
}

export { LibraryError, scanLibrary, resolveInside, readServedFile, writeReview, createLibraryMiddleware };
