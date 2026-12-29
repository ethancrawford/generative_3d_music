import {
  Group,
  Box3,
  Raycaster,
  Vector2,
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
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';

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
import { buildListOrder, step, pendingShown } from './listOrder.js';
import { visibleParts, stepPart, nextUndecided } from './partNavigation.js';
import { frameQuaternion, geometryFromTransform, placementFromHit, defaultManualSize } from './markerFrame.js';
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
const addButton = document.getElementById('add-button');
const undoButton = document.getElementById('undo-button');
const redoButton = document.getElementById('redo-button');
const editButtons = [...document.querySelectorAll('#edit-row button')];
const manualRow = document.getElementById('manual-row');
const classButtons = [...document.querySelectorAll('#manual-row [data-class]')];
const deleteManualButton = document.getElementById('delete-manual');
const resetRow = document.getElementById('reset-row');
const resetOverrideButton = document.getElementById('reset-override');
const modeBanner = document.getElementById('mode-banner');
const refreshButton = document.getElementById('refresh-parts');
const hideCompletedCheckbox = document.getElementById('hide-completed');
const nextUndecidedButton = document.getElementById('next-undecided');
const bulkAcceptButton = document.getElementById('bulk-accept');
const bulkRejectButton = document.getElementById('bulk-reject');
const bulkConfirm = document.getElementById('bulk-confirm');
const bulkConfirmText = document.getElementById('bulk-confirm-text');
const bulkConfirmYes = document.getElementById('bulk-confirm-yes');
const bulkConfirmNo = document.getElementById('bulk-confirm-no');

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

// Transform gizmo for editing the selected candidate. Hidden until an edit
// mode is chosen; orbiting is switched off while a handle is being dragged.
const transform = new TransformControls(camera, renderer.domElement);
scene.add(transform.getHelper());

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

function thickLine(segments, colour, widthPx) {
  const geometry = new LineSegmentsGeometry();
  geometry.setPositions(segments);
  const material = new LineMaterial({ color: colour, linewidth: widthPx, depthTest: false });
  material.resolution.set(viewport.clientWidth, viewport.clientHeight);
  return new LineSegments2(geometry, material);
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
  return thickLine(segments, colour, 3);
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
    return ring;
  }
  // A thin, near-transparent panel at the cluster's detected size/orientation.
  const { w, h } = candidate.type.size;
  const panel = new Mesh(
    new BoxGeometry(Math.max(w, 0.01), Math.max(h, 0.01), 0.01),
    new MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.25, depthTest: false })
  );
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
  // The group sits at the candidate and is rotated into its frame (+Z =
  // normal, X/Y = the face basis), so everything inside is drawn in local
  // coordinates and a transform gizmo can drive the group directly.
  const group = new Group();
  group.position.set(...candidate.position);
  group.quaternion.copy(frameQuaternion(candidate.normal));
  const colour = candidateColour(candidate);
  const rejected = status === 'rejected';

  const dot = createSnapPointMarker({
    position: [0, 0, 0],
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
    group.add(thickLine(circleSegments(dot.geometry.parameters.radius * 1.9, 24), outlineColour, 2));
  }

  group.userData = { candidateId: candidate.id, extentMesh: extent, alwaysShowExtent };
  return group;
}

