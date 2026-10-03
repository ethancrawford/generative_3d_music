import { describe, it, expect } from 'vitest';
import { intersectRayTriangle, coneSampleDirections, computeExposure } from '../src/geometry/exposure.js';

// ---------------------------------------------------------------------------
// intersectRayTriangle
// ---------------------------------------------------------------------------

describe('intersectRayTriangle', () => {
  const v0 = [-1, -1, 0];
  const v1 = [1, -1, 0];
  const v2 = [0, 1, 0];

  it('hits a triangle straight ahead', () => {
    const t = intersectRayTriangle([0, -0.2, -5], [0, 0, 1], v0, v1, v2);
    expect(t).toBeCloseTo(5, 5);
  });

  it('misses when aimed outside the triangle', () => {
    expect(intersectRayTriangle([5, 5, -5], [0, 0, 1], v0, v1, v2)).toBeNull();
  });

  it('misses a triangle behind the ray origin', () => {
    expect(intersectRayTriangle([0, -0.2, 5], [0, 0, 1], v0, v1, v2)).toBeNull();
  });

  it('misses a ray parallel to the triangle plane', () => {
    expect(intersectRayTriangle([0, -0.2, -5], [1, 0, 0], v0, v1, v2)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// coneSampleDirections
// ---------------------------------------------------------------------------

describe('coneSampleDirections', () => {
  it('returns exactly the normal when sampleCount is 1', () => {
    expect(coneSampleDirections([0, 0, 1], 12, 1)).toEqual([[0, 0, 1]]);
  });

  it('always includes the exact normal as the first sample', () => {
    const [first] = coneSampleDirections([0, 1, 0], 15, 7);
    expect(first[0]).toBeCloseTo(0, 10);
    expect(first[1]).toBeCloseTo(1, 10);
    expect(first[2]).toBeCloseTo(0, 10);
  });

  it('is deterministic - identical input produces identical output', () => {
    const a = coneSampleDirections([0.3, 0.9, 0.1], 10, 9);
    const b = coneSampleDirections([0.3, 0.9, 0.1], 10, 9);
    expect(a).toEqual(b);
  });

  it('every sample stays within coneAngleDeg of the normal', () => {
    const normal = [0, 0, 1];
    const coneAngleDeg = 12;
    const directions = coneSampleDirections(normal, coneAngleDeg, 9);
    for (const dir of directions) {
      const cosAngle = dir[0] * normal[0] + dir[1] * normal[1] + dir[2] * normal[2];
      const angleDeg = (Math.acos(Math.min(1, cosAngle)) * 180) / Math.PI;
      expect(angleDeg).toBeLessThanOrEqual(coneAngleDeg + 1e-6);
    }
  });

  it('returns unit vectors', () => {
    for (const dir of coneSampleDirections([1, 1, 1], 20, 5)) {
      const len = Math.sqrt(dir[0] ** 2 + dir[1] ** 2 + dir[2] ** 2);
      expect(len).toBeCloseTo(1, 10);
    }
  });
});

// ---------------------------------------------------------------------------
// computeExposure - hand-built scenarios
// ---------------------------------------------------------------------------

/** A single triangle big enough to swallow a whole sample cone at the given distance. */
function bigBlockerTriangleAt(z) {
  return { positions: [-10, -10, z, 10, -10, z, 0, 10, z], indices: [0, 1, 2] };
}

function facesFor(geometry) {
  // Minimal face objects - just enough for computeExposure's needs.
  const faces = [];
  for (let f = 0; f < geometry.indices.length / 3; f++) {
    faces.push({ index: f, a: geometry.indices[f * 3], b: geometry.indices[f * 3 + 1], c: geometry.indices[f * 3 + 2] });
  }
  return faces;
}

describe('computeExposure', () => {
  const candidate = { position: [0, 0, 0], normal: [0, 0, 1] };

  it('is fully exposed when there is nothing in front of it', () => {
    const geometry = { positions: [], indices: [] };
    const exposure = computeExposure(candidate, [], geometry, { sampleCount: 1 });
    expect(exposure).toBe(1);
  });

  it('is fully blocked by a large wall close in front of it', () => {
    const geometry = bigBlockerTriangleAt(0.05); // well within default maxDistance
    const exposure = computeExposure(candidate, facesFor(geometry), geometry, { sampleCount: 1 });
    expect(exposure).toBe(0);
  });

  it('is fully exposed when the only wall is beyond maxDistance', () => {
    const geometry = bigBlockerTriangleAt(10); // far beyond default maxDistance (0.5)
    const exposure = computeExposure(candidate, facesFor(geometry), geometry, { sampleCount: 1, maxDistance: 0.5 });
    expect(exposure).toBe(1);
  });

  it('ignores a wall right at the candidate\'s own position when its face is excluded', () => {
    // The candidate's "own" triangle, coincident with its position - without
    // exclusion this could self-intersect; with exclusion it must not.
    const ownFace = { positions: [-1, -1, 0, 1, -1, 0, 0, 1, 0], indices: [0, 1, 2] };
    const exposure = computeExposure(candidate, facesFor(ownFace), ownFace, {
      sampleCount: 1,
      excludeFaceIndices: new Set([0]),
    });
    expect(exposure).toBe(1);
  });

  it('partially blocks a multi-sample cone when the blocker only covers the centre ray', () => {
    // At z=0.2, a jittered sample (12deg half-angle) has drifted laterally by
    // 0.2*tan(12deg) ~= 0.0425. A tiny blocker (half-width 0.01) centred on
    // the axis only catches the exact-normal sample (always index 0).
    const tinyBlocker = {
      positions: [-0.01, -0.01, 0.2, 0.01, -0.01, 0.2, 0, 0.01, 0.2],
      indices: [0, 1, 2],
    };
    const sampleCount = 5;
    const exposure = computeExposure(candidate, facesFor(tinyBlocker), tinyBlocker, {
      sampleCount,
      coneAngleDeg: 12,
      maxDistance: 0.5,
    });
    expect(exposure).toBeCloseTo((sampleCount - 1) / sampleCount, 5);
  });

  it('is unaffected by geometry far outside the sampling cone', () => {
    const geometry = { positions: [50, 50, 0.1, 51, 50, 0.1, 50, 51, 0.1], indices: [0, 1, 2] };
    const exposure = computeExposure(candidate, facesFor(geometry), geometry, { sampleCount: 7 });
    expect(exposure).toBe(1);
  });
});
