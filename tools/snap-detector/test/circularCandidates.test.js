import { describe, it, expect } from 'vitest';
import { CylinderGeometry } from 'three';
import { toGeometryDescriptor } from './helpers/threeGeometry.js';
import { buildFaceAdjacency } from '../src/geometry/faceAdjacency.js';
import { traceBoundaryLoops } from '../src/geometry/boundaryLoops.js';
import { fitCircleToLoop } from '../src/geometry/circleFit.js';

describe('boundary loops + circle fitting on a cylinder', () => {
  it('finds exactly two circular openings on an open-ended cylinder', () => {
    const radius = 1.5;
    const geometry = toGeometryDescriptor(new CylinderGeometry(radius, radius, 3, 32, 1, true));
    const adjacency = buildFaceAdjacency(geometry);
    const { loops, skippedVertexIds } = traceBoundaryLoops(
      adjacency.getBoundaryEdges(),
      adjacency.canonicalPosition
    );

    expect(skippedVertexIds).toHaveLength(0);
    expect(loops).toHaveLength(2);

    for (const loop of loops) {
      const fit = fitCircleToLoop(loop.points);
      expect(fit).not.toBeNull();
      expect(fit.radius).toBeCloseTo(radius, 2);
      expect(fit.residualRatio).toBeLessThan(0.01);
    }
  });

  it('finds no boundary loops on a fully capped (closed) cylinder', () => {
    const geometry = toGeometryDescriptor(new CylinderGeometry(1, 1, 3, 32, 1, false));
    const adjacency = buildFaceAdjacency(geometry);
    const { loops } = traceBoundaryLoops(adjacency.getBoundaryEdges(), adjacency.canonicalPosition);

    expect(loops).toHaveLength(0);
  });

  it('rejects a fit on a clearly non-circular (square) loop', () => {
    const squareLoop = [
      [-1, -1, 0], [-0.3, -1, 0], [0.3, -1, 0], [1, -1, 0],
      [1, -0.3, 0], [1, 0.3, 0], [1, 1, 0],
      [0.3, 1, 0], [-0.3, 1, 0], [-1, 1, 0],
      [-1, 0.3, 0], [-1, -0.3, 0],
    ];
    const fit = fitCircleToLoop(squareLoop);
    expect(fit).not.toBeNull();
    expect(fit.residualRatio).toBeGreaterThan(0.05); // clearly outside a sane tolerance
  });

  it('returns null for a degenerate (too-short) loop', () => {
    expect(fitCircleToLoop([[0, 0, 0], [1, 0, 0], [0, 1, 0]])).toBeNull();
  });
});
