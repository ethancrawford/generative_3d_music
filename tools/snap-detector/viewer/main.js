import {
  Group,
  Box3,
  Vector3,
  Quaternion,
  Color,
  BoxGeometry,
  MeshBasicMaterial,
  Mesh,
  TorusGeometry,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';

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
import { createReviewState, summariseProgress } from './reviewState.js';
import { createAutosave } from './autosave.js';
import { pickNearest } from './pickNearest.js';
import { buildListOrder, step } from './listOrder.js';
import * as library from './libraryClient.js';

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
const showRejectedCheckbox = document.getElementById('show-rejected');
const rejectedSection = document.getElementById('rejected-section');
const rejectedList = document.getElementById('rejected-list');
const orphansDetails = document.getElementById('orphans');
const orphansSummary = document.getElementById('orphans-summary');
const orphansList = document.getElementById('orphans-list');
const partPicker = document.getElementById('part-picker');
const partSelect = document.getElementById('part-select');
const saveIndicator = document.getElementById('save-indicator');
const saveText = document.getElementById('save-text');
const detailEmpty = document.getElementById('detail-empty');
const detailPanel = document.getElementById('detail');
const detailTitle = document.getElementById('detail-title');
const detailMeta = document.getElementById('detail-meta');
const detailHint = document.getElementById('detail-hint');
const statusButtons = [...document.querySelectorAll('#detail .status-buttons button')];
const roleInput = document.getElementById('role-input');
const roleOptions = document.getElementById('role-options');
const dotScale = document.getElementById('dot-scale');
const dotScaleValue = document.getElementById('dot-scale-value');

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

// Cyan sits outside the red->green confidence scale, so accepted can never be
// mistaken for "high confidence".
const ACCEPTED_OUTLINE_COLOUR = 0x00e5ff;
const SELECTED_OUTLINE_COLOUR = 0xffffff;

/**
 * A quaternion that rotates the local +Z axis to point along `normal`.
 * Used to orient flat markers/rings to the candidate's detected normal.
 */
function orientationFromNormal(normal) {
  const target = new Vector3(normal[0], normal[1], normal[2]).normalize();
  return new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), target);
}

// WebGL's native lines are always 1px, too thin to read against the filled
// rings, so outlines use three's screen-space line addon (LineMaterial needs
// the viewport size to turn a pixel width into geometry).

/** Segment pairs (flat xyz array) approximating a circle in the local XY plane. */
function circleSegments(radius, segments = 48) {
  const out = [];
  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * Math.PI * 2;
    const a1 = ((i + 1) / segments) * Math.PI * 2;
    out.push(Math.cos(a0) * radius, Math.sin(a0) * radius, 0, Math.cos(a1) * radius, Math.sin(a1) * radius, 0);
  }
  return out;
}

function rectangleSegments(w, h) {
  const x = w / 2;
  const y = h / 2;
  return [-x, -y, 0, x, -y, 0, x, -y, 0, x, y, 0, x, y, 0, -x, y, 0, -x, y, 0, -x, -y, 0];
}

function thickLine(segments, colour, widthPx, { position, normal }) {
  const geometry = new LineSegmentsGeometry();
  geometry.setPositions(segments);
  const material = new LineMaterial({ color: colour, linewidth: widthPx, depthTest: false });
  material.resolution.set(viewport.clientWidth, viewport.clientHeight);
  const line = new LineSegments2(geometry, material);
  line.position.set(...position);
  line.quaternion.copy(orientationFromNormal(normal));
  return line;
}

function updateLineResolutions() {
  markerGroup.traverse((object) => {
    if (object.material?.isLineMaterial) object.material.resolution.set(viewport.clientWidth, viewport.clientHeight);
  });
}
window.addEventListener('resize', updateLineResolutions);

/** Bright outline following the candidate's extent (ring or panel edges). */
function buildOutline(candidate, colour) {
  const segments = candidate.type.class === 'circular'
    ? circleSegments(candidate.type.size)
    : rectangleSegments(Math.max(candidate.type.size.w, 0.01), Math.max(candidate.type.size.h, 0.01));
  return thickLine(segments, colour, 3, candidate);
}

