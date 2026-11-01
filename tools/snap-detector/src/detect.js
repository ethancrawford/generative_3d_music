import { buildFaceAdjacency } from './geometry/faceAdjacency.js';
import { clusterFlatFaces } from './geometry/flatFaceClustering.js';
import { traceBoundaryLoops } from './geometry/boundaryLoops.js';
import { fitCircleToLoop } from './geometry/circleFit.js';
import { scoreFlatFace, scoreCircular, scoreRim, computeAreaPercentiles } from './geometry/confidenceScoring.js';
import { computeExposure } from './geometry/exposure.js';
import { findRimLoops } from './geometry/rimLoops.js';

/**
 * Run flat-face + circular-socket detection against one geometry descriptor.
 *
 * @param {{positions:number[], indices:number[]}} geometry
 * @param {object} [config] - see config/default.json for shape; any subset
 *   may be supplied, missing values fall back to the defaults below.
 * @returns {{
 *   candidates: Array,       // see src/schema.js
 *   skippedBoundaryVertexIds: number[],
 *   faceCount: number,
 * }}
 */
function detectCandidates(geometry, config = {}) {
  const weldEpsilon = config.weldEpsilon ?? 1e-5;
  const flatFaceCfg = {
    angleToleranceDeg: 8,
    planeDistanceTolerance: 0.01,
    minArea: 0.02,
    ...config.flatFace,
  };
  const circularCfg = {
    maxResidualRatio: 0.05,
    minLoopPoints: 5,
    ...config.circular,
  };
  const exposureCfg = {
    sampleCount: 7,
    coneAngleDeg: 12,
    maxDistance: 0.5,
    rayOriginEpsilon: 1e-4,
    ...config.exposure,
  };
  const rimCfg = {
    sharpAngleDeg: 35,
    maxResidualRatio: 0.05,
    minLoopPoints: 8,
    minRadius: 0,
    ...config.rim,
  };

  const adjacency = buildFaceAdjacency(geometry, { weldEpsilon });
  const candidates = [];

  // --- Flat faces -----------------------------------------------------------
  const clusters = clusterFlatFaces(adjacency.faces, adjacency.getInteriorEdges(), flatFaceCfg);

  // Percentile, not an absolute multiple of minArea: see
  // confidenceScoring.js for why - in short, an absolute threshold let a
  // tiny facet on a faceted surface score almost as "confident" as the
  // one genuinely large panel on the same part, once both were flat.
  const sizePercentiles = computeAreaPercentiles(clusters.map((c) => c.area));

  clusters.forEach((cluster, i) => {
    const { w, h } = inPlaneExtents(cluster, geometry, adjacency);
    const confidence = scoreFlatFace({
      angleSpreadDeg: cluster.angleSpreadDeg,
      angleToleranceDeg: flatFaceCfg.angleToleranceDeg,
      sizePercentile: sizePercentiles[i],
    });

    // A candidate's own source faces are excluded from its exposure test -
    // otherwise a ray cast from exactly on the surface it belongs to would
    // risk grazing that same surface before it ever gets anywhere.
    const exposure = computeExposure(
      { position: cluster.centroid, normal: cluster.normal },
      adjacency.faces,
      geometry,
      { ...exposureCfg, excludeFaceIndices: new Set(cluster.faceIndices) }
    );

    candidates.push({
      id: `flat_${String(i).padStart(3, '0')}`,
      type: { class: 'face', size: { w, h } },
      position: cluster.centroid,
      normal: cluster.normal,
      confidence,
      exposure,
      role: null,
      source: { faceIndices: cluster.faceIndices },
      reviewed: false,
    });
  });

  // --- Circular sockets -------------------------------------------------------
  const { loops, skippedVertexIds } = traceBoundaryLoops(
    adjacency.getBoundaryEdges(),
    adjacency.canonicalPosition
  );

  let circularIndex = 0;
  for (const loop of loops) {
    if (loop.points.length < circularCfg.minLoopPoints) continue;

    const fit = fitCircleToLoop(loop.points);
    if (!fit) continue;

    const confidence = scoreCircular({
      residualRatio: fit.residualRatio,
      maxResidualRatio: circularCfg.maxResidualRatio,
    });

    // Unlike flat-face candidates, a circular candidate's position sits at
    // the centre of an opening rather than on a source triangle's own
    // surface, so there's no single obvious set of "own faces" to exclude -
    // the rayOriginEpsilon offset alone is relied on here. Worth revisiting
    // if real data turns up circular candidates with implausibly low
    // exposure that a visual check shows are actually fine.
    const exposure = computeExposure(
      { position: fit.center, normal: fit.normal },
      adjacency.faces,
      geometry,
      exposureCfg
    );

    // Candidates far outside tolerance are still reported (with a low score)
    // rather than dropped, so a human reviewing borderline cases can still
    // see them; only genuinely degenerate fits are excluded earlier.
    candidates.push({
      id: `circular_${String(circularIndex++).padStart(3, '0')}`,
      type: { class: 'circular', size: fit.radius, feature: 'opening' },
      position: fit.center,
      normal: fit.normal,
      confidence,
      exposure,
      role: null,
      source: { edgeLoop: loop.vertexIds },
      reviewed: false,
    });
  }

  // --- Circular rims (holes and bosses in closed meshes) --------------------
  // The boundary-loop pass above only sees gaps in the surface. A through-hole
  // in a watertight solid has no gap, so it's found here instead, as a loop of
  // sharp edges. One candidate per rim: a hole yields one at each end (and one
  // per step of a counterbore), which is what a mating part actually seats
  // against. Grouping a hole's rims into one feature is left to later work.
  const rims = findRimLoops(adjacency, rimCfg);
  const radiusPercentiles = computeAreaPercentiles(rims.map((rim) => rim.radius));

  rims.forEach((rim, i) => {
    const confidence = scoreRim({
      residualRatio: rim.residualRatio,
      maxResidualRatio: rimCfg.maxResidualRatio,
      sizePercentile: radiusPercentiles[i],
    });
    const exposure = computeExposure(
      { position: rim.center, normal: rim.axis },
      adjacency.faces,
      geometry,
      exposureCfg
    );

    candidates.push({
      id: `rim_${String(i).padStart(3, '0')}`,
      type: { class: 'circular', size: rim.radius, feature: rim.feature },
      position: rim.center,
      normal: rim.axis,
      confidence,
      exposure,
      role: null,
      source: { edgeLoop: rim.vertexIds },
      reviewed: false,
    });
  });

  return {
    candidates,
    skippedBoundaryVertexIds: skippedVertexIds,
    faceCount: adjacency.faces.length,
  };
}