function disposeModel(model) {
  model.traverse((object) => {
    object.geometry?.dispose();
    const materials = Array.isArray(object.material) ? object.material : object.material ? [object.material] : [];
    for (const material of materials) {
      for (const value of Object.values(material)) if (value?.isTexture) value.dispose();
      material.dispose();
    }
  });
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
// `session` is the currently open part: { state, part } where
// `state` is the review state and `part` is the library entry. `part` is null
// for anything that can't be saved (dropped files, the bundled sample), in
// which case review controls are disabled - selection still works.

let session = null;
let selectedId = null;
let editMode = null;          // null | 'translate' | 'rotate' | 'scale' - which gizmo is on the selection
let addMode = false;          // next click on the model places a new candidate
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
    return `${shortId(candidate.id)} · ${kind}${candidate.edited ? ' ✎' : ''}`;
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
  transform.detach(); // before the marker it's attached to is disposed
  disposeGroupContents(markerGroup);
  markersById.clear();
  candidateList.innerHTML = '';
  rejectedList.innerHTML = '';

  // An undo (or delete) can remove what was selected.
  if (selectedId !== null && !session?.state.getCandidate(selectedId)) selectedId = null;

  const candidates = session?.state.candidates() ?? [];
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
  renderEditing();
  renderBulk();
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
      `${decision.role ? ` · ${decision.role}` : ''}${decision.override ? ' · edited' : ''} · near ${position.map((v) => v.toFixed(2)).join(', ')}`;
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
  const candidate = session?.state.getCandidate(selectedId);
  detailEmpty.style.display = candidate ? 'none' : 'block';
  detailPanel.style.display = candidate ? 'block' : 'none';
  if (!candidate) return;

  detailTitle.textContent = describeCandidate(candidate);
  const size = candidate.type.class === 'circular'
    ? `r ${candidate.type.size.toFixed(3)}`
    : `${candidate.type.size.w.toFixed(2)} × ${candidate.type.size.h.toFixed(2)}`;
  detailMeta.textContent = candidate.manual
    ? `added by hand · ${size}`
    : `confidence ${candidate.confidence.toFixed(2)} · exposure ${candidate.exposure.toFixed(2)} · ${size}${candidate.edited ? ' · edited' : ''}`;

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

  const manual = session.state.isManual(candidate.id);
  manualRow.style.display = manual ? 'flex' : 'none';
  for (const button of classButtons) {
    button.setAttribute('aria-pressed', String(candidate.type.class === button.dataset.class));
    button.disabled = !editable;
  }
  deleteManualButton.disabled = !editable;
  resetRow.style.display = session.state.isEdited(candidate.id) ? 'flex' : 'none';
  resetOverrideButton.disabled = !editable;
  for (const button of editButtons) {
    button.setAttribute('aria-pressed', String(editMode === button.dataset.edit));
    button.disabled = !editable;
  }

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

/** decided/total for any part: live for the open one, last read from disk for the rest. */
function progressOf(id) {
  if (session?.part?.id === id) return session.state.progress();
  return partCache.get(id)?.progress ?? null;
}

/** The parts the picker lists, in path order ("hide completed" applied). */
function listedParts() {
  return visibleParts(libraryParts, {
    hideCompleted: hideCompletedCheckbox.checked,
    progressOf,
    openId: session?.part?.id ?? null,
  });
}

function renderPicker() {
  partPicker.style.display = libraryMode ? 'block' : 'none';
  if (!libraryMode) return;

  const currentId = session?.part?.id ?? partSelect.value;
  partSelect.innerHTML = '';
  for (const part of listedParts()) {
    const option = document.createElement('option');
    option.value = part.id;
    option.disabled = !part.sidecarPath;
    option.textContent = part.sidecarPath
      ? `${part.id} — ${progressText(part)}`
      : `${part.id} — not detected (run snap-detect)`;
    partSelect.appendChild(option);
  }
  if (currentId) partSelect.value = currentId;
  nextUndecidedButton.disabled = nextUndecided(libraryParts, { progressOf, currentId: session?.part?.id ?? null }) === null;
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
          cached.manual = doc.manual;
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
    for (const entry of cached.manual ?? []) if (entry.role) roles.add(entry.role);
  }
  libraryRoles = roles;
}

// ---------------------------------------------------------------------------
// Selection and review actions
// ---------------------------------------------------------------------------

function select(id, { mode = null } = {}) {
  if (id !== selectedId) editMode = null; // moving to another candidate ends editing
  if (mode) editMode = mode;
  selectedId = id;
  render();
  const row = document.querySelector(`.candidate-row[data-candidate-id="${CSS.escape(id ?? '')}"]`);
  row?.scrollIntoView({ block: 'nearest' });
}

function deselect() {
  selectedId = null;
  editMode = null;
  render();
}

