import { describe, it, expect } from 'vitest';
import { BoxGeometry, CylinderGeometry, ExtrudeGeometry, Shape, Path } from 'three';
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

describe('detectCandidates - output carries no human decisions', () => {
  it('leaves status, role and reviewed to the review file', () => {
    const geometry = toGeometryDescriptor(new BoxGeometry(2, 2, 2));
    const { candidates } = detectCandidates(geometry);
    for (const candidate of candidates) {
      for (const field of ['role', 'reviewed', 'status']) {
        expect(candidate).not.toHaveProperty(field);
      }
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

describe('detectCandidates - circular rims in closed meshes', () => {
  function plateWithHole(radius = 0.5) {
    const shape = new Shape();
    shape.moveTo(-2, -2); shape.lineTo(2, -2); shape.lineTo(2, 2); shape.lineTo(-2, 2); shape.lineTo(-2, -2);
    const hole = new Path();
    hole.absarc(0, 0, radius, 0, Math.PI * 2, true);
    shape.holes.push(hole);
    return new ExtrudeGeometry(shape, { depth: 0.4, bevelEnabled: false, curveSegments: 32 });
  }

  it('reports both rims of a through-hole that has no open boundary, as holes', () => {
    const { candidates } = detectCandidates(toGeometryDescriptor(plateWithHole(0.5)));
    const rims = candidates.filter((c) => c.id.startsWith('rim_'));

    expect(rims).toHaveLength(2);
    for (const rim of rims) {
      expect(rim.type.class).toBe('circular');
      expect(rim.type.feature).toBe('hole');
      expect(rim.type.size).toBeCloseTo(0.5, 3);
      // Both rims are the largest on the part and perfect circles.
      expect(rim.confidence).toBeGreaterThan(0.95);
    }
    expect(validateSidecar({ candidates }).valid).toBe(true);
  });

  it('gives each rim an outward normal along the hole axis', () => {
    const { candidates } = detectCandidates(toGeometryDescriptor(plateWithHole()));
    const rims = candidates.filter((c) => c.id.startsWith('rim_'));
    const zs = rims.map((r) => Math.sign(r.normal[2])).sort();
    expect(zs).toEqual([-1, 1]);
  });

  it('labels the rims of a capped cylinder as bosses', () => {
    const { candidates } = detectCandidates(toGeometryDescriptor(new CylinderGeometry(1, 1, 2, 32)));
    const rims = candidates.filter((c) => c.type.class === 'circular');
    expect(rims).toHaveLength(2);
    expect(rims.every((r) => r.type.feature === 'boss')).toBe(true);
  });

  it('labels circular gaps in an open surface as openings, not holes', () => {
    const { candidates } = detectCandidates(toGeometryDescriptor(new CylinderGeometry(0.75, 0.75, 2, 24, 1, true)));
    const circulars = candidates.filter((c) => c.type.class === 'circular');
    expect(circulars).toHaveLength(2);
    expect(circulars.every((c) => c.type.feature === 'opening' && c.id.startsWith('circular_'))).toBe(true);
  });

  it('keeps two perfect holes of slightly different size close in confidence', () => {
    // A 20% size difference between perfect circles must not read as a big
    // quality difference - this is what ranking by percentile got wrong.
    const shape = new Shape();
    shape.moveTo(-3, -2); shape.lineTo(3, -2); shape.lineTo(3, 2); shape.lineTo(-3, 2); shape.lineTo(-3, -2);
    for (const [x, r] of [[-1.5, 0.5], [1.5, 0.4]]) {
      const hole = new Path();
      hole.absarc(x, 0, r, 0, Math.PI * 2, true);
      shape.holes.push(hole);
    }
    const geometry = new ExtrudeGeometry(shape, { depth: 0.4, bevelEnabled: false, curveSegments: 32 });
    const { candidates } = detectCandidates(toGeometryDescriptor(geometry));
    const rims = candidates.filter((c) => c.id.startsWith('rim_'));

    expect(rims).toHaveLength(4);
    const confidences = rims.map((r) => r.confidence);
    expect(Math.max(...confidences) - Math.min(...confidences)).toBeLessThan(0.05);
  });

  it('honours rim config overrides', () => {
    const geometry = toGeometryDescriptor(plateWithHole(0.5));
    const { candidates } = detectCandidates(geometry, { rim: { minRadius: 1 } });
    expect(candidates.filter((c) => c.id.startsWith('rim_'))).toHaveLength(0);
  });
});

describe('detectCandidates - config overrides', () => {
  it('respects a tightened minArea to exclude small flat clusters', () => {
    const geometry = toGeometryDescriptor(new BoxGeometry(2, 2, 2));
    const { candidates } = detectCandidates(geometry, { flatFace: { minArea: 100 } });
    expect(candidates.filter((c) => c.type.class === 'face')).toHaveLength(0);
  });
});
