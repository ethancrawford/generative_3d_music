import { matchDecisions, applyOverride, manualToCandidate } from './review.js';
import { faceBasis } from './geometry/faceBasis.js';

/**
 * Turns a reviewed part into an entry for the main app's object library, and
 * merges such entries into an existing library file. Pure - no disk access.
 *
 * An exported snap point:
 * {
 *   role: string | null,              // what blueprints should refer to
 *   type: "face" | "circular",
 *   feature?: "hole" | "boss" | "opening",
 *   size: { w, h } | radius,
 *   position: [x, y, z],              // in the model file's own space
 *   normal: [x, y, z],                // unit length, pointing out of the part
 *   up: [x, y, z],                    // unit length, perpendicular to normal
 *   sourceId: "rim_003"               // for tracing back to the review only
 * }
 *
 * `sourceId` is positional and shifts whenever detection is re-run, so nothing
 * should look a snap point up by it.
 *
 * `up` is the direction a face's height is measured along (see faceBasis.js).
 * It is derived from the normal alone, so for now it only makes roll
 * repeatable; it doesn't say which way round a person meant the part to go.
 */

const DECIMALS = 6;

const round = (n) => {
  const rounded = Number(n.toFixed(DECIMALS));
  return rounded === 0 ? 0 : rounded; // no -0
};
const roundSize = (size) => (typeof size === 'number' ? round(size) : { w: round(size.w), h: round(size.h) });

function toSnapPoint(candidate, role) {
  const { v, normal } = faceBasis(candidate.normal);
  const { class: type, feature, size } = candidate.type;
  return {
    role: role?.trim() || null,
    type,
    ...(feature !== undefined && { feature }),
    size: roundSize(size),
    position: candidate.position.map(round),
    normal: normal.map(round),
    up: v.map(round),
    sourceId: candidate.id,
  };
}

/**
 * The accepted snap points of one part, hand edits applied, hand-added ones
 * last. Pending and rejected candidates are left out.
 *
 * @param {{ candidates: object[], review: { decisions: object[], manual?: object[] } }} part
 * @returns {{ snapPoints: object[], pending: number, orphanedAccepted: object[] }}
 *   `orphanedAccepted`: accepted decisions that no longer match a candidate,
 *   so could not be exported
 */
function approvedSnapPoints({ candidates, review }) {
  const { decisions, manual = [] } = review;
  const { byCandidateId, orphaned } = matchDecisions(candidates, decisions);
  const snapPoints = [];
  let pending = 0;

  for (const candidate of candidates) {
    const decision = byCandidateId.get(candidate.id);
    if (!decision || decision.status === 'pending') pending++;
    if (decision?.status !== 'accepted') continue;
    const effective = decision.override ? applyOverride(candidate, decision.override) : candidate;
    snapPoints.push(toSnapPoint(effective, decision.role));
  }
  for (const entry of manual) {
    if (entry.status === 'pending') pending++;
    if (entry.status === 'accepted') snapPoints.push(toSnapPoint(manualToCandidate(entry), entry.role));
  }

  return { snapPoints, pending, orphanedAccepted: orphaned.filter((d) => d.status === 'accepted') };
}

/** Library id for a model path: "set_a/Cube.001.glb" -> "kitbash_set_a_cube_001". */
function entryIdFor(modelPath) {
  const slug = modelPath
    .replace(/\.[^./]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `kitbash_${slug}`;
}

/** Size of the box around a part's geometry, across all its meshes. */
function boundingSizeOf(geometries) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const { positions } of geometries) {
    for (let i = 0; i < positions.length; i++) {
      const axis = i % 3;
      if (positions[i] < min[axis]) min[axis] = positions[i];
      if (positions[i] > max[axis]) max[axis] = positions[i];
    }
  }
  if (!Number.isFinite(min[0])) throw new Error('no geometry found in the model');
  return max.map((m, axis) => round(m - min[axis]));
}

/**
 * Merge freshly exported parts into the library's existing entries.
 *
 * The exporter owns `type`, `model.path`, `boundingSize` and `snapPoints` and
 * always overwrites them. Everything else (name, tags, affinities,
 * `model.scale`, ...) belongs to whoever edits the file: defaults are written
 * when an entry is first created and never touched again. Existing entries
 * keep their order, and entries that weren't exported this time are kept.
 *
 * @param {object[]} existing
 * @param {{ id, name, modelUrl, boundingSize, snapPoints }[]} exported
 */
function mergeLibrary(existing, exported) {
  const owned = ({ modelUrl, boundingSize, snapPoints }, model) => ({
    type: 'model',
    model: { ...model, path: modelUrl },
    boundingSize,
    snapPoints,
  });

  const byId = new Map(exported.map((part) => [part.id, part]));
  const known = new Set(existing.map((entry) => entry.id));
  const updated = existing.map((entry) => {
    const part = byId.get(entry.id);
    return part ? { ...entry, ...owned(part, entry.model) } : entry;
  });
  const created = exported
    .filter((part) => !known.has(part.id))
    .map((part) => ({
      id: part.id,
      name: part.name,
      category: 'geometric',
      tags: ['kitbash'],
      ...owned(part, { scale: 1 }),
    }));
  return [...updated, ...created];
}

export { approvedSnapPoints, entryIdFor, boundingSizeOf, mergeLibrary };