function setStatus(status) {
  if (!canReview() || selectedId === null) return;
  session.state.setStatus(selectedId, status);
}

roleInput.addEventListener('blur', () => session?.state.endGroup());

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
// Editing: gizmo, adding candidates, undo
// ---------------------------------------------------------------------------

const FINE_DRAG_FACTOR = 0.1; // Shift while moving: a tenth of the pointer movement
let dragStart = null;         // { id, candidate, position } while a gizmo handle is held
let dragJustEnded = false;
let shiftHeld = false;
const raycaster = new Raycaster();

function setEditMode(mode) {
  if (!canReview() || selectedId === null) return;
  editMode = editMode === mode ? null : mode; // pressing the same mode again turns the gizmo off
  render();
}

function setAddMode(on) {
  addMode = on && canReview();
  if (addMode) editMode = null;
  render();
}

function renderEditing() {
  const editable = canReview();
  viewport.classList.toggle('adding', addMode);
  addButton.disabled = !editable;
  addButton.setAttribute('aria-pressed', String(addMode));
  modeBanner.style.display = addMode ? 'block' : 'none';
  undoButton.disabled = !editable || !session.state.canUndo();
  redoButton.disabled = !editable || !session.state.canRedo();

  const marker = selectedId !== null ? markersById.get(selectedId) : null;
  const candidate = marker ? session.state.getCandidate(selectedId) : null;
  if (!(editable && marker && candidate && editMode && !addMode)) return;

  transform.setMode(editMode);
  // Moving reads best along the world axes; turning and sizing along the candidate's own.
  transform.setSpace(editMode === 'translate' ? 'world' : 'local');
  transform.showX = true;
  transform.showY = true;
  // Twisting about the normal isn't stored, and a face has no thickness to size.
  transform.showZ = !(editMode === 'rotate' || (editMode === 'scale' && candidate.type.class === 'face'));
  transform.attach(marker);
}

/** Read the marker's transform back into candidate geometry and record it as one edit. */
function commitDrag(finished) {
  if (!finished || !session) return;
  const marker = markersById.get(finished.id);
  if (!marker) return;
  const changed = session.state.setGeometry(finished.id, geometryFromTransform(finished.candidate, marker));
  if (!changed) render(); // snap the marker back (e.g. a twist about the normal, which isn't stored)
}

transform.addEventListener('dragging-changed', (event) => {
  controls.enabled = !event.value;
  if (event.value) {
    dragStart = {
      id: selectedId,
      candidate: session.state.getCandidate(selectedId),
      position: transform.object.position.clone(),
    };
    return;
  }
  const finished = dragStart;
  dragStart = null;
  dragJustEnded = true;
  // After the gizmo has finished handling its own pointerup.
  setTimeout(() => { dragJustEnded = false; commitDrag(finished); }, 0);
});

transform.addEventListener('objectChange', () => {
  if (dragStart && shiftHeld && editMode === 'translate') {
    // The gizmo positions from the pointer's distance since the drag began, so
    // scaling that distance down each event gives steady fine movement.
    transform.object.position.copy(dragStart.position).lerp(transform.object.position, FINE_DRAG_FACTOR);
  }
});

function placeCandidateAt(clientX, clientY) {
  const rect = renderer.domElement.getBoundingClientRect();
  raycaster.setFromCamera(
    new Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1),
    camera
  );
  const hit = currentModel ? raycaster.intersectObject(currentModel, true).find((h) => h.face) : null;
  if (!hit) return false; // missed the model: stay in add mode so the user can try again

  const normalWorld = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
  const { position, normal } = placementFromHit(hit.point, normalWorld, raycaster.ray.direction);
  addMode = false;
  const id = session.state.addManual({ class: 'face', position, normal, size: defaultManualSize(partRadius, 'face') });
  select(id, { mode: 'translate' }); // ready to nudge into place
  return true;
}

const undo = () => { if (canReview()) session.state.undo(); };
const redo = () => { if (canReview()) session.state.redo(); };