function buildExtent(candidate, colour) {
  if (candidate.type.class === 'circular') {
    // A ring at the actual detected radius/orientation - what makes a
    // circular candidate distinguishable from a face candidate at a glance,
    // and lets a reviewer sanity-check the fitted radius against the mesh.
    const ring = new Mesh(
      new TorusGeometry(candidate.type.size, candidate.type.size * 0.04, 8, 32),
      new MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.6, depthTest: false })
    );
    ring.position.set(...candidate.position);
    ring.quaternion.copy(orientationFromNormal(candidate.normal));
    return ring;
  }
  // A thin, near-transparent panel at the cluster's detected size/orientation.
  const { w, h } = candidate.type.size;
  const panel = new Mesh(
    new BoxGeometry(Math.max(w, 0.01), Math.max(h, 0.01), 0.01),
    new MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.25, depthTest: false })
  );
  panel.position.set(...candidate.position);
  panel.quaternion.copy(orientationFromNormal(candidate.normal));
  return panel;
}

/**
 * One candidate's 3D marker. What shows is decided by its review status:
 *   accepted  - bright outline, extent always shown
 *   selected  - white outline, larger dot, extent always shown
 *   rejected  - dimmed dot, no extent (only exists when "show rejected" is on)
 *   otherwise - dot always; extent only at/above EXTENT_ALWAYS_VISIBLE_CONFIDENCE
 *               or while hovered in the sidebar
 */
// Dots scale with the part, so a small part isn't swamped by them and a large
// one doesn't lose them; the slider adjusts on top of that. Confidence still
// nudges the size (low = a little smaller).
const DOT_FRACTION_OF_PART_RADIUS = 0.04;
let partRadius = 1.5;

function dotRadius(candidate) {
  return partRadius * DOT_FRACTION_OF_PART_RADIUS * (0.6 + 0.4 * candidate.confidence) * Number(dotScale.value);
}

function buildMarker(candidate, { status, selected }) {
  const group = new Group();
  const colour = candidateColour(candidate);
  const rejected = status === 'rejected';

  const dot = createSnapPointMarker({
    position: candidate.position,
    colour,
    radius: dotRadius(candidate) * (selected ? 1.6 : 1),
    opacity: rejected ? 0.25 : status === 'accepted' || selected ? 1 : 0.7,
  });
  group.add(dot);

  const extent = buildExtent(candidate, colour);
  group.add(extent);
  if (rejected) extent.material.opacity *= 0.5;

  const alwaysShowExtent =
    !rejected && (selected || status === 'accepted' || candidate.confidence >= EXTENT_ALWAYS_VISIBLE_CONFIDENCE);
  extent.visible = alwaysShowExtent;

  if (selected || status === 'accepted') {
    const outlineColour = selected ? SELECTED_OUTLINE_COLOUR : ACCEPTED_OUTLINE_COLOUR;
    group.add(buildOutline(candidate, outlineColour));
    // A ring around the dot itself, so the state reads even where the extent
    // is off-screen or tiny.
    group.add(thickLine(circleSegments(dot.geometry.parameters.radius * 1.9, 24), outlineColour, 2, candidate));
  }

  group.userData = { candidateId: candidate.id, extentMesh: extent, alwaysShowExtent };
  return group;
}

function disposeGroupContents(group) {
  group.traverse((object) => {
    object.geometry?.dispose();
    object.material?.dispose();
  });
  group.clear();
}

// ---------------------------------------------------------------------------
// Application state
// ---------------------------------------------------------------------------
//
// `session` is the currently open part: { candidates, state, part } where
// `state` is the review state and `part` is the library entry. `part` is null
// for anything that can't be saved (dropped files, the bundled sample), in
// which case review controls are disabled - selection still works.

let session = null;
let selectedId = null;
let autosave = null;
let libraryMode = false;      // true once /api/status says a library is configured
let libraryParts = [];        // from /api/parts
const partCache = new Map();  // part.id -> { candidates, decisions, progress }
let libraryRoles = new Set(); // roles used in every part's saved review file
const markersById = new Map();

