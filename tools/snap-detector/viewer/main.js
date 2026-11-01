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
import { readDroppedFiles, pairModelsAndSidecars } from './dragDropLoader.js';
import { checkGltfSelfContained, describeExternalReferenceError } from './gltfSelfContained.js';
import { passesFilter } from './candidateFilter.js';

const params = new URLSearchParams(window.location.search);
const modelUrl = params.get('model') ?? '/sample.gltf';
const candidatesUrl = params.get('candidates') ?? '/sample.detected.json';

const viewport = document.getElementById('viewport');
const sourceLabel = document.getElementById('source-label');
const candidateList = document.getElementById('candidate-list');
const emptyState = document.getElementById('empty-state');
const dropOverlay = document.getElementById('drop-overlay');
const confidenceFilter = document.getElementById('confidence-filter');
const confidenceValueLabel = document.getElementById('confidence-value');
const exposureFilter = document.getElementById('exposure-filter');
const exposureValueLabel = document.getElementById('exposure-value');
const filterCount = document.getElementById('filter-count');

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

// Tracks whatever model is currently loaded so a second drop (or a future
// pair-switching UI) can remove it before adding the next one, rather than
// accumulating models in the scene.
let currentModel = null;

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

/**
 * Hue carries confidence (red -> green); saturation carries exposure, so a
 * candidate that's confidently flat but poorly exposed reads as grey rather
 * than vivid green - "looks like a great surface, but it's buried" becomes
 * visible at a glance instead of needing the sidebar's numbers to notice.
 * Full exposure (1) leaves saturation unchanged; exposure 0 desaturates
 * fully to grey regardless of how high confidence is.
 */
function candidateColour(candidate) {
  const hue = 0.33 * Math.max(0, Math.min(1, candidate.confidence));
  const saturation = 0.85 * Math.max(0, Math.min(1, candidate.exposure));
  return new Color().setHSL(hue, saturation, 0.5);
}

// Candidates at or above this always show their full extent (ring/panel);
// below it, the extent is hidden by default and only appears on hover - see
// renderCandidates(). With 170+ overlapping candidates on a real greeble
// part, showing every extent simultaneously is unreadable regardless of how
// good the underlying detection is; the dot alone (always shown, for
// whatever passes the confidence *filter* below) still marks that something
// was found there.
const EXTENT_ALWAYS_VISIBLE_CONFIDENCE = 0.7;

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
  const colour = candidateColour(candidate);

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
  // Hidden below EXTENT_ALWAYS_VISIBLE_CONFIDENCE by default; renderCandidates()
  // reveals it on hover regardless of confidence.
  const ring = new Mesh(
    new TorusGeometry(candidate.type.size, candidate.type.size * 0.04, 8, 32),
    new MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.6, depthTest: false })
  );
  ring.position.set(...candidate.position);
  ring.quaternion.copy(orientationFromNormal(candidate.normal));
  ring.visible = candidate.confidence >= EXTENT_ALWAYS_VISIBLE_CONFIDENCE;
  group.add(ring);
  group.userData.extentMesh = ring;

  return group;
}

function buildFaceMarker(candidate) {
  const group = new Group();
  const colour = candidateColour(candidate);

  const dot = createSnapPointMarker({
    position: candidate.position,
    colour,
    radius: 0.04 + 0.03 * candidate.confidence,
  });
  group.add(dot);

  // A thin, near-transparent panel at the cluster's detected size/orientation
  // - the visual counterpart to the circular ring above. Same hover/threshold
  // visibility gating - see EXTENT_ALWAYS_VISIBLE_CONFIDENCE.
  const { w, h } = candidate.type.size;
  const panel = new Mesh(
    new BoxGeometry(Math.max(w, 0.01), Math.max(h, 0.01), 0.01),
    new MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.25, depthTest: false })
  );
  panel.position.set(...candidate.position);
  panel.quaternion.copy(orientationFromNormal(candidate.normal));
  panel.visible = candidate.confidence >= EXTENT_ALWAYS_VISIBLE_CONFIDENCE;
  group.add(panel);
  group.userData.extentMesh = panel;

  return group;
}

// Full candidate set from whatever's currently loaded, independent of the
// confidence filter below - kept so moving the slider can re-filter without
// needing to reload or re-fetch anything.
let lastCandidates = [];