addButton.addEventListener('click', () => { setAddMode(!addMode); addButton.blur(); });
undoButton.addEventListener('click', () => { undo(); undoButton.blur(); });
redoButton.addEventListener('click', () => { redo(); redoButton.blur(); });

for (const button of editButtons) {
  button.addEventListener('click', () => { setEditMode(button.dataset.edit); button.blur(); });
}
for (const button of classButtons) {
  button.addEventListener('click', () => {
    if (canReview() && selectedId !== null) session.state.setManualClass(selectedId, button.dataset.class);
    button.blur();
  });
}
deleteManualButton.addEventListener('click', () => {
  if (canReview() && selectedId !== null) session.state.deleteManual(selectedId);
  deleteManualButton.blur();
});
resetOverrideButton.addEventListener('click', () => {
  if (canReview() && selectedId !== null) session.state.resetOverride(selectedId);
  resetOverrideButton.blur();
});

// ---------------------------------------------------------------------------
// Bulk accept / reject of what the filters currently show
// ---------------------------------------------------------------------------

let bulkPending = null; // { status, ids } while the confirmation is showing

function shownPendingIds() {
  if (!session) return [];
  const filters = currentFilters();
  return pendingShown(session.state.candidates(), { statusOf, passes: (c) => passesFilter(c, filters) });
}

function cancelBulk() {
  bulkPending = null;
  bulkConfirm.style.display = 'none';
}

function renderBulk() {
  const count = shownPendingIds().length;
  const editable = canReview();
  bulkAcceptButton.textContent = `Accept ${count} shown`;
  bulkRejectButton.textContent = `Reject ${count} shown`;
  bulkAcceptButton.disabled = !editable || count === 0;
  bulkRejectButton.disabled = !editable || count === 0;
}

function askBulk(status) {
  const ids = shownPendingIds();
  if (!canReview() || ids.length === 0) return;
  bulkPending = { status, ids };
  bulkConfirmText.textContent = `${status === 'accepted' ? 'Accept' : 'Reject'} ${ids.length} pending candidate${ids.length === 1 ? '' : 's'}?`;
  bulkConfirm.style.display = 'flex';
}

bulkAcceptButton.addEventListener('click', () => { askBulk('accepted'); bulkAcceptButton.blur(); });
bulkRejectButton.addEventListener('click', () => { askBulk('rejected'); bulkRejectButton.blur(); });
bulkConfirmNo.addEventListener('click', () => { cancelBulk(); bulkConfirmNo.blur(); });
bulkConfirmYes.addEventListener('click', () => {
  if (bulkPending && canReview()) session.state.setStatusMany(bulkPending.ids, bulkPending.status);
  cancelBulk();
  bulkConfirmYes.blur();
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
  if (event.key === 'Shift') shiftHeld = true;

  // Undo / redo (left to the browser while typing in a field, which has its own).
  if ((event.ctrlKey || event.metaKey) && !event.altKey && !isTypingTarget(event.target)) {
    const key = event.key.toLowerCase();
    if (key === 'z' || key === 'y') {
      event.preventDefault();
      if (key === 'y' || event.shiftKey) redo(); else undo();
    }
    return;
  }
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
    case 'm': setEditMode('translate'); break;
    case 't': setEditMode('rotate'); break;
    case 's': setEditMode('scale'); break;
    case 'n': setAddMode(!addMode); break;
    case ']': stepToPart(1); break;
    case '[': stepToPart(-1); break;
    case 'escape':
      if (addMode) setAddMode(false);
      else if (selectedId !== null) deselect();
      break;
    default: return;
  }
  event.preventDefault();
});

