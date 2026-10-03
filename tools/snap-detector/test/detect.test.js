import { describe, it, expect } from 'vitest';
import { BoxGeometry, CylinderGeometry } from 'three';
import { toGeometryDescriptor } from './helpers/threeGeometry.js';
import { detectCandidates } from '../src/detect.js';
import { validateSidecar } from '../src/schema.js';

describe('detectCandidates - box', () => {
  it('produces 6 flat-face candidates, each a schema-valid, unclassified 2x2 square', () => {
    const geometry = toGeometryDescriptor(new BoxGeometry(2, 2, 2));
    const { candidates } = detectCandidates(geometry);

    const flatCandidates = candidates.filter((c) => c.type.class === 'face');
    expect(flatCandidates).toHaveLength(6);

    for (const candidate of flatCandidates) {
      expect(candidate.role).toBeNull();
      expect(candidate.reviewed).toBe(false);
      expect(candidate.type.size.w).toBeCloseTo(2, 4);
      expect(candidate.type.size.h).toBeCloseTo(2, 4);
      expect(candidate.confidence).toBeGreaterThan(0.9);
      // A lone box has nothing nearby to block any of its outward-facing
      // sides - every candidate should read as fully exposed.
      expect(candidate.exposure).toBe(1);
    }

    expect(validateSidecar({ candidates }).valid).toBe(true);
  });

  it('produces no circular candidates for a box', () => {
    const geometry = toGeometryDescriptor(new BoxGeometry(2, 2, 2));
    const { candidates } = detectCandidates(geometry);
    expect(candidates.filter((c) => c.type.class === 'circular')).toHaveLength(0);
  });
});

describe('detectCandidates - open-ended cylinder', () => {
  it('produces 2 circular candidates matching the cylinder radius', () => {
    const radius = 0.75;
    const geometry = toGeometryDescriptor(new CylinderGeometry(radius, radius, 2, 24, 1, true));
    const { candidates } = detectCandidates(geometry);

    const circularCandidates = candidates.filter((c) => c.type.class === 'circular');
    expect(circularCandidates).toHaveLength(2);

    for (const candidate of circularCandidates) {
      expect(candidate.type.size).toBeCloseTo(radius, 2);
      expect(candidate.confidence).toBeGreaterThan(0.9);
    }
  });
});

describe('detectCandidates - exposure', () => {
  /** Translate a geometry descriptor's positions by a fixed offset. */
  function translate(geometry, [dx, dy, dz]) {
    const positions = geometry.positions.slice();
    for (let i = 0; i < positions.length; i += 3) {
      positions[i] += dx;
      positions[i + 1] += dy;
      positions[i + 2] += dz;
    }
    return { positions, indices: geometry.indices };
  }

  /** Merge two geometry descriptors into one, offsetting the second's indices. */
  function merge(a, b) {
    const vertexCount = a.positions.length / 3;
    return {
      positions: [...a.positions, ...b.positions],
      indices: [...a.indices, ...b.indices.map((i) => i + vertexCount)],
    };
  }

  it('flags the faces of two near-touching boxes as poorly exposed, and all others as fully exposed', () => {
    const boxA = toGeometryDescriptor(new BoxGeometry(2, 2, 2)); // spans x: -1..1
    const boxB = translate(toGeometryDescriptor(new BoxGeometry(2, 2, 2)), [2.05, 0, 0]); // spans x: 1.05..3.05
    const geometry = merge(boxA, boxB);

    const { candidates } = detectCandidates(geometry);
    const flatCandidates = candidates.filter((c) => c.type.class === 'face');
    expect(flatCandidates).toHaveLength(12); // 6 faces each, no cross-box merging

    const facingTheGap = flatCandidates.filter((c) => Math.abs(c.normal[0]) > 0.9 && Math.abs(c.position[0] - 1.025) < 0.5);
    const facingAway = flatCandidates.filter((c) => !facingTheGap.includes(c));

    expect(facingTheGap).toHaveLength(2); // boxA's +X face, boxB's -X face
    for (const candidate of facingTheGap) {
      expect(candidate.exposure).toBeLessThan(0.5);
    }
    for (const candidate of facingAway) {
      expect(candidate.exposure).toBe(1);
    }
  });
});

describe('detectCandidates - config overrides', () => {
  it('respects a tightened minArea to exclude small flat clusters', () => {
    const geometry = toGeometryDescriptor(new BoxGeometry(2, 2, 2));
    const { candidates } = detectCandidates(geometry, { flatFace: { minArea: 100 } });
    expect(candidates.filter((c) => c.type.class === 'face')).toHaveLength(0);
  });
});
