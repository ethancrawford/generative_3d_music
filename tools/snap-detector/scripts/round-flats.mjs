import { loadGltfGeometries as loadGeometries } from '../src/loadGltfFile.js';
import { buildFaceAdjacency } from '../src/geometry/faceAdjacency.js';
import { clusterFlatFaces } from '../src/geometry/flatFaceClustering.js';

function inPlaneExtents(cluster, geometry, adjacency) {
  const normal = cluster.normal;
  const helper = Math.abs(normal[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const cross = (a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const norm = (a)=>{const l=Math.hypot(...a);return l>1e-12?a.map(x=>x/l):[0,0,0];};
  const u = norm(cross(helper, normal));
  const v = norm(cross(normal, u));
  let minU=Infinity,maxU=-Infinity,minV=Infinity,maxV=-Infinity;
  for (const fi of cluster.faceIndices) {
    const face = adjacency.faces[fi];
    for (const vi of [face.a, face.b, face.c]) {
      const p = [geometry.positions[vi*3]-cluster.centroid[0], geometry.positions[vi*3+1]-cluster.centroid[1], geometry.positions[vi*3+2]-cluster.centroid[2]];
      const pu = p[0]*u[0]+p[1]*u[1]+p[2]*u[2];
      const pv = p[0]*v[0]+p[1]*v[1]+p[2]*v[2];
      minU=Math.min(minU,pu); maxU=Math.max(maxU,pu); minV=Math.min(minV,pv); maxV=Math.max(maxV,pv);
    }
  }
  return { w: maxU-minU, h: maxV-minV };
}

const path = process.argv[2];
const meshes = await loadGeometries(path);

for (const mesh of meshes) {
  const adjacency = buildFaceAdjacency(mesh);
  const clusters = clusterFlatFaces(adjacency.faces, adjacency.getInteriorEdges(), { angleToleranceDeg: 8, planeDistanceTolerance: 0.01, minArea: 0.001 });
  console.log(`\n=== mesh "${mesh.name}": ${clusters.length} clusters (minArea 0.001) ===`);
  const sized = clusters.map(c => ({ ...c, ...inPlaneExtents(c, mesh, adjacency) }));
  // Look for roughly-square-aspect (circular-looking) clusters, sorted by area desc
  const roundish = sized.filter(c => Math.min(c.w,c.h)/Math.max(c.w,c.h) > 0.85).sort((a,b)=>b.area-a.area);
  console.log(`candidates with aspect ratio > 0.85 (roughly round footprint), top 10 by area:`);
  for (const c of roundish.slice(0, 10)) {
    console.log(`  area=${c.area.toFixed(4)} w=${c.w.toFixed(3)} h=${c.h.toFixed(3)} pos=[${c.centroid.map(n=>n.toFixed(3))}] normal=[${c.normal.map(n=>n.toFixed(2))}] faces=${c.faceIndices.length}`);
  }
}
