import fs from 'node:fs/promises';
import path from 'node:path';
import { scanLibrary } from './libraryApi.js';
import { loadGltfGeometries } from './loadGltfFile.js';
import { validateSidecar } from './schema.js';
import { validateReview } from './review.js';
import { approvedSnapPoints, entryIdFor, boundingSizeOf, mergeLibrary } from './libraryEntry.js';

/** Where things go in the main app, relative to its root. */
const LIBRARY_FILE = 'src/domain/visual/kitbash-library.json';
const PUBLIC_DIR = 'public';
const MODEL_URL_ROOT = '/assets/models/kitbash';

async function readJson(file) {
  const text = await fs.readFile(file, 'utf8');
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`${path.basename(file)} is not valid JSON: ${error.message}`);
  }
}

async function readExistingLibrary(file) {
  let library;
  try {
    library = await readJson(file);
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  if (!Array.isArray(library)) throw new Error(`${path.basename(file)} must contain an array`);
  return library;
}

async function readValid(file, validate) {
  const doc = await readJson(file);
  const { valid, errors } = validate(doc);
  if (!valid) throw new Error(`${path.basename(file)}: ${errors.join('; ')}`);
  return doc;
}

/** A .gltf that points at a separate .bin or textures would arrive in the app without them. */
async function requireSelfContained(modelFile) {
  if (path.extname(modelFile).toLowerCase() !== '.gltf') return;
  const doc = await readJson(modelFile);
  const external = [...(doc.buffers ?? []), ...(doc.images ?? [])]
    .map(({ uri }) => uri)
    .filter((uri) => uri && !uri.startsWith('data:'));
  if (external.length > 0) throw new Error(`refers to separate files (${external.join(', ')}); re-export it as .glb`);
}

/** Write via a temp file and rename, so an interrupted run can't leave half a file. */
async function replaceFile(file, contents) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  try {
    await fs.writeFile(temporary, contents);
    await fs.rename(temporary, file);
  } catch (error) {
    await fs.rm(temporary, { force: true });
    throw error;
  }
}

const modelUrlFor = (modelPath) => [MODEL_URL_ROOT, ...modelPath.split('/').map(encodeURIComponent)].join('/');

async function readPart(part, libraryDir) {
  const inLibrary = (relative) => path.join(libraryDir, relative);
  const sidecar = await readValid(inLibrary(part.sidecarPath), validateSidecar);
  const review = await readValid(inLibrary(part.reviewPath), validateReview);
  return approvedSnapPoints({ candidates: sidecar.candidates, review });
}

/**
 * Export every reviewed part of a kitbash library into the main app: its
 * approved snap points into kitbash-library.json, and a copy of its model into
 * public/. A part that fails is reported and skipped; the rest still export.
 *
 * @param {{ libraryDir: string, appRoot: string, dryRun?: boolean }} options
 * @returns {Promise<{
 *   exported: { id, modelPath, snapPoints: number, withoutRole: number, pending: number, orphanedAccepted: number, isNew: boolean }[],
 *   skipped: { modelPath: string, reason: string }[],
 *   failed: { modelPath: string, error: string }[],
 *   notExported: string[],            // ids already in the library file that this run didn't update
 *   libraryFile: string,
 * }>}
 */
async function exportLibrary({ libraryDir, appRoot, dryRun = false }) {
  const libraryFile = path.join(appRoot, LIBRARY_FILE);
  // Read first: if this file is broken, stop before writing anything.
  const existing = await readExistingLibrary(libraryFile);
  const existingIds = new Set(existing.map((entry) => entry.id));

  const parts = await scanLibrary(libraryDir);
  const pathsById = Map.groupBy(parts, (part) => entryIdFor(part.modelPath));

  const entries = [];
  const exported = [];
  const skipped = [];
  const failed = [];

  for (const part of parts) {
    const { modelPath } = part;
    const id = entryIdFor(modelPath);
    if (!part.reviewPath) {
      skipped.push({ modelPath, reason: 'not reviewed' });
      continue;
    }
    if (!part.sidecarPath) {
      failed.push({ modelPath, error: 'has a review but no .detected.json; run pnpm detect' });
      continue;
    }

    try {
      const clash = pathsById.get(id).find((other) => other !== part);
      if (clash) throw new Error(`would get the same id (${id}) as ${clash.modelPath}; rename one`);

      const { snapPoints, pending, orphanedAccepted } = await readPart(part, libraryDir);
      if (snapPoints.length === 0 && orphanedAccepted.length > 0) {
        throw new Error('none of its accepted points match the current detection; open it in the viewer');
      }
      // A part already in the library is still updated, so withdrawing the
      // last approval clears its snap points instead of leaving old ones.
      if (snapPoints.length === 0 && !existingIds.has(id)) {
        skipped.push({ modelPath, reason: 'nothing accepted' });
        continue;
      }

      const modelFile = path.join(libraryDir, modelPath);
      await requireSelfContained(modelFile);
      const boundingSize = boundingSizeOf(await loadGltfGeometries(modelFile));
      if (!dryRun) {
        await replaceFile(path.join(appRoot, PUBLIC_DIR, MODEL_URL_ROOT, modelPath), await fs.readFile(modelFile));
      }

      entries.push({ id, name: part.name, modelUrl: modelUrlFor(modelPath), boundingSize, snapPoints });
      exported.push({
        id,
        modelPath,
        snapPoints: snapPoints.length,
        withoutRole: snapPoints.filter((s) => s.role === null).length,
        pending,
        orphanedAccepted: orphanedAccepted.length,
        isNew: !existingIds.has(id),
      });
    } catch (error) {
      failed.push({ modelPath, error: error.message });
    }
  }

  if (!dryRun && entries.length > 0) {
    await replaceFile(libraryFile, `${JSON.stringify(mergeLibrary(existing, entries), null, 2)}\n`);
  }

  const exportedIds = new Set(entries.map((entry) => entry.id));
  return {
    exported,
    skipped,
    failed,
    notExported: [...existingIds].filter((id) => !exportedIds.has(id)),
    libraryFile,
  };
}

export { LIBRARY_FILE, MODEL_URL_ROOT, exportLibrary };
