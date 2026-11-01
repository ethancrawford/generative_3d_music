/**
 * Prints the topology of each part: welded vertex/edge/face counts, open
 * boundary edges, connected pieces, and - for closed meshes - the genus,
 * which equals the number of through-holes.
 *
 * That last number is a useful cross-check against the detector: if a part
 * has genus 5 you should expect five holes' worth of rims, and if it doesn't
 * get them something is wrong. (Genus is only meaningful when
 * "open boundary edges" is 0.)
 *
 * Usage: node scripts/topology.mjs path/to/part.glb [more files...]
 */
import { loadGltfGeometries } from '../src/loadGltfFile.js';
import { buildFaceAdjacency } from '../src/geometry/faceAdjacency.js';

for (const filePath of process.argv.slice(2)) {
  console.log(`\n=== ${filePath} ===`);
  for (const part of await loadGltfGeometries(filePath)) {
    const adjacency = buildFaceAdjacency(part);
    const V = adjacency.canonicalPosition.size;
    const E = adjacency.edgeToFaces.size;
    const F = adjacency.faces.length;
    const boundaryEdges = adjacency.getBoundaryEdges().length;
    const euler = V - E + F;

    // connected pieces, via union-find over welded vertices
    const parent = new Map();
    const find = (x) => { while ((parent.get(x) ?? x) !== x) x = parent.get(x); return x; };
    for (const face of adjacency.faces) {
      const ids = [face.a, face.b, face.c].map((v) => adjacency.canonicalOf[v]);
      ids.forEach((id) => { if (!parent.has(id)) parent.set(id, id); });
      for (const id of ids.slice(1)) {
        const a = find(ids[0]);
        const b = find(id);
        if (a !== b) parent.set(a, b);
      }
    }
    const pieces = new Set([...parent.keys()].map(find)).size;

    const closed = boundaryEdges === 0;
    const genus = (2 * pieces - euler) / 2;
    console.log(
      `  "${part.name}": V=${V} E=${E} F=${F} | open boundary edges=${boundaryEdges} | pieces=${pieces} | ` +
      (closed ? `closed, through-holes (genus)=${genus}` : 'not closed - genus not meaningful')
    );
  }
}
