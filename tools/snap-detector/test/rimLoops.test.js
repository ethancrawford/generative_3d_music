import { describe, it, expect } from 'vitest';
import { BoxGeometry, CylinderGeometry, ExtrudeGeometry, Shape, Path } from 'three';
import { toGeometryDescriptor } from './helpers/threeGeometry.js';
import { buildFaceAdjacency } from '../src/geometry/faceAdjacency.js';
import { findRimLoops } from '../src/geometry/rimLoops.js';

/** A 4x4 plate, `depth` thick (z: 0..depth), with a round through-hole of `radius` at the origin. */
function plateWithHole(radius = 0.5, depth = 0.4, segments = 32) {
  const shape = new Shape();
  shape.moveTo(-2, -2);
  shape.lineTo(2, -2);
  shape.lineTo(2, 2);
  shape.lineTo(-2, 2);
  shape.lineTo(-2, -2);
  const hole = new Path();
  hole.absarc(0, 0, radius, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  return new ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: segments });
}

function rimsOf(bufferGeometry, options) {
  return findRimLoops(buildFaceAdjacency(toGeometryDescriptor(bufferGeometry)), options);
}

describe('findRimLoops - through-hole in a closed solid', () => {
  it('finds both rims of a hole that has no open boundary at all', () => {
    const geometry = toGeometryDescriptor(plateWithHole());
    // Precondition that makes this test meaningful: the mesh really is closed,
    // so boundary-loop tracing has nothing to find.
    expect(buildFaceAdjacency(geometry).getBoundaryEdges()).toHaveLength(0);

    const rims = rimsOf(plateWithHole());
    expect(rims).toHaveLength(2);
    for (const rim of rims) {
      expect(rim.feature).toBe('hole');
      expect(rim.radius).toBeCloseTo(0.5, 3);
      expect(rim.residualRatio).toBeLessThan(0.001);
    }
  });

  it('orients each rim axis out of the material, along the way the opening faces', () => {
    const rims = rimsOf(plateWithHole(0.5, 0.4));
    const top = rims.find((r) => r.center[2] > 0.2);
    const bottom = rims.find((r) => r.center[2] < 0.2);

    expect(top.axis[2]).toBeGreaterThan(0.99); // opens upward (+z)
    expect(bottom.axis[2]).toBeLessThan(-0.99); // opens downward (-z)
  });

  it('places each rim centre on the hole axis', () => {
    for (const rim of rimsOf(plateWithHole())) {
      expect(rim.center[0]).toBeCloseTo(0, 4);
      expect(rim.center[1]).toBeCloseTo(0, 4);
    }
  });
});

describe('findRimLoops - boss', () => {
  it('finds both end rims of a capped cylinder and labels them as bosses', () => {
    const rims = rimsOf(new CylinderGeometry(1, 1, 2, 32));
    expect(rims).toHaveLength(2);
    for (const rim of rims) {
      expect(rim.feature).toBe('boss');
      expect(rim.radius).toBeCloseTo(1, 3);
    }
    const top = rims.find((r) => r.center[1] > 0);
    const bottom = rims.find((r) => r.center[1] < 0);
    expect(top.axis[1]).toBeGreaterThan(0.99);
    expect(bottom.axis[1]).toBeLessThan(-0.99);
  });

  it('still labels a tapered boss correctly (slanted wall, not just a straight one)', () => {
    const rims = rimsOf(new CylinderGeometry(0.7, 1, 2, 32));
    expect(rims).toHaveLength(2);
    expect(rims.every((r) => r.feature === 'boss')).toBe(true);
  });
});

describe('findRimLoops - things that are not rims', () => {
  it('finds nothing on a plain box', () => {
    expect(rimsOf(new BoxGeometry(2, 2, 2))).toHaveLength(0);
  });

  it('does not double-report an open tube, whose rims are boundary loops rather than creases', () => {
    expect(rimsOf(new CylinderGeometry(1, 1, 2, 32, 1, true))).toHaveLength(0);
  });
});

describe('findRimLoops - options', () => {
  it('drops rims smaller than minRadius', () => {
    expect(rimsOf(plateWithHole(0.5), { minRadius: 0.6 })).toHaveLength(0);
    expect(rimsOf(plateWithHole(0.5), { minRadius: 0.4 })).toHaveLength(2);
  });

  it('ignores rims whose edges are gentler than sharpAngleDeg', () => {
    // The hole rim is a 90 degree edge.
    expect(rimsOf(plateWithHole(), { sharpAngleDeg: 100 })).toHaveLength(0);
  });

  it('rejects loops that are not circular enough', () => {
    // A 4-sided "hole" (square) has a sharp rim but is not a circle.
    const shape = new Shape();
    shape.moveTo(-2, -2); shape.lineTo(2, -2); shape.lineTo(2, 2); shape.lineTo(-2, 2); shape.lineTo(-2, -2);
    const hole = new Path();
    const pts = [[-0.5, -0.5], [-0.17, -0.5], [0.17, -0.5], [0.5, -0.5], [0.5, -0.17], [0.5, 0.17], [0.5, 0.5],
      [0.17, 0.5], [-0.17, 0.5], [-0.5, 0.5], [-0.5, 0.17], [-0.5, -0.17]];
    hole.moveTo(...pts[0]);
    for (const p of pts.slice(1)) hole.lineTo(...p);
    hole.lineTo(...pts[0]);
    shape.holes.push(hole);
    const squareHole = new ExtrudeGeometry(shape, { depth: 0.4, bevelEnabled: false });
    expect(rimsOf(squareHole)).toHaveLength(0);
  });
});
