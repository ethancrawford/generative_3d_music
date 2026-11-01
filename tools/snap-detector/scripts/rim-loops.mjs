/**
 * Prototype: find circular "rim" loops in CLOSED meshes - loops of sharp
 * (creased) edges, not open boundary edges. Also reports genus, since a
 * watertight mesh with N through-holes has genus N.
 * Usage: node scripts/rim-loops.mjs path/to/part.glb
 */
import '../src/nodeShims.js';
import fs from 'node:fs';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { extractMeshGeometries } from '../src/gltfGeometry.js';
import { buildFaceAdjacency } from '../src/geometry/faceAdjacency.js';
import { traceBoundaryLoops } from '../src/geometry/boundaryLoops.js';
import { fitCircleToLoop } from '../src/geometry/circleFit.js';
import { angleBetweenDeg, dot, sub } from '../src/geometry/geometryUtils.js';

async function load(path) {
  const buffer = fs.readFileSync(path);
  const data = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
  const scene = await new Promise((res, rej) => new GLTFLoader().parse(data, '', (g) => res(g.scene), rej));
  return extractMeshGeometries(scene);
}

// Merge every primitive in the file into ONE geometry (what a fix should do:
// glTF splits a single Blender mesh into one primitive per material).
function merge(meshes) {
  const positions = [], indices = [];
  let offset = 0;
  for (const m of meshes) {
    positions.push(...m.positions);
    indices.push(...m.indices.map((i) => i + offset));
    offset += m.positions.length / 3;
  }
  return { positions, indices };
}

const SHARP_DEG = 35;
const meshes = await load(process.argv[2]);
console.log(`file has ${meshes.length} primitive(s): ${meshes.map((m) => `${m.name}(${m.indices.length / 3} tris)`).join(', ')}`);
const geometry = merge(meshes);
const adj = buildFaceAdjacency(geometry);

const V = adj.canonicalPosition.size, E = adj.edgeToFaces.size, F = adj.faces.length;
const boundary = adj.getBoundaryEdges().length;
const chi = V - E + F;
const parent = new Map();
const find = (x) => { while ((parent.get(x) ?? x) !== x) { x = parent.get(x); } return x; };
for (const f of adj.faces) {
  const ids = [adj.canonicalOf[f.a], adj.canonicalOf[f.b], adj.canonicalOf[f.c]];
  for (const id of ids) if (!parent.has(id)) parent.set(id, id);
  for (const id of ids.slice(1)) { const a = find(ids[0]), b = find(id); if (a !== b) parent.set(a, b); }
}
const components = new Set([...parent.keys()].map(find)).size;
const genus = (2 * components - chi) / 2;
console.log(`welded V=${V} E=${E} F=${F} | open boundary edges=${boundary} | euler=${chi} | components=${components} | implied through-holes (genus, valid only if closed)=${genus}`);

const sharp = [];
for (const [key, owners] of adj.edgeToFaces) {
  if (owners.length !== 2) continue;
  const [fa, fb] = owners.map((i) => adj.faces[i]);
  if (angleBetweenDeg(fa.normal, fb.normal) > SHARP_DEG) {
    const [v1, v2] = key.split('_').map(Number);
    sharp.push({ v1, v2 });
  }
}
const { loops } = traceBoundaryLoops(sharp, adj.canonicalPosition);
console.log(`sharp edges (>${SHARP_DEG}deg): ${sharp.length}, traced loops: ${loops.length}`);

const results = [];
for (const loop of loops) {
  if (loop.points.length < 8) continue;
  const fit = fitCircleToLoop(loop.points);
  if (!fit || fit.residualRatio > 0.03) continue;
  let towardAxis = 0, awayFromAxis = 0;
  const n = loop.vertexIds.length;
  for (let i = 0; i < n; i++) {
    const a = loop.vertexIds[i], b = loop.vertexIds[(i + 1) % n];
    const owners = adj.edgeToFaces.get(a < b ? `${a}_${b}` : `${b}_${a}`) ?? [];
    for (const fi of owners) {
      const f = adj.faces[fi];
      if (Math.abs(dot(f.normal, fit.normal)) > 0.5) continue;
      if (dot(f.normal, sub(fit.center, f.centroid)) > 0) towardAxis++; else awayFromAxis++;
    }
  }
  results.push({ radius: fit.radius, centre: fit.center, axis: fit.normal, pts: loop.points.length,
    residual: fit.residualRatio, kind: towardAxis >= awayFromAxis ? 'HOLE' : 'boss/cylinder' });
}
results.sort((a, b) => b.radius - a.radius);
console.log(`circular rim loops (residual<3%): ${results.length}`);
for (const r of results.slice(0, 14)) {
  console.log(`  ${r.kind.padEnd(13)} r=${r.radius.toFixed(4)} pts=${r.pts} resid=${r.residual.toFixed(4)} centre=[${r.centre.map((x) => x.toFixed(3))}] axis=[${r.axis.map((x) => Math.abs(x) < 1e-3 ? '0' : x.toFixed(2))}]`);
}
