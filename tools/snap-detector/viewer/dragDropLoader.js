/**
 * Drag-and-drop support for the viewer: dropping a folder (e.g. the output
 * of a `pnpm detect` batch run) resolves to a set of model + `.detected.json`
 * sidecar pairs.
 *
 * `pairModelsAndSidecars` is pure and DOM-free (given a list of
 * `{ path, file }` entries) so it's unit-testable without a browser;
 * `readDroppedFiles` is the DOM-facing half that walks the dropped
 * `FileSystemEntry` tree to produce that list.
 */

const MODEL_EXTENSIONS = ['.glb', '.gltf'];
const SIDECAR_SUFFIX = '.detected.json';

// ---------------------------------------------------------------------------
// Pure pairing logic
// ---------------------------------------------------------------------------

function stemOf(path) {
  const name = path.split('/').pop();
  if (name.endsWith(SIDECAR_SUFFIX)) return name.slice(0, -SIDECAR_SUFFIX.length);
  const dot = name.lastIndexOf('.');
  return dot === -1 ? name : name.slice(0, dot);
}

function isModelFile(name) {
  const lower = name.toLowerCase();
  return MODEL_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function isSidecarFile(name) {
  return name.endsWith(SIDECAR_SUFFIX);
}

/**
 * @param {Array<{ path: string, file: any }>} fileEntries - `file` is
 *   whatever payload the caller wants attached (a real `File` in the
 *   browser; a plain marker object in tests).
 * @returns {{
 *   pairs: Array<{ stem: string, modelEntry: object, sidecarEntry: object }>,
 *   unmatchedModels: object[],
 *   unmatchedSidecars: object[],
 * }} pairs sorted alphabetically by stem
 */
function pairModelsAndSidecars(fileEntries) {
  const models = new Map();
  const sidecars = new Map();

  for (const entry of fileEntries) {
    const name = entry.path.split('/').pop();
    if (isSidecarFile(name)) {
      sidecars.set(stemOf(entry.path), entry);
    } else if (isModelFile(name)) {
      models.set(stemOf(entry.path), entry);
    }
  }

  const pairs = [];
  const unmatchedModels = [];

  for (const [stem, modelEntry] of models) {
    const sidecarEntry = sidecars.get(stem);
    if (sidecarEntry) {
      pairs.push({ stem, modelEntry, sidecarEntry });
      sidecars.delete(stem);
    } else {
      unmatchedModels.push(modelEntry);
    }
  }

  pairs.sort((a, b) => a.stem.localeCompare(b.stem));

  return { pairs, unmatchedModels, unmatchedSidecars: [...sidecars.values()] };
}

// ---------------------------------------------------------------------------
// DOM-facing folder walking
// ---------------------------------------------------------------------------

/**
 * `DirectoryReader.readEntries()` only returns one batch per call (historic
 * browser implementations cap it around 100 entries) - it must be called
 * repeatedly until it returns an empty array to get everything.
 */
function readAllEntries(reader) {
  return new Promise((resolve, reject) => {
    const all = [];
    const readBatch = () => {
      reader.readEntries((batch) => {
        if (batch.length === 0) {
          resolve(all);
        } else {
          all.push(...batch);
          readBatch();
        }
      }, reject);
    };
    readBatch();
  });
}

function walkEntry(entry, prefix, out) {
  if (entry.isFile) {
    return new Promise((resolve, reject) => {
      entry.file((file) => {
        out.push({ path: `${prefix}${entry.name}`, file });
        resolve();
      }, reject);
    });
  }

  if (entry.isDirectory) {
    return readAllEntries(entry.createReader()).then((children) =>
      Promise.all(children.map((child) => walkEntry(child, `${prefix}${entry.name}/`, out)))
    );
  }

  return Promise.resolve();
}

/**
 * Recursively resolve every file under a drag-drop event's dropped items,
 * following folders via `webkitGetAsEntry()`. Despite the vendor-prefixed
 * name this is broadly supported (Chrome, Edge, Safari, Firefox) - there is
 * no unprefixed equivalent yet.
 *
 * @param {DataTransferItemList} items
 * @returns {Promise<Array<{ path: string, file: File }>>}
 */
async function readDroppedFiles(items) {
  const entries = [];
  for (const item of items) {
    const entry = item.webkitGetAsEntry?.();
    if (entry) entries.push(entry);
  }

  const files = [];
  await Promise.all(entries.map((entry) => walkEntry(entry, '', files)));
  return files;
}

export { readDroppedFiles, pairModelsAndSidecars, stemOf, isModelFile, isSidecarFile };
