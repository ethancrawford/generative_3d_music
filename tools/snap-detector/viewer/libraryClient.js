// Thin fetch wrapper over the dev server's /api (see ../src/libraryApi.js).
// Everything throws a plain Error with a readable message on failure.

async function readError(response) {
  try {
    const body = await response.json();
    if (body && body.error) return `${response.status}: ${body.error}`;
  } catch { /* not JSON */ }
  return `${response.status} ${response.statusText}`;
}

const fileUrl = (path) => `/api/file?path=${encodeURIComponent(path)}`;

/** @returns {Promise<{configured:boolean}|null>} null when there is no API at all (e.g. a static build) */
async function getStatus() {
  try {
    const response = await fetch('/api/status');
    if (!response.ok) return null;
    const body = await response.json();
    return typeof body.configured === 'boolean' ? body : null;
  } catch {
    return null;
  }
}

async function listParts() {
  const response = await fetch('/api/parts');
  if (!response.ok) throw new Error(await readError(response));
  return (await response.json()).parts;
}

async function fetchJson(path) {
  const response = await fetch(fileUrl(path), { cache: 'no-store' });
  if (!response.ok) throw new Error(await readError(response));
  return response.json();
}

/** The sidecar's candidates and the saved decisions and hand-added candidates (none if no review file yet). */
async function loadPartData(part) {
  const [sidecar, review] = await Promise.all([
    part.sidecarPath ? fetchJson(part.sidecarPath) : null,
    part.reviewPath ? fetchJson(part.reviewPath) : null,
  ]);
  return {
    candidates: sidecar?.candidates ?? [],
    decisions: review?.decisions ?? [],
    manual: review?.manual ?? [],
  };
}

/** @returns {Promise<{data: ArrayBuffer|string, isBinary: boolean, fileName: string}>} */
async function fetchModel(part) {
  const response = await fetch(fileUrl(part.modelPath), { cache: 'no-store' });
  if (!response.ok) throw new Error(await readError(response));
  const isBinary = part.modelPath.toLowerCase().endsWith('.glb');
  return {
    data: isBinary ? await response.arrayBuffer() : await response.text(),
    isBinary,
    fileName: part.modelPath,
  };
}

async function saveReview(part, doc) {
  const response = await fetch(`/api/review?path=${encodeURIComponent(part.modelPath)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(doc),
  });
  if (!response.ok) throw new Error(await readError(response));
  return (await response.json()).reviewPath;
}

export { getStatus, listParts, loadPartData, fetchModel, saveReview };
