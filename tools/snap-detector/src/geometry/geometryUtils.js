/**
 * Pure geometry helpers. No Three.js scene graph, no file I/O.
 *
 * A "geometry descriptor" is the plain input shape every algorithm in this
 * package accepts:
 *   {
 *     positions: number[] | Float32Array   // flat xyz triples
 *     indices:   number[] | Uint32Array    // flat triangle vertex indices
 *   }
 *
 * CLI code (bin/snap-detect.js) is responsible for turning a loaded
 * THREE.BufferGeometry into this shape; nothing in src/geometry/ imports
 * three.
 */

// ---------------------------------------------------------------------------
// Vector math (plain [x, y, z] arrays)
// ---------------------------------------------------------------------------

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const length = (a) => Math.sqrt(dot(a, a));
const normalize = (a) => {
  const len = length(a);
  return len > 1e-12 ? scale(a, 1 / len) : [0, 0, 0];
};
const distance = (a, b) => length(sub(a, b));

/**
 * Angle between two (assumed unit-ish) vectors, in degrees.
 */
function angleBetweenDeg(a, b) {
  const na = normalize(a);
  const nb = normalize(b);
  const c = Math.min(1, Math.max(-1, dot(na, nb)));
  return (Math.acos(c) * 180) / Math.PI;
}

// ---------------------------------------------------------------------------
// Vertex access
// ---------------------------------------------------------------------------

function getVertex(positions, vertexIndex) {
  const o = vertexIndex * 3;
  return [positions[o], positions[o + 1], positions[o + 2]];
}

// ---------------------------------------------------------------------------
// Per-face data: normal, area, centroid
// ---------------------------------------------------------------------------

/**
 * @param {{positions:number[], indices:number[]}} geometry
 * @returns {Array<{index:number, a:number, b:number, c:number, normal:number[], area:number, centroid:number[]}>}
 */
function computeFaceData(geometry) {
  const { positions, indices } = geometry;
  const faceCount = indices.length / 3;
  const faces = new Array(faceCount);

  for (let f = 0; f < faceCount; f++) {
    const a = indices[f * 3];
    const b = indices[f * 3 + 1];
    const c = indices[f * 3 + 2];

    const pa = getVertex(positions, a);
    const pb = getVertex(positions, b);
    const pc = getVertex(positions, c);

    const edge1 = sub(pb, pa);
    const edge2 = sub(pc, pa);
    const rawNormal = cross(edge1, edge2);
    const area = length(rawNormal) / 2;
    const normal = normalize(rawNormal);
    const centroid = scale(add(add(pa, pb), pc), 1 / 3);

    faces[f] = { index: f, a, b, c, normal, area, centroid };
  }

  return faces;
}

// ---------------------------------------------------------------------------
// Vertex welding + edge topology
// ---------------------------------------------------------------------------

/**
 * Real export meshes (and Three.js primitive geometries) routinely duplicate
 * vertices at every hard edge / UV seam so each face can have its own
 * normal. Building adjacency from raw vertex indices would therefore treat
 * every hard edge as a mesh boundary, which is wrong. Welding by position
 * first gives us the topology a human would expect.
 *
 * @param {number[]} positions - flat xyz triples
 * @param {number} epsilon - vertices within this distance are the same point
 * @returns {{ canonicalOf: number[], canonicalPosition: Map<number, number[]> }}
 */
function weldVertices(positions, epsilon = 1e-5) {
  const scale = 1 / epsilon;
  const keyToCanonical = new Map();
  const canonicalOf = [];
  const canonicalPosition = new Map();

  const vertexCount = positions.length / 3;
  for (let v = 0; v < vertexCount; v++) {
    const p = getVertex(positions, v);
    const key = [
      Math.round(p[0] * scale),
      Math.round(p[1] * scale),
      Math.round(p[2] * scale),
    ].join(',');

    let canonicalId = keyToCanonical.get(key);
    if (canonicalId === undefined) {
      canonicalId = keyToCanonical.size;
      keyToCanonical.set(key, canonicalId);
      canonicalPosition.set(canonicalId, p);
    }
    canonicalOf[v] = canonicalId;
  }

  return { canonicalOf, canonicalPosition };
}

/**
 * Build the welded edge -> owning-face map for a geometry.
 *
 * @param {{positions:number[], indices:number[]}} geometry
 * @param {Array} faces - result of computeFaceData(geometry)
 * @param {number} epsilon
 * @returns {{
 *   canonicalOf: number[],
 *   canonicalPosition: Map<number, number[]>,
 *   edgeToFaces: Map<string, number[]>,
 *   faceCanonicalVerts: Array<[number, number, number]>
 * }}
 */
function buildWeldedTopology(geometry, faces, epsilon = 1e-5) {
  const { canonicalOf, canonicalPosition } = weldVertices(geometry.positions, epsilon);
  const edgeToFaces = new Map();
  const faceCanonicalVerts = new Array(faces.length);

  const edgeKey = (v1, v2) => (v1 < v2 ? `${v1}_${v2}` : `${v2}_${v1}`);

  for (const face of faces) {
    const ca = canonicalOf[face.a];
    const cb = canonicalOf[face.b];
    const cc = canonicalOf[face.c];
    faceCanonicalVerts[face.index] = [ca, cb, cc];

    for (const [v1, v2] of [[ca, cb], [cb, cc], [cc, ca]]) {
      const key = edgeKey(v1, v2);
      let owners = edgeToFaces.get(key);
      if (!owners) {
        owners = [];
        edgeToFaces.set(key, owners);
      }
      owners.push(face.index);
    }
  }

  return { canonicalOf, canonicalPosition, edgeToFaces, faceCanonicalVerts };
}

export {
  sub,
  add,
  scale,
  dot,
  cross,
  length,
  normalize,
  distance,
  angleBetweenDeg,
  getVertex,
  computeFaceData,
  weldVertices,
  buildWeldedTopology,
};
