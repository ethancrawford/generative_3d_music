import { angleBetweenDeg, sub, length } from './geometry/geometryUtils.js';

/**
 * Human review decisions, kept apart from the detector's output.
 *
 * `<stem>.detected.json` is machine output and is regenerated whenever
 * thresholds change; `<stem>.review.json` holds what a person decided about
 * its candidates. Candidate ids are positional (`flat_017`, `rim_003`) and
 * shift on every re-run, so a decision can't be keyed by id. Each one stores
 * a geometric signature of the candidate it was made about, and is re-matched
 * to whatever the detector produces next by geometry.
 *
 * Review file:
 * {
 *   version: 1,
 *   source: "Mechanical_part1",       // informational
 *   savedAt: "2026-...",
 *   decisions: [{
 *     signature: { class, feature?, position: [x,y,z], normal: [x,y,z], size },
 *     status: "pending" | "accepted" | "rejected",
 *     role: string | null,
 *     lastSeenId: "rim_003"             // informational, for humans reading the file
 *   }]
 * }
 */

const REVIEW_VERSION = 1;
const STATUSES = ['pending', 'accepted', 'rejected'];

const DEFAULT_MATCH_OPTIONS = {
  maxNormalDeg: 10,
  maxSizeRatio: 1.5,
  maxCentreFraction: 0.5,
};

// ---------------------------------------------------------------------------
// Signatures
// ---------------------------------------------------------------------------

/**
 * One number standing for a candidate's size: radius for a circular
 * candidate, sqrt(w*h) for a face.
 */
function characteristicSize(candidate) {
  const { type } = candidate;
  return type.class === 'circular' ? type.size : Math.sqrt(type.size.w * type.size.h);
}

function candidateSignature(candidate) {
  const signature = {
    class: candidate.type.class,
    position: [...candidate.position],
    normal: [...candidate.normal],
    size: characteristicSize(candidate),
  };
  if (candidate.type.feature !== undefined) signature.feature = candidate.type.feature;
  return signature;
}

// ---------------------------------------------------------------------------
// Matching decisions to candidates
// ---------------------------------------------------------------------------

/**
 * Distance between two signatures if they could be the same feature, else
 * null. Compatible means: same class and feature, normals within
 * `maxNormalDeg`, sizes within a factor of `maxSizeRatio`, and centres within
 * `maxCentreFraction` of the smaller size.
 */
function compatibleDistance(a, b, options) {
  if (a.class !== b.class || a.feature !== b.feature) return null;
  if (angleBetweenDeg(a.normal, b.normal) > options.maxNormalDeg) return null;

  const small = Math.min(a.size, b.size);
  const large = Math.max(a.size, b.size);
  if (small <= 0 ? large > 0 : large / small > options.maxSizeRatio) return null;

  const distance = length(sub(a.position, b.position));
  if (distance > options.maxCentreFraction * small) return null;
  return distance;
}

/**
 * Re-attach saved decisions to freshly detected candidates.
 *
 * Every compatible (candidate, decision) pair is considered; the closest
 * pairs are assigned first, and each candidate and each decision is used at
 * most once. Decisions left over are returned as `orphaned` rather than
 * dropped - the caller shows them so nothing a person decided disappears
 * silently when detection changes.
 *
 * @param {Array} candidates - from a .detected.json
 * @param {Array} decisions - from a .review.json
 * @param {{ maxNormalDeg?: number, maxSizeRatio?: number, maxCentreFraction?: number }} [options]
 * @returns {{ byCandidateId: Map<string, object>, orphaned: object[] }}
 */
function matchDecisions(candidates, decisions, options = {}) {
  const opts = { ...DEFAULT_MATCH_OPTIONS, ...options };
  const signatures = candidates.map(candidateSignature);

  const pairs = [];
  for (let i = 0; i < candidates.length; i++) {
    for (let j = 0; j < decisions.length; j++) {
      const distance = compatibleDistance(signatures[i], decisions[j].signature, opts);
      if (distance !== null) pairs.push({ i, j, distance });
    }
  }
  // index tie-breaks keep the result deterministic
  pairs.sort((x, y) => x.distance - y.distance || x.i - y.i || x.j - y.j);

  const usedCandidates = new Set();
  const usedDecisions = new Set();
  const byCandidateId = new Map();
  for (const { i, j } of pairs) {
    if (usedCandidates.has(i) || usedDecisions.has(j)) continue;
    usedCandidates.add(i);
    usedDecisions.add(j);
    byCandidateId.set(candidates[i].id, decisions[j]);
  }

  return { byCandidateId, orphaned: decisions.filter((_, j) => !usedDecisions.has(j)) };
}

// ---------------------------------------------------------------------------
// Building and saving
// ---------------------------------------------------------------------------

/** A decision about `candidate`, recording its signature so it can be re-matched later. */
function decisionFor(candidate, { status = 'pending', role = null } = {}) {
  return { signature: candidateSignature(candidate), status, role, lastSeenId: candidate.id };
}

/** A decision that says nothing (still pending, no role) isn't worth a line in the file. */
function isMeaningful(decision) {
  return decision.status !== 'pending' || Boolean(decision.role);
}

function serializeReview({ source, decisions, savedAt = new Date().toISOString() }) {
  return { version: REVIEW_VERSION, source, savedAt, decisions: decisions.filter(isMeaningful) };
}

function createEmptyReview(source) {
  return serializeReview({ source, decisions: [] });
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

const isVec3 = (v) => Array.isArray(v) && v.length === 3 && v.every((n) => Number.isFinite(n));

function validateDecision(decision) {
  const errors = [];
  if (!decision || typeof decision !== 'object') return ['must be an object'];

  const sig = decision.signature;
  if (!sig || typeof sig !== 'object') {
    errors.push('signature must be an object');
  } else {
    if (!['face', 'circular'].includes(sig.class)) errors.push('signature.class must be "face" or "circular"');
    if (sig.feature !== undefined && typeof sig.feature !== 'string') errors.push('signature.feature must be a string');
    if (!isVec3(sig.position)) errors.push('signature.position must be 3 numbers');
    if (!isVec3(sig.normal)) errors.push('signature.normal must be 3 numbers');
    if (!Number.isFinite(sig.size) || sig.size < 0) errors.push('signature.size must be a non-negative number');
  }

  if (!STATUSES.includes(decision.status)) errors.push(`status must be one of ${STATUSES.join(', ')}`);
  if (decision.role !== null && (typeof decision.role !== 'string' || decision.role.trim() === '')) {
    errors.push('role must be null or a non-empty string');
  }
  if (decision.lastSeenId !== undefined && typeof decision.lastSeenId !== 'string') {
    errors.push('lastSeenId must be a string');
  }
  return errors;
}

/**
 * @param {object} doc
 * @returns {{ valid: boolean, errors: string[] }}
 */
function validateReview(doc) {
  if (!doc || typeof doc !== 'object') return { valid: false, errors: ['review must be an object'] };

  const errors = [];
  if (doc.version !== REVIEW_VERSION) errors.push(`version must be ${REVIEW_VERSION}`);
  if (!Array.isArray(doc.decisions)) {
    errors.push('decisions must be an array');
  } else {
    doc.decisions.forEach((d, i) => validateDecision(d).forEach((e) => errors.push(`decisions[${i}]: ${e}`)));
  }
  return { valid: errors.length === 0, errors };
}

export {
  REVIEW_VERSION,
  STATUSES,
  DEFAULT_MATCH_OPTIONS,
  characteristicSize,
  candidateSignature,
  matchDecisions,
  decisionFor,
  isMeaningful,
  serializeReview,
  createEmptyReview,
  validateReview,
};