const canReview = () => Boolean(session?.part);

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

function statusIcon(status) {
  return status === 'accepted' ? '✓' : status === 'rejected' ? '✕' : '○';
}

function currentFilters() {
  return {
    confidenceThreshold: Number(confidenceFilter.value),
    exposureThreshold: Number(exposureFilter.value),
  };
}

// Ids are "<Part>__<kind>_NNN"; the part prefix is the same on every row and
// only eats the width the distinguishing part needs.
function shortId(id) {
  const index = id.lastIndexOf('__');
  return index === -1 ? id : id.slice(index + 2);
}

function describeCandidate(candidate, { short = false } = {}) {
  if (short) {
    // The kind is implied by the id prefix for flats; circular ones say what they are.
    const kind = candidate.type.class === 'circular' ? (candidate.type.feature ?? 'circular') : 'face';
    return `${shortId(candidate.id)} · ${kind}`;
  }
  return `${candidate.id} · ${candidate.type.class}${candidate.type.feature ? ` · ${candidate.type.feature}` : ''}`;
}

function statusOf(id) {
  return session ? session.state.getStatus(id) : 'pending';
}

function buildRow(candidate, marker) {
  const status = statusOf(candidate.id);
  const role = session?.state.getRole(candidate.id);

  const item = document.createElement('li');
  item.className = `candidate-row ${status}${candidate.id === selectedId ? ' selected' : ''}`;
  item.dataset.candidateId = candidate.id;

  const left = document.createElement('span');
  left.className = 'left';

  const icon = document.createElement('span');
  icon.className = 'status-icon';
  icon.textContent = statusIcon(status);
  icon.title = status;

  const swatch = document.createElement('span');
  swatch.className = 'swatch';
  swatch.style.background = `#${candidateColour(candidate).getHexString()}`;

  const label = document.createElement('span');
  label.className = 'label';
  label.textContent = describeCandidate(candidate, { short: true });
  label.title = candidate.id;
  if (role) {
    const roleEl = document.createElement('span');
    roleEl.className = 'role';
    roleEl.textContent = role;
    label.appendChild(roleEl);
  }

  left.append(icon, swatch, label);

  const confidenceEl = document.createElement('span');
  confidenceEl.className = 'confidence';
  confidenceEl.title = 'confidence / exposure';
  confidenceEl.textContent = `${candidate.confidence.toFixed(2)} / ${candidate.exposure.toFixed(2)}`;

  item.append(left, confidenceEl);

  item.addEventListener('click', () => select(candidate.id));

  // Hovering a row reveals its extent regardless of confidence, restoring
  // whatever the status/confidence rules dictate on mouse-out - the main
  // answer to "everything overlaps": low-confidence candidates stay
  // individually inspectable without all being shown full-size at once.
  const { extentMesh, alwaysShowExtent } = marker.userData;
  item.addEventListener('mouseenter', () => { extentMesh.visible = true; });
  item.addEventListener('mouseleave', () => { extentMesh.visible = alwaysShowExtent; });
  return item;
}

function render() {
  disposeGroupContents(markerGroup);
  markersById.clear();
  candidateList.innerHTML = '';
  rejectedList.innerHTML = '';

  const candidates = session?.candidates ?? [];
  const filters = currentFilters();
  const order = buildListOrder(candidates, {
    statusOf,
    passes: (c) => passesFilter(c, filters),
    showRejected: showRejectedCheckbox.checked,
    selectedId,
  });
  currentOrder = order;

  const shown = order.navigation.length;
  filterCount.textContent = candidates.length > 0
    ? `Showing ${shown} of ${candidates.length} candidate(s)`
    : '';
  emptyState.style.display = candidates.length === 0 ? 'block' : 'none';

  const fill = (list, items) => {
    for (const candidate of items) {
      const marker = buildMarker(candidate, { status: statusOf(candidate.id), selected: candidate.id === selectedId });
      markerGroup.add(marker);
      markersById.set(candidate.id, marker);
      list.appendChild(buildRow(candidate, marker));
    }
  };
  fill(candidateList, order.main);
  fill(rejectedList, order.rejected);
  rejectedSection.style.display = order.rejected.length > 0 ? 'block' : 'none';

  renderOrphans();
  renderDetail();
  renderPicker();
}

