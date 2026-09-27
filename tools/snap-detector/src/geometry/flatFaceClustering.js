import { add, scale, normalize, angleBetweenDeg, dot } from './geometryUtils.js';

/**
 * Tiny union-find (disjoint set) helper, local to this module.
 */
function createUnionFind(size) {
  const parent = new Array(size).fill(0).map((_, i) => i);

  function find(x) {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]]; // path halving
      x = parent[x];
    }
    return x;
  }

  function union(a, b) {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  }

  return { find, union };
}

/**
 * Signed distance from a point to a plane defined by a point-on-plane and a
 * unit normal.
 */
function planeDistance(point, planePoint, planeNormal) {
  const d = [
    point[0] - planePoint[0],
    point[1] - planePoint[1],
    point[2] - planePoint[2],
  ];
  return Math.abs(dot(d, planeNormal));
}

/**
 * Cluster adjacent, near-coplanar faces into flat-surface candidates.
 *
 * @param {Array} faces - from computeFaceData / buildFaceAdjacency
 * @param {() => Array<{v1,v2,faceA,faceB}>} getInteriorEdges - from buildFaceAdjacency
 * @param {{
 *   angleToleranceDeg?: number,
 *   planeDistanceTolerance?: number,
 *   minArea?: number,
 * }} [options]
 * @returns {Array<{
 *   faceIndices: number[],
 *   area: number,
 *   centroid: number[],
 *   normal: number[],
 *   angleSpreadDeg: number,
 * }>}
 */
function clusterFlatFaces(faces, interiorEdges, options = {}) {
  const {
    angleToleranceDeg = 8,
    planeDistanceTolerance = 0.01,
    minArea = 0.02,
  } = options;

  const uf = createUnionFind(faces.length);

  for (const { faceA, faceB } of interiorEdges) {
    const fa = faces[faceA];
    const fb = faces[faceB];

    const angle = angleBetweenDeg(fa.normal, fb.normal);
    if (angle > angleToleranceDeg) continue;

    const dist = planeDistance(fb.centroid, fa.centroid, fa.normal);
    if (dist > planeDistanceTolerance) continue;

    uf.union(faceA, faceB);
  }

  // Group faces by cluster root.
  const groups = new Map();
  for (const face of faces) {
    const root = uf.find(face.index);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(face);
  }

  const clusters = [];
  for (const groupFaces of groups.values()) {
    const totalArea = groupFaces.reduce((sum, f) => sum + f.area, 0);
    if (totalArea < minArea) continue;

    // Area-weighted centroid and average normal.
    let centroid = [0, 0, 0];
    let normalSum = [0, 0, 0];
    for (const f of groupFaces) {
      centroid = add(centroid, scale(f.centroid, f.area));
      normalSum = add(normalSum, scale(f.normal, f.area));
    }
    centroid = scale(centroid, 1 / totalArea);
    const normal = normalize(normalSum);

    // How far any individual face's normal strays from the cluster average -
    // used later as a confidence signal (a perfectly flat cluster is 0).
    let angleSpreadDeg = 0;
    for (const f of groupFaces) {
      angleSpreadDeg = Math.max(angleSpreadDeg, angleBetweenDeg(f.normal, normal));
    }

    clusters.push({
      faceIndices: groupFaces.map((f) => f.index),
      area: totalArea,
      centroid,
      normal,
      angleSpreadDeg,
    });
  }

  return clusters;
}

export { clusterFlatFaces };
