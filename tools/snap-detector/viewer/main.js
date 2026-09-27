import {
  Group,
  Vector3,
  Quaternion,
  Color,
  BoxGeometry,
  MeshBasicMaterial,
  Mesh,
  TorusGeometry,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// Genuinely shared with the main app - see docs/snap-point-detector-phase-1-plan.md,
// Section 1. This relative import is why the tool lives inside the monorepo
// checkout (tools/snap-detector) rather than being fully standalone; see
// viewer/README.md.
import { createSnapPointMarker } from '../../../src/factories/snap_point_marker.js';

import { createRenderer } from './factories/renderer.js';
import { createCamera } from './factories/camera.js';
import { createScene } from './factories/scene.js';
import { createOrbitControls } from './factories/orbitControls.js';

const params = new URLSearchParams(window.location.search);
const modelUrl = params.get('model') ?? '/sample.gltf';
const candidatesUrl = params.get('candidates') ?? '/sample.detected.json';

const viewport = document.getElementById('viewport');
const sourceLabel = document.getElementById('source-label');
const candidateList = document.getElementById('candidate-list');
const emptyState = document.getElementById('empty-state');

// ---------------------------------------------------------------------------
// Scene setup
// ---------------------------------------------------------------------------

const renderer = createRenderer(viewport);
viewport.appendChild(renderer.domElement);

const scene = createScene();
const camera = createCamera(viewport.clientWidth / viewport.clientHeight);
const controls = createOrbitControls(camera, renderer.domElement);

const markerGroup = new Group();
scene.add(markerGroup);

window.addEventListener('resize', () => {
  camera.aspect = viewport.clientWidth / viewport.clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(viewport.clientWidth, viewport.clientHeight);
});

renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
});

// ---------------------------------------------------------------------------
// Confidence -> colour (red = low, green = high)
// ---------------------------------------------------------------------------

function confidenceColour(confidence) {
  return new Color().setHSL(0.33 * Math.max(0, Math.min(1, confidence)), 0.85, 0.5);
}

// ---------------------------------------------------------------------------
// Candidate visualisation
// ---------------------------------------------------------------------------

/**
 * A quaternion that rotates the local +Z axis to point along `normal`.
 * Used to orient flat markers/rings to the candidate's detected normal.
 */
function orientationFromNormal(normal) {
  const target = new Vector3(normal[0], normal[1], normal[2]).normalize();
  return new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), target);
}

function buildCircularMarker(candidate) {
  const group = new Group();
  const colour = confidenceColour(candidate.confidence);

  // The shared marker gives a consistent "there is a snap point here" dot;
  // scaled gently by confidence so low-confidence candidates read as
  // visually less certain, not just differently coloured.
  const dot = createSnapPointMarker({
    position: candidate.position,
    colour,
    radius: 0.04 + 0.03 * candidate.confidence,
  });
  group.add(dot);

  // A ring at the actual detected radius/orientation - this is what makes a
  // circular candidate distinguishable from a face candidate at a glance,
  // and lets a reviewer sanity-check the fitted radius against the mesh.
  const ring = new Mesh(
    new TorusGeometry(candidate.type.size, candidate.type.size * 0.04, 8, 32),
    new MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.6, depthTest: false })
  );
  ring.position.set(...candidate.position);
  ring.quaternion.copy(orientationFromNormal(candidate.normal));
  group.add(ring);

  return group;
}

function buildFaceMarker(candidate) {
  const group = new Group();
  const colour = confidenceColour(candidate.confidence);

  const dot = createSnapPointMarker({
    position: candidate.position,
    colour,
    radius: 0.04 + 0.03 * candidate.confidence,
  });
  group.add(dot);

  // A thin, near-transparent panel at the cluster's detected size/orientation
  // - the visual counterpart to the circular ring above.
  const { w, h } = candidate.type.size;
  const panel = new Mesh(
    new BoxGeometry(Math.max(w, 0.01), Math.max(h, 0.01), 0.01),
    new MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.25, depthTest: false })
  );
  panel.position.set(...candidate.position);
  panel.quaternion.copy(orientationFromNormal(candidate.normal));
  group.add(panel);

  return group;
}

function renderCandidates(candidates) {
  markerGroup.clear();
  candidateList.innerHTML = '';

  if (candidates.length === 0) {
    emptyState.style.display = 'block';
    return;
  }
  emptyState.style.display = 'none';

  const sorted = [...candidates].sort((a, b) => b.confidence - a.confidence);

  for (const candidate of sorted) {
    const marker = candidate.type.class === 'circular'
      ? buildCircularMarker(candidate)
      : buildFaceMarker(candidate);
    marker.userData.candidateId = candidate.id;
    markerGroup.add(marker);

    const item = document.createElement('li');
    const swatch = document.createElement('span');
    swatch.className = 'swatch';
    swatch.style.background = `#${confidenceColour(candidate.confidence).getHexString()}`;

    const label = document.createElement('span');
    label.textContent = `${candidate.id} (${candidate.type.class})`;

    const confidenceEl = document.createElement('span');
    confidenceEl.className = 'confidence';
    confidenceEl.textContent = candidate.confidence.toFixed(2);

    const left = document.createElement('span');
    left.appendChild(swatch);
    left.appendChild(label);

    item.appendChild(left);
    item.appendChild(confidenceEl);
    candidateList.appendChild(item);
  }
}

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------

async function loadCandidates(url) {
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
    const sidecar = await response.json();
    return sidecar.candidates ?? [];
  } catch (error) {
    console.error(`[viewer] Failed to load candidates from ${url}:`, error);
    return [];
  }
}

function loadModel(url) {
  return new Promise((resolve, reject) => {
    new GLTFLoader().load(url, (gltf) => resolve(gltf.scene), undefined, reject);
  });
}

async function main() {
  sourceLabel.textContent = `${modelUrl}`;

  try {
    const model = await loadModel(modelUrl);
    scene.add(model);
  } catch (error) {
    console.error(`[viewer] Failed to load model from ${modelUrl}:`, error);
    sourceLabel.textContent = `${modelUrl} (failed to load - see console)`;
  }

  const candidates = await loadCandidates(candidatesUrl);
  renderCandidates(candidates);
}

main();