let currentOrder = null;

function renderOrphans() {
  const orphans = session?.state.orphans() ?? [];
  orphansDetails.style.display = orphans.length > 0 ? 'block' : 'none';
  orphansSummary.textContent = `Orphaned decisions (${orphans.length}) — no longer match any candidate`;
  orphansList.innerHTML = '';
  orphans.forEach((decision, index) => {
    const li = document.createElement('li');
    const { class: cls, feature, position } = decision.signature;
    const text = document.createElement('span');
    text.textContent =
      `${cls}${feature ? ` · ${feature}` : ''} · ${decision.status}` +
      `${decision.role ? ` · ${decision.role}` : ''} · near ${position.map((v) => v.toFixed(2)).join(', ')}`;
    const discard = document.createElement('button');
    discard.type = 'button';
    discard.textContent = 'Discard';
    discard.addEventListener('click', () => {
      session.state.discardOrphan(index);
    });
    li.append(text, discard);
    orphansList.appendChild(li);
  });
}

function renderDetail() {
  const candidate = session?.byId.get(selectedId);
  detailEmpty.style.display = candidate ? 'none' : 'block';
  detailPanel.style.display = candidate ? 'block' : 'none';
  if (!candidate) return;

  detailTitle.textContent = describeCandidate(candidate);
  const size = candidate.type.class === 'circular'
    ? `r ${candidate.type.size.toFixed(3)}`
    : `${candidate.type.size.w.toFixed(2)} × ${candidate.type.size.h.toFixed(2)}`;
  detailMeta.textContent =
    `confidence ${candidate.confidence.toFixed(2)} · exposure ${candidate.exposure.toFixed(2)} · ${size}`;

  const status = statusOf(candidate.id);
  const editable = canReview();
  for (const button of statusButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.status === status));
    button.disabled = !editable;
  }

  roleInput.disabled = !editable;
  // Never overwrite what's being typed; only sync when the value differs and
  // the field isn't the one the user is editing.
  const role = session.state.getRole(candidate.id) ?? '';
  const editingThisOne = document.activeElement === roleInput && roleInput.dataset.candidateId === candidate.id;
  if (!editingThisOne) roleInput.value = role;
  roleInput.dataset.candidateId = candidate.id;

  detailHint.textContent = editable ? '' : 'Read-only: open this part from the library (configured folder) to review and save.';

  roleOptions.innerHTML = '';
  const roles = new Set([...libraryRoles, ...session.state.roles()]);
  for (const name of [...roles].sort((a, b) => a.localeCompare(b))) {
    const option = document.createElement('option');
    option.value = name;
    roleOptions.appendChild(option);
  }
}

// ---------------------------------------------------------------------------
// Part picker
// ---------------------------------------------------------------------------

function progressText(part) {
  const cached = partCache.get(part.id);
  if (!part.sidecarPath) return 'not detected';
  if (!cached) return '…';
  const live = session?.part?.id === part.id ? session.state.progress() : cached.progress;
  return `${live.decided}/${live.total}`;
}

function renderPicker() {
  partPicker.style.display = libraryMode ? 'block' : 'none';
  if (!libraryMode) return;

  const currentId = session?.part?.id ?? partSelect.value;
  partSelect.innerHTML = '';
  for (const part of libraryParts) {
    const option = document.createElement('option');
    option.value = part.id;
    option.disabled = !part.sidecarPath;
    option.textContent = part.sidecarPath
      ? `${part.id} — ${progressText(part)}`
      : `${part.id} — not detected (run snap-detect)`;
    partSelect.appendChild(option);
  }
  if (currentId) partSelect.value = currentId;
}

// ---------------------------------------------------------------------------
// Save indicator and autosave
// ---------------------------------------------------------------------------

let lastSaveError = null;

