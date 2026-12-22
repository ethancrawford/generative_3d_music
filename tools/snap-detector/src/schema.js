/**
 * Candidate schema (see docs/snap-point-detector-phase-1-plan.md, Section 3).
 *
 * {
 *   id: "flat_004",
 *   type: { class: "face", size: { w, h } }
 *       | { class: "circular", size: <radius>, feature: "hole" | "boss" | "opening" },
 *       // feature: hole/boss = a rim in a closed mesh (src/geometry/rimLoops.js);
 *       // opening = a gap in an open surface (src/geometry/boundaryLoops.js)
 *   position: [x, y, z],
 *   normal: [x, y, z],
 *   confidence: 0-1,
 *   exposure: 0-1,  // how reachable this candidate is from outside the
 *                   // mesh (ray-cast test) - see src/geometry/exposure.js.
 *                   // Not folded into confidence: it measures a different
 *                   // thing (reachability vs. flatness/significance), and
 *                   // a low value doesn't always mean "unusable" (parts can
 *                   // be designed to interpenetrate on assembly).
 *   source: { faceIndices: number[] } | { edgeLoop: number[] },
 *
 * Deliberately absent: anything a person decides (accepted/rejected, role).
 * That lives in <stem>.review.json (src/review.js), so this file stays pure
 * machine output that can be regenerated at will. Older sidecars that still
 * carry `role`/`reviewed` validate fine - those fields are simply ignored.
 * }
 */

const CANDIDATE_CLASSES = ['face', 'circular'];

// What a circular candidate is: 'hole' (a bore/hole rim in a closed mesh),
// 'boss' (a stud/peg rim), or 'opening' (a gap in an open mesh surface).
const CIRCULAR_FEATURES = ['hole', 'boss', 'opening'];

/**
 * @param {object} candidate
 * @returns {{ valid: boolean, errors: string[] }}
 */
function validateCandidate(candidate) {
  const errors = [];

  if (!candidate || typeof candidate !== 'object') {
    return { valid: false, errors: ['candidate must be an object'] };
  }

  if (typeof candidate.id !== 'string' || candidate.id.length === 0) {
    errors.push('id must be a non-empty string');
  }

  if (!candidate.type || !CANDIDATE_CLASSES.includes(candidate.type.class)) {
    errors.push(`type.class must be one of ${CANDIDATE_CLASSES.join(', ')}`);
  } else if (candidate.type.class === 'face') {
    const size = candidate.type.size;
    if (!size || typeof size.w !== 'number' || typeof size.h !== 'number') {
      errors.push('type.size must be { w: number, h: number } for face candidates');
    }
  } else if (candidate.type.class === 'circular') {
    if (typeof candidate.type.size !== 'number') {
      errors.push('type.size must be a number (radius) for circular candidates');
    }
    // Optional so sidecars written before `feature` existed still validate.
    if (candidate.type.feature !== undefined && !CIRCULAR_FEATURES.includes(candidate.type.feature)) {
      errors.push(`type.feature must be one of ${CIRCULAR_FEATURES.join(', ')}`);
    }
  }

  if (!isVec3(candidate.position)) errors.push('position must be a 3-element number array');
  if (!isVec3(candidate.normal)) errors.push('normal must be a 3-element number array');

  if (typeof candidate.confidence !== 'number' || candidate.confidence < 0 || candidate.confidence > 1) {
    errors.push('confidence must be a number between 0 and 1');
  }

  if (typeof candidate.exposure !== 'number' || candidate.exposure < 0 || candidate.exposure > 1) {
    errors.push('exposure must be a number between 0 and 1');
  }

  if (!candidate.source || typeof candidate.source !== 'object') {
    errors.push('source must be an object');
  } else if (!Array.isArray(candidate.source.faceIndices) && !Array.isArray(candidate.source.edgeLoop)) {
    errors.push('source must contain faceIndices[] or edgeLoop[]');
  }

  return { valid: errors.length === 0, errors };
}

function isVec3(value) {
  return Array.isArray(value) && value.length === 3 && value.every((n) => typeof n === 'number' && Number.isFinite(n));
}

/**
 * Validate a whole sidecar document ({ source, generatedAt, config, candidates }).
 * @param {object} doc
 * @returns {{ valid: boolean, errors: string[] }}
 */
function validateSidecar(doc) {
  const errors = [];
  if (!doc || typeof doc !== 'object') return { valid: false, errors: ['sidecar must be an object'] };
  if (!Array.isArray(doc.candidates)) {
    errors.push('candidates must be an array');
  } else {
    doc.candidates.forEach((c, i) => {
      const result = validateCandidate(c);
      if (!result.valid) {
        errors.push(`candidates[${i}]: ${result.errors.join('; ')}`);
      }
    });
  }
  return { valid: errors.length === 0, errors };
}

export { validateCandidate, validateSidecar, CANDIDATE_CLASSES, CIRCULAR_FEATURES };