// ---------------------------------------------------------------------------
window.addEventListener('keyup', (event) => { if (event.key === 'Shift') shiftHeld = false; });
window.addEventListener('blur', () => { shiftHeld = false; });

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
    const candidate = session.state.getCandidate(id);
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
  // transform.axis is set while the cursor is over a gizmo handle: that press is a drag of the handle, not a click on the scene.
  pointerDown = { x: event.clientX, y: event.clientY, onGizmo: transform.axis !== null };
});
renderer.domElement.addEventListener('pointerup', (event) => {
  if (!pointerDown || !session) return;
  const moved = Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y);
  const { onGizmo } = pointerDown;
  pointerDown = null;
  if (onGizmo || dragJustEnded || transform.dragging) return;
  if (moved > CLICK_MOVE_TOLERANCE_PX) return;
  if (addMode) {
    placeCandidateAt(event.clientX, event.clientY);
    return;
  }

  const rect = renderer.domElement.getBoundingClientRect();
  const id = pickNearest(
    screenPositionsOfVisibleDots(),
    { x: event.clientX - rect.left, y: event.clientY - rect.top },
    PICK_RADIUS_PX
  );
  if (id !== null) select(id); // a click on empty space leaves the selection alone
});

confidenceFilter.addEventListener('input', () => {
  cancelBulk();
  confidenceValueLabel.textContent = Number(confidenceFilter.value).toFixed(2);
  render();
});

dotScale.addEventListener('input', () => {
  dotScaleValue.textContent = `${Number(dotScale.value).toFixed(2)}×`;
  render();
});