function showSaveStatus(status) {
  if (!canReview()) {
    saveIndicator.dataset.state = 'idle';
    saveText.textContent = 'read-only — nothing is saved';
    saveIndicator.title = '';
    return;
  }
  saveIndicator.dataset.state = status;
  saveText.textContent = {
    idle: 'no changes yet',
    dirty: 'saving…',
    saving: 'saving…',
    saved: 'saved',
    failed: 'save failed — will retry on your next change',
  }[status];
  saveIndicator.title = status === 'failed' && lastSaveError ? lastSaveError : '';
}

function createSessionAutosave(part, state) {
  return createAutosave({
    save: async () => {
      try {
        const doc = state.toDocument();
        await library.saveReview(part, doc);
        const cached = partCache.get(part.id);
        if (cached) {
          cached.decisions = doc.decisions;
          cached.progress = state.progress();
        }
        refreshLibraryRoles();
        lastSaveError = null;
      } catch (error) {
        lastSaveError = error.message;
        console.error('[viewer] save failed:', error);
        throw error;
      }
    },
    onStatus: (status) => showSaveStatus(status),
  });
}

function refreshLibraryRoles() {
  const roles = new Set();
  for (const [id, cached] of partCache) {
    if (session?.part?.id === id) continue; // the open part contributes live via its state
    for (const decision of cached.decisions) if (decision.role) roles.add(decision.role);
  }
  libraryRoles = roles;
}

// ---------------------------------------------------------------------------
// Selection and review actions
// ---------------------------------------------------------------------------

function select(id) {
  selectedId = id;
  render();
  const row = document.querySelector(`.candidate-row[data-candidate-id="${CSS.escape(id ?? '')}"]`);
  row?.scrollIntoView({ block: 'nearest' });
}

function deselect() {
  selectedId = null;
  render();
}

function setStatus(status) {
  if (!canReview() || selectedId === null) return;
  session.state.setStatus(selectedId, status);
}

roleInput.addEventListener('input', () => {
  if (!canReview() || selectedId === null) return;
  session.state.setRole(selectedId, roleInput.value);
});

for (const button of statusButtons) {
  button.addEventListener('click', () => {
    setStatus(button.dataset.status);
    button.blur(); // keep keyboard shortcuts live after a mouse click
  });
}

showRejectedCheckbox.addEventListener('change', () => {
  showRejectedCheckbox.blur();
  render();
});

// ---------------------------------------------------------------------------
// Keyboard
// ---------------------------------------------------------------------------
//
// Shortcuts are suspended while typing in the role field or using the part
// picker. Enter/Esc leave the role field and hand the keyboard back; Esc
// again (now outside the field) deselects.

function isTypingTarget(target) {
  if (!(target instanceof HTMLElement)) return false;
  return target.tagName === 'SELECT' || target.tagName === 'TEXTAREA' ||
    (target.tagName === 'INPUT' && !['checkbox', 'range', 'button'].includes(target.type));
}

window.addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;

  if (isTypingTarget(event.target)) {
    if ((event.key === 'Enter' || event.key === 'Escape') && event.target === roleInput) {
      event.preventDefault();
      roleInput.blur();
    }
    return;
  }

  if (!currentOrder) return; // nothing loaded yet

  switch (event.key.toLowerCase()) {
    case 'a': setStatus('accepted'); break;
    case 'r': setStatus('rejected'); break;
    case 'p': setStatus('pending'); break;
    case 'j': { const id = step(currentOrder, selectedId, 1); if (id) select(id); break; }
    case 'k': { const id = step(currentOrder, selectedId, -1); if (id) select(id); break; }
    case 'escape': if (selectedId !== null) deselect(); break;
    default: return;
  }
  event.preventDefault();
});

// ---------------------------------------------------------------------------
// Click-to-select in 3D
// ---------------------------------------------------------------------------

const PICK_RADIUS_PX = 14;
const CLICK_MOVE_TOLERANCE_PX = 4; // more than this between down and up is an orbit drag, not a click