function renderCandidates(candidates) {
  lastCandidates = candidates;

  const confidenceThreshold = Number(confidenceFilter.value);
  const exposureThreshold = Number(exposureFilter.value);
  const visible = candidates.filter((c) => passesFilter(c, { confidenceThreshold, exposureThreshold }));

  markerGroup.clear();
  candidateList.innerHTML = '';

  filterCount.textContent = candidates.length > 0
    ? `Showing ${visible.length} of ${candidates.length} candidate(s)`
    : '';

  if (candidates.length === 0) {
    emptyState.style.display = 'block';
    return;
  }
  emptyState.style.display = 'none';

  const sorted = [...visible].sort((a, b) => b.confidence - a.confidence);

  for (const candidate of sorted) {
    const marker = candidate.type.class === 'circular'
      ? buildCircularMarker(candidate)
      : buildFaceMarker(candidate);
    marker.userData.candidateId = candidate.id;
    markerGroup.add(marker);

    const item = document.createElement('li');
    const swatch = document.createElement('span');
    swatch.className = 'swatch';
    swatch.style.background = `#${candidateColour(candidate).getHexString()}`;

    const label = document.createElement('span');
    label.textContent = `${candidate.id} (${candidate.type.class}${candidate.type.feature ? ` · ${candidate.type.feature}` : ''})`;

    const confidenceEl = document.createElement('span');
    confidenceEl.className = 'confidence';
    confidenceEl.title = 'confidence / exposure';
    confidenceEl.textContent = `${candidate.confidence.toFixed(2)} / ${candidate.exposure.toFixed(2)}`;

    const left = document.createElement('span');
    left.appendChild(swatch);
    left.appendChild(label);

    item.appendChild(left);
    item.appendChild(confidenceEl);
    candidateList.appendChild(item);

    // Hovering a list entry reveals its extent (ring/panel) regardless of
    // confidence, then restores whatever EXTENT_ALWAYS_VISIBLE_CONFIDENCE
    // would otherwise dictate on mouse-out - this is the main answer to
    // "everything overlaps": low-confidence candidates are still
    // individually inspectable, just not all shown full-size at once.
    const extentMesh = marker.userData.extentMesh;
    item.addEventListener('mouseenter', () => { extentMesh.visible = true; });
    item.addEventListener('mouseleave', () => {
      extentMesh.visible = candidate.confidence >= EXTENT_ALWAYS_VISIBLE_CONFIDENCE;
    });
  }
}

confidenceFilter.addEventListener('input', () => {
  confidenceValueLabel.textContent = Number(confidenceFilter.value).toFixed(2);
  renderCandidates(lastCandidates);
});

exposureFilter.addEventListener('input', () => {
  exposureValueLabel.textContent = Number(exposureFilter.value).toFixed(2);
  renderCandidates(lastCandidates);
});

// ---------------------------------------------------------------------------
// Applying a loaded (model, candidates) pair to the scene
// ---------------------------------------------------------------------------

/**
 * Swap in a newly-loaded model + its candidates, replacing whatever was
 * there before. Shared by both the initial query-param load and every
 * subsequent drag-drop load, so there's exactly one place that knows how to
 * "show this part".
 */
function applyLoadedPart(modelObject3D, candidates, label) {
  if (currentModel) {
    scene.remove(currentModel);
  }
  currentModel = modelObject3D;
  scene.add(currentModel);

  sourceLabel.textContent = label;
  renderCandidates(candidates);
}

// ---------------------------------------------------------------------------
// Loading from URLs (initial ?model=&candidates= query params)
// ---------------------------------------------------------------------------

async function loadCandidatesFromUrl(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
  const sidecar = await response.json();
  return sidecar.candidates ?? [];
}

function loadModelFromUrl(url) {
  return new Promise((resolve, reject) => {
    new GLTFLoader().load(url, (gltf) => resolve(gltf.scene), undefined, reject);
  });
}

async function loadInitialFromQueryParams() {
  try {
    const [model, candidates] = await Promise.all([
      loadModelFromUrl(modelUrl),
      loadCandidatesFromUrl(candidatesUrl),
    ]);
    applyLoadedPart(model, candidates, modelUrl);
  } catch (error) {
    console.error(`[viewer] Failed to load ${modelUrl} / ${candidatesUrl}:`, error);
    sourceLabel.textContent = `${modelUrl} (failed to load - see console)`;
  }
}