exposureFilter.addEventListener('input', () => {
  cancelBulk();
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
function openPart({ model, candidates, label, part = null, decisions = [], manual = [] }) {
  if (currentModel) {
    scene.remove(currentModel);
    disposeModel(currentModel); // otherwise every part visited stays in memory
  }
  cancelBulk();
  currentModel = model;
  scene.add(currentModel);
  frameModel(model);

  selectedId = null;
  editMode = null;
  addMode = false;
  sourceLabel.textContent = label;

  const state = createReviewState({
    source: part?.name ?? label,
    candidates,
    decisions,
    manual,
    onChange: () => {
      autosave?.changed();
      render();
    },
  });
  session = { state, part };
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

/** Changes whenever the part's sidecar or review file does, so a re-scan can tell what to reload. */
const stampOf = (part) => `${part.sidecarModified}|${part.reviewModified}`;

async function loadLibraryPartData(part) {
  const data = await library.loadPartData(part);
  partCache.set(part.id, {
    stamp: stampOf(part),
    candidates: data.candidates,
    decisions: data.decisions,
    manual: data.manual,
    progress: summariseProgress(data.candidates, data.decisions, data.manual),
  });
  return data;
}

let opening = false; // a part is being opened; further requests wait their turn (key repeat, double clicks)

async function openLibraryPart(part) {
  if (opening || part.id === session?.part?.id) return false;
  opening = true;
  try {
    if (autosave && !(await autosave.flush())) {
      sourceLabel.textContent = 'The last change could not be saved, so the part has not been switched - see the save indicator.';
      renderPicker(); // put the selector back on the part that is still open
      return false;
    }
    sourceLabel.textContent = `${part.id} (loading…)`;
    const loadFresh = () => library.fetchModel(part).then(parseModelFile);
    const preloaded = takePreload(part.id);
    const [model, data] = await Promise.all([
      preloaded ? preloaded.catch(loadFresh) : loadFresh(),
      loadLibraryPartData(part),
    ]);
    openPart({ model, candidates: data.candidates, decisions: data.decisions, manual: data.manual, label: part.id, part });
    setTimeout(schedulePreload, 200);
    return true;
  } catch (error) {
    console.error(`[viewer] Failed to open ${part.id}:`, error);
    sourceLabel.textContent = `${part.id} (failed to load: ${error.message})`;
    renderPicker();
    return false;
  } finally {
    opening = false;
  }
}

const openLibraryPartById = (id) => {
  const part = libraryParts.find((p) => p.id === id);
  return part ? openLibraryPart(part) : Promise.resolve(false);
};

/** Next ([) or previous (]) detected part in the list as the picker shows it. */
async function stepToPart(direction) {
  if (!libraryMode) return;
  const id = stepPart(listedParts(), session?.part?.id ?? null, direction);
  if (id) await openLibraryPartById(id);
}

// While you work on one part, the next one's model is fetched and parsed in
// the background so moving on is instant. Only one is kept.
let preload = null; // { id, promise }

function schedulePreload() {
  if (!libraryMode) return;
  const nextId = stepPart(listedParts(), session?.part?.id ?? null, 1);
  if (!nextId || preload?.id === nextId) return;
  const part = libraryParts.find((p) => p.id === nextId);
  if (!part) return;
  const entry = { id: nextId, promise: library.fetchModel(part).then(parseModelFile) };
  preload = entry;
  entry.promise.catch(() => { if (preload === entry) preload = null; }); // a failed preload just means a normal load later
}

function takePreload(id) {
  if (preload?.id !== id) return null;
  const { promise } = preload;
  preload = null;
  return promise;
}

// Re-scan the library folder: pick up files added, removed or changed outside
// the viewer. Only parts whose files changed are re-read, and the open part
// (and any unsaved change in it) is never touched; it stays listed even if its
// model has gone from the disk.
let refreshing = false;
let lastRefreshAt = 0;

async function refreshLibrary() {
  if (!libraryMode || refreshing) return;
  refreshing = true;
  refreshButton.disabled = true;
  try {
    const parts = await library.listParts();
    const open = session?.part ?? null;
    if (open && !parts.some((p) => p.id === open.id)) {
      parts.push(open);
      parts.sort((a, b) => a.modelPath.localeCompare(b.modelPath));
    }
    libraryParts = parts;

    const present = new Set(parts.map((p) => p.id));
    for (const part of parts) if (!part.sidecarPath) partCache.delete(part.id);
    for (const id of [...partCache.keys()]) if (!present.has(id)) partCache.delete(id);

    await Promise.all(
      parts
        .filter((p) => p.sidecarPath && p.id !== open?.id && partCache.get(p.id)?.stamp !== stampOf(p))
        .map((p) => loadLibraryPartData(p).catch((error) => console.warn(`[viewer] could not read ${p.id}:`, error)))
    );
    refreshLibraryRoles();
    renderPicker();
  } catch (error) {
    console.warn('[viewer] library refresh failed:', error);
  } finally {
    refreshing = false;
    refreshButton.disabled = false;
    lastRefreshAt = Date.now();
  }
}

refreshButton.addEventListener('click', () => { refreshLibrary(); refreshButton.blur(); });
hideCompletedCheckbox.addEventListener('change', () => { hideCompletedCheckbox.blur(); renderPicker(); });
nextUndecidedButton.addEventListener('click', async () => {
  const id = nextUndecided(libraryParts, { progressOf, currentId: session?.part?.id ?? null });
  nextUndecidedButton.blur();
  if (id) await openLibraryPartById(id);
});

// Coming back to the tab (after copying files in, say) picks up changes without a click.
window.addEventListener('focus', () => {
  if (libraryMode && Date.now() - lastRefreshAt > 2000) refreshLibrary();
});

partSelect.addEventListener('change', async () => {
  const part = libraryParts.find((p) => p.id === partSelect.value);
  partSelect.blur(); // hand the keyboard back to the review shortcuts
  if (part) await openLibraryPart(part);
  renderPicker(); // after a refused switch, put the selector back on the open part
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
  lastRefreshAt = Date.now();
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
    get editMode() { return editMode; },
    get addMode() { return addMode; },
    get partRadius() { return partRadius; },
    get state() { return session?.state ?? null; },
    /** Stand-in for dragging a gizmo handle: transform the marker, then commit as the gizmo would. */
    applyTransform(id, { position, scale, rotateX }) {
      const marker = markersById.get(id);
      const candidate = session.state.getCandidate(id);
      if (position) marker.position.set(...position);
      if (scale) marker.scale.set(...scale);
      if (rotateX) marker.rotateX(rotateX);
      commitDrag({ id, candidate });
    },
    get candidates() { return session?.state.candidates() ?? []; },
    get status() { return session ? Object.fromEntries(session.state.candidates().map((c) => [c.id, session.state.getStatus(c.id)])) : {}; },
  };
}