/**
 * Project a flat-face cluster's vertices onto its own plane and measure the
 * axis-aligned extent there, as a simple width/height stand-in for its size.
 * Not a true oriented-bounding-box fit - good enough for a Phase 1 candidate
 * label, revisit if reviewers find the w/h values misleading.
 */
function inPlaneExtents(cluster, geometry, adjacency) {
  const normal = cluster.normal;
  const helper = Math.abs(normal[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const u = normaliseLocal(crossLocal(helper, normal));
  const v = normaliseLocal(crossLocal(normal, u));

  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;

  for (const faceIndex of cluster.faceIndices) {
    const face = adjacency.faces[faceIndex];
    for (const vertexIndex of [face.a, face.b, face.c]) {
      const p = [
        geometry.positions[vertexIndex * 3] - cluster.centroid[0],
        geometry.positions[vertexIndex * 3 + 1] - cluster.centroid[1],
        geometry.positions[vertexIndex * 3 + 2] - cluster.centroid[2],
      ];
      const pu = p[0] * u[0] + p[1] * u[1] + p[2] * u[2];
      const pv = p[0] * v[0] + p[1] * v[1] + p[2] * v[2];
      minU = Math.min(minU, pu);
      maxU = Math.max(maxU, pu);
      minV = Math.min(minV, pv);
      maxV = Math.max(maxV, pv);
    }
  }

  return { w: maxU - minU, h: maxV - minV };
}

function crossLocal(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function normaliseLocal(a) {
  const len = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
  return len > 1e-12 ? [a[0] / len, a[1] / len, a[2] / len] : [0, 0, 0];
}

export { detectCandidates };