// ---------------------------------------------------------------------------
// Loading from dropped files
// ---------------------------------------------------------------------------

/**
 * GLTFLoader.parse() has no way to fetch sibling resources (a separate
 * `.bin` buffer, external textures) in a drag-drop context - see
 * viewer/gltfSelfContained.js for the full reasoning. Wraps that pure check
 * with the "throw a clear error, or do nothing" shape loadDroppedPair wants;
 * binary .glb files (checkGltfSelfContained returns null for non-JSON input)
 * are always fine and skip straight through.
 */
function assertSelfContainedGltfJson(jsonText, fileName) {
  const result = checkGltfSelfContained(jsonText, fileName);
  if (result && !result.selfContained) {
    throw new Error(describeExternalReferenceError(result));
  }
}

function parseModel(data, fileName) {
  return new Promise((resolve, reject) => {
    new GLTFLoader().parse(data, '', (gltf) => resolve(gltf.scene), (error) =>
      reject(new Error(`Failed to parse "${fileName}": ${error.message ?? error}`))
    );
  });
}

async function loadDroppedPair({ stem, modelEntry, sidecarEntry }) {
  const modelName = modelEntry.file.name;
  const isBinary = modelName.toLowerCase().endsWith('.glb');

  const sidecarText = await sidecarEntry.file.text();
  const candidates = JSON.parse(sidecarText).candidates ?? [];

  const modelData = isBinary
    ? await modelEntry.file.arrayBuffer()
    : await modelEntry.file.text();

  if (!isBinary) assertSelfContainedGltfJson(modelData, modelName);

  const model = await parseModel(modelData, modelName);
  applyLoadedPart(model, candidates, `${stem} (dropped)`);
}

async function handleDrop(dataTransferItems) {
  const files = await readDroppedFiles(dataTransferItems);
  const { pairs, unmatchedModels, unmatchedSidecars } = pairModelsAndSidecars(files);

  if (pairs.length === 0) {
    const hints = [];
    if (unmatchedModels.length > 0) {
      hints.push(`found ${unmatchedModels.length} model(s) with no matching .detected.json - run "pnpm detect" on this folder first?`);
    }
    if (unmatchedSidecars.length > 0) {
      hints.push(`found ${unmatchedSidecars.length} .detected.json file(s) with no matching model.`);
    }
    if (hints.length === 0) hints.push('no .glb/.gltf + .detected.json pairs found in what was dropped.');

    console.warn('[viewer]', ...hints);
    sourceLabel.textContent = hints.join(' ');
    return;
  }

  if (pairs.length > 1) {
    console.info(
      `[viewer] ${pairs.length} pairs found; loading "${pairs[0].stem}" first. ` +
      `Others available: ${pairs.slice(1).map((p) => p.stem).join(', ')} ` +
      `(switching between them without re-dropping isn't built yet).`
    );
  }

  try {
    await loadDroppedPair(pairs[0]);
  } catch (error) {
    console.error('[viewer] Failed to load dropped pair:', error);
    sourceLabel.textContent = `${error.message}`;
  }
}

// ---------------------------------------------------------------------------
// Drag-and-drop wiring
// ---------------------------------------------------------------------------
//
// Listeners are on `window`, not a dedicated drop-target element: the whole
// point of dropping a folder here is that there's no need to aim, and the
// browser's default action on an unhandled drop (navigating to the file) has
// to be prevented for every element the drag might pass over on its way to
// wherever it's released, not just one target area.

let dragDepth = 0; // survives dragenter/dragleave firing on nested children

window.addEventListener('dragenter', (event) => {
  event.preventDefault();
  dragDepth++;
  dropOverlay.classList.add('visible');
});

window.addEventListener('dragover', (event) => {
  event.preventDefault(); // required, or the browser refuses to fire 'drop'
});

window.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dropOverlay.classList.remove('visible');
});

window.addEventListener('drop', (event) => {
  event.preventDefault();
  dragDepth = 0;
  dropOverlay.classList.remove('visible');
  handleDrop(event.dataTransfer.items);
});

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

loadInitialFromQueryParams();