function screenPositionsOfVisibleDots() {
  const rect = renderer.domElement.getBoundingClientRect();
  const items = [];
  const world = new Vector3();
  for (const [id, marker] of markersById) {
    const candidate = session.byId.get(id);
    world.set(...candidate.position);
    const depth = camera.position.distanceTo(world);
    const ndc = world.clone().project(camera);
    if (ndc.z < -1 || ndc.z > 1) continue; // behind the camera / outside the depth range
    items.push({ id, x: (ndc.x + 1) / 2 * rect.width, y: (1 - ndc.y) / 2 * rect.height, depth });
  }
  return items;
}

let pointerDown = null;
renderer.domElement.addEventListener('pointerdown', (event) => {
  pointerDown = { x: event.clientX, y: event.clientY };
});
renderer.domElement.addEventListener('pointerup', (event) => {
  if (!pointerDown || !session) return;
  const moved = Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y);
  pointerDown = null;
  if (moved > CLICK_MOVE_TOLERANCE_PX) return;

  const rect = renderer.domElement.getBoundingClientRect();
  const id = pickNearest(
    screenPositionsOfVisibleDots(),
    { x: event.clientX - rect.left, y: event.clientY - rect.top },
    PICK_RADIUS_PX
  );
  if (id !== null) select(id); // a click on empty space leaves the selection alone
});

confidenceFilter.addEventListener('input', () => {
  confidenceValueLabel.textContent = Number(confidenceFilter.value).toFixed(2);
  render();
});

dotScale.addEventListener('input', () => {
  dotScaleValue.textContent = `${Number(dotScale.value).toFixed(2)}×`;
  render();
});

exposureFilter.addEventListener('input', () => {
  exposureValueLabel.textContent = Number(exposureFilter.value).toFixed(2);
  render();
});

// ---------------------------------------------------------------------------
// Opening a part (shared by the library picker, query params and drag-drop)
// ---------------------------------------------------------------------------

/**
 * Point the camera at the model and back off far enough to see all of it,
 * keeping the current viewing direction. Parts differ a lot in size, so
 * without this a small part opens as a speck (or a large one fills the view).
 */
function frameModel(model) {
  const box = new Box3().setFromObject(model);
  if (box.isEmpty()) return;
  const centre = box.getCenter(new Vector3());
  const radius = box.getSize(new Vector3()).length() / 2;
  partRadius = radius;
  const direction = camera.position.clone().sub(controls.target);
  if (direction.lengthSq() === 0) direction.set(1, 1, 1);
  direction.normalize();
  const fitDistance = radius / Math.sin((camera.fov * Math.PI) / 360);
  controls.target.copy(centre);
  camera.position.copy(centre).addScaledVector(direction, fitDistance * 1.15);
  camera.near = Math.max(fitDistance / 1000, 0.001);
  camera.far = fitDistance * 100;
  camera.updateProjectionMatrix();
  controls.update();
}

/**
 * Swap in a model + candidates, replacing whatever was open.
 * @param {object|null} part - library entry when this part can be saved, else null (read-only)
 * @param {object[]} decisions - saved decisions to apply (library parts only)
 */
function openPart({ model, candidates, label, part = null, decisions = [] }) {
  if (currentModel) scene.remove(currentModel);
  currentModel = model;
  scene.add(currentModel);
  frameModel(model);

  selectedId = null;
  sourceLabel.textContent = label;

  const state = createReviewState({
    source: part?.name ?? label,
    candidates,
    decisions,
    onChange: () => {
      autosave?.changed();
      render();
    },
  });
  session = { candidates, byId: new Map(candidates.map((c) => [c.id, c])), state, part };
  autosave = part ? createSessionAutosave(part, state) : null;
  showSaveStatus('idle');
  refreshLibraryRoles();
  render();
}

// ---------------------------------------------------------------------------
// Library (configured folder)
// ---------------------------------------------------------------------------

async function parseModelFile({ data, isBinary, fileName }) {
  if (!isBinary) assertSelfContainedGltfJson(data, fileName);
  return parseModel(data, fileName);
}

