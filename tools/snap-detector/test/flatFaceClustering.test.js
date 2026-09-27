import { describe, it, expect } from 'vitest';
import { BoxGeometry } from 'three';
import { toGeometryDescriptor } from './helpers/threeGeometry.js';
import { buildFaceAdjacency } from '../src/geometry/faceAdjacency.js';
import { clusterFlatFaces } from '../src/geometry/flatFaceClustering.js';

const DEFAULT_OPTS = { angleToleranceDeg: 8, planeDistanceTolerance: 0.01, minArea: 0.02 };

describe('clusterFlatFaces', () => {
  it('clusters a 2x2x2 box into exactly 6 flat faces, each of area 4', () => {
    const geometry = toGeometryDescriptor(new BoxGeometry(2, 2, 2));
    const adjacency = buildFaceAdjacency(geometry);
    const clusters = clusterFlatFaces(adjacency.faces, adjacency.getInteriorEdges(), DEFAULT_OPTS);

    expect(clusters).toHaveLength(6);
    for (const cluster of clusters) {
      expect(cluster.area).toBeCloseTo(4, 5);
      expect(cluster.angleSpreadDeg).toBeCloseTo(0, 5);
    }
  });

  it('does not merge adjacent perpendicular faces of a box', () => {
    const geometry = toGeometryDescriptor(new BoxGeometry(2, 2, 2));
    const adjacency = buildFaceAdjacency(geometry);
    const clusters = clusterFlatFaces(adjacency.faces, adjacency.getInteriorEdges(), DEFAULT_OPTS);

    const normals = clusters.map((c) => c.normal.map((n) => Math.round(n)));
    const unique = new Set(normals.map((n) => n.join(',')));
    expect(unique.size).toBe(6); // +x, -x, +y, -y, +z, -z
  });

  it('discards clusters below minArea', () => {
    const geometry = toGeometryDescriptor(new BoxGeometry(2, 2, 2));
    const adjacency = buildFaceAdjacency(geometry);
    const clusters = clusterFlatFaces(adjacency.faces, adjacency.getInteriorEdges(), {
      ...DEFAULT_OPTS,
      minArea: 100,
    });

    expect(clusters).toHaveLength(0);
  });

  it('merges faces within tolerance even at a wider angle threshold', () => {
    // A box has 90-degree corners; a very generous tolerance should still
    // keep faces separate here (this guards against an overly naive
    // adjacency graph that merges everything sharing any vertex).
    const geometry = toGeometryDescriptor(new BoxGeometry(2, 2, 2));
    const adjacency = buildFaceAdjacency(geometry);
    const clusters = clusterFlatFaces(adjacency.faces, adjacency.getInteriorEdges(), {
      ...DEFAULT_OPTS,
      angleToleranceDeg: 45,
    });

    expect(clusters).toHaveLength(6);
  });
});