async function loadLibraryPartData(part) {
  const data = await library.loadPartData(part);
  partCache.set(part.id, {
    candidates: data.candidates,
    decisions: data.decisions,
    progress: summariseProgress(data.candidates, data.decisions),
  });
  return data;
}

async function openLibraryPart(part) {
  if (autosave && !(await autosave.flush())) {
    sourceLabel.textContent = 'The last change could not be saved, so the part has not been switched - see the save indicator.';
    renderPicker(); // put the selector back on the part that is still open
    return false;
  }
  try {
    sourceLabel.textContent = `${part.id} (loading…)`;
    const [model, data] = await Promise.all([
      library.fetchModel(part).then(parseModelFile),
      loadLibraryPartData(part),
    ]);
    openPart({ model, candidates: data.candidates, decisions: data.decisions, label: part.id, part });
    return true;
  } catch (error) {
    console.error(`[viewer] Failed to open ${part.id}:`, error);
    sourceLabel.textContent = `${part.id} (failed to load: ${error.message})`;
    return false;
  }
}

partSelect.addEventListener('change', async () => {
  const part = libraryParts.find((p) => p.id === partSelect.value);
  partSelect.blur(); // hand the keyboard back to the review shortcuts
  if (part) await openLibraryPart(part);
});

async function startLibraryMode() {
  libraryMode = true;
  libraryParts = await library.listParts();

  // Everything the picker needs (progress, roles for autocomplete) comes from
  // the files themselves, so load them all up front. Fine for a kit of dozens
  // of parts; see the README's note on large libraries.
  await Promise.all(libraryParts.filter((p) => p.sidecarPath).map((p) =>
    loadLibraryPartData(p).catch((error) => console.warn(`[viewer] could not read ${p.id}:`, error))
  ));
  refreshLibraryRoles();
  renderPicker();

  const wanted = params.get('part');
  const first = libraryParts.find((p) => p.id === wanted && p.sidecarPath) ?? libraryParts.find((p) => p.sidecarPath);
  if (first) {
    await openLibraryPart(first);
  } else {
    sourceLabel.textContent = libraryParts.length === 0
      ? 'The library folder has no .glb/.gltf models.'
      : 'No part in the library has detections yet - run "pnpm detect" on it.';
  }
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
    openPart({ model, candidates, label: modelUrl });
  } catch (error) {
    console.error(`[viewer] Failed to load ${modelUrl} / ${candidatesUrl}:`, error);
    sourceLabel.textContent = `${modelUrl} (failed to load - see console)`;
  }
}

// ---------------------------------------------------------------------------
// Loading from dropped files (quick look: read-only, never saved)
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
  openPart({ model, candidates, label: `${stem} (dropped, read-only)` });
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

  // Replacing the open part: make sure its review is on disk first.
  if (autosave && !(await autosave.flush())) {
    sourceLabel.textContent = 'The last change could not be saved, so the dropped part was not opened - see the save indicator.';
    return;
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

// Closing the tab can't wait for a network write, so if anything is unsaved
// the browser's own "leave site?" prompt is the safety net.
window.addEventListener('beforeunload', (event) => {
  if (autosave?.hasUnsavedChanges) {
    event.preventDefault();
    event.returnValue = '';
  }
});

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

async function start() {
  const status = await library.getStatus();
  if (status?.configured && !params.has('model')) {
    try {
      await startLibraryMode();
      return;
    } catch (error) {
      console.error('[viewer] Library mode failed, falling back to the bundled sample:', error);
    }
  }
  await loadInitialFromQueryParams();
}

start();

// Test hook (dev server only): lets browser tests aim at a dot without
// reverse-engineering the projection.
if (import.meta.env?.DEV) {
  window.__snapViewer = {
    screenPositionOf(id) {
      const item = screenPositionsOfVisibleDots().find((i) => i.id === id);
      if (!item) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      return { x: rect.left + item.x, y: rect.top + item.y };
    },
    get selectedId() { return selectedId; },
    get candidates() { return session?.candidates ?? []; },
    get status() { return session ? Object.fromEntries(session.candidates.map((c) => [c.id, session.state.getStatus(c.id)])) : {}; },
  };
}
