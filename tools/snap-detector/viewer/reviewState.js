// In-memory review state for one part: each candidate's status, role and any
// hand edit; candidates added by hand; decisions that no longer match anything
// (orphans); and an undo/redo history. Pure - no DOM, no fetch - so it can be
// unit-tested.
//
// Two lists of candidates exist here:
//   detected - from the .detected.json; never modified, signatures are made
//              from these so decisions keep re-matching
//   effective - what the viewer shows: detected ones with any hand edit
//              applied, followed by the manual ones

import {
  matchDecisions,
  decisionFor,
  serializeReview,
  isMeaningful,
  geometryOf,
  sameGeometry,
  applyOverride,
  manualToCandidate,
} from '../src/review.js';

const HISTORY_LIMIT = 200;

const clone = (value) => (value === null || value === undefined ? value : structuredClone(value));

function normalised(vector) {
  const length = Math.hypot(...vector);
  if (!(length > 1e-9)) throw new Error('normal must not be zero');
  return vector.map((x) => x / length);
}

/**
 * @param {object} args
 * @param {string} args.source - model file name recorded in the review file
 * @param {object[]} args.candidates - detected, from the .detected.json
 * @param {object[]} [args.decisions] - from an existing .review.json
 * @param {object[]} [args.manual] - hand-added entries from the same file
 * @param {() => void} [args.onChange] - called after every mutation, undo and redo
 */
function createReviewState({ source, candidates: detected, decisions = [], manual: savedManual = [], onChange = () => {} }) {
  const { byCandidateId, orphaned } = matchDecisions(detected, decisions);
  const detectedById = new Map(detected.map((c) => [c.id, c]));

  // Mutable document state. Everything below is replaced (never edited in
  // place) except through `commit`, which snapshots first.
  let entries = new Map(); // detected id -> { status, role, override|null }
  for (const [id, decision] of byCandidateId) {
    entries.set(id, { status: decision.status, role: decision.role ?? null, override: clone(decision.override) ?? null });
  }
  let orphans = [...orphaned];
  let manual = savedManual.map((entry) => clone(entry)); // [{ id, class, feature?, position, normal, size, status, role }]
  let nextManualNumber = manual.reduce((max, m) => Math.max(max, Number(m.id.slice(7))), 0) + 1;

  let cache = null; // effective candidates; rebuilt after any change
  const undoStack = [];
  const redoStack = [];
  let lastCoalesceKey = null;

  const entryFor = (id) => entries.get(id) ?? { status: 'pending', role: null, override: null };
  const manualIndex = (id) => manual.findIndex((m) => m.id === id);
  const isManual = (id) => manualIndex(id) !== -1;

  function snapshot() {
    return { entries: clone(entries), orphans: clone(orphans), manual: clone(manual) };
  }

  function restore(saved) {
    entries = clone(saved.entries);
    orphans = clone(saved.orphans);
    manual = clone(saved.manual);
    cache = null;
  }

  /**
   * Run `mutator` as one undoable step. Consecutive steps with the same
   * `coalesceKey` (typing a role) are one step. Returns whether anything changed.
   */
  function commit(mutator, { coalesceKey = null } = {}) {
    const before = snapshot();
    const changed = mutator();
    if (!changed) return false;
    cache = null;
    if (!(coalesceKey !== null && coalesceKey === lastCoalesceKey)) {
      undoStack.push(before);
      if (undoStack.length > HISTORY_LIMIT) undoStack.shift();
    }
    redoStack.length = 0;
    lastCoalesceKey = coalesceKey;
    onChange();
    return true;
  }

  function requireCandidate(id) {
    if (!detectedById.has(id) && !isManual(id)) throw new Error(`Unknown candidate id: ${id}`);
  }

  function setField(id, field, value, options) {
    requireCandidate(id);
    return commit(() => {
      if (isManual(id)) {
        const index = manualIndex(id);
        if (manual[index][field] === value) return false;
        manual[index] = { ...manual[index], [field]: value };
        return true;
      }
      const current = entryFor(id);
      if (current[field] === value) return false;
      entries.set(id, { ...current, [field]: value });
      return true;
    }, options);
  }

  const state = {
    // --- reading ----------------------------------------------------------
    /** Everything the viewer shows: detected (with edits applied) then manual. */
    candidates() {
      if (cache) return cache;
      cache = [
        ...detected.map((c) => {
          const { override } = entryFor(c.id);
          return override ? applyOverride(c, override) : c;
        }),
        ...manual.map(manualToCandidate),
      ];
      return cache;
    },
    getCandidate: (id) => state.candidates().find((c) => c.id === id) ?? null,

    getStatus: (id) => (isManual(id) ? manual[manualIndex(id)].status : entryFor(id).status),
    getRole: (id) => (isManual(id) ? manual[manualIndex(id)].role : entryFor(id).role),
    isManual,
    isEdited: (id) => !isManual(id) && Boolean(entryFor(id).override),

    orphans: () => [...orphans],

    /** Roles currently assigned in this part (for autocomplete). */
    roles() {
      const roles = new Set();
      for (const { role } of entries.values()) if (role) roles.add(role);
      for (const m of manual) if (m.role) roles.add(m.role);
      for (const decision of orphans) if (decision.role) roles.add(decision.role);
      return roles;
    },

    /** decided = accepted or rejected, among the candidates shown. */
    progress() {
      const all = state.candidates();
      return { decided: all.filter((c) => state.getStatus(c.id) !== 'pending').length, total: all.length };
    },

    // --- status and role ----------------------------------------------------
    setStatus: (id, status) => setField(id, 'status', status),

    /**
     * Set the status of many candidates as ONE undoable step. Candidates that
     * already have that status are skipped.
     * @returns {number} how many actually changed
     */
    setStatusMany(ids, status) {
      for (const id of ids) requireCandidate(id);
      let changedCount = 0;
      commit(() => {
        for (const id of ids) {
          if (isManual(id)) {
            const index = manualIndex(id);
            if (manual[index].status === status) continue;
            manual[index] = { ...manual[index], status };
          } else {
            const current = entryFor(id);
            if (current.status === status) continue;
            entries.set(id, { ...current, status });
          }
          changedCount++;
        }
        return changedCount > 0;
      });
      return changedCount;
    },

    /** Empty / whitespace-only role clears it. Typing coalesces into one undo step. */
    setRole(id, role) {
      const trimmed = typeof role === 'string' ? role.trim() : '';
      return setField(id, 'role', trimmed === '' ? null : trimmed, { coalesceKey: `role:${id}` });
    },

    /** Stop coalescing (e.g. when the role field loses focus). */
    endGroup() { lastCoalesceKey = null; },

    // --- geometry -------------------------------------------------------------
    /**
     * Set a candidate's geometry. For a detected candidate this stores an
     * override (or clears it if the geometry is back to what was detected).
     * @param {{ position: number[], normal: number[], size: number|{w:number,h:number} }} geometry
     */
    setGeometry(id, geometry) {
      requireCandidate(id);
      const next = {
        position: [...geometry.position],
        normal: normalised(geometry.normal),
        size: typeof geometry.size === 'number' ? geometry.size : { w: geometry.size.w, h: geometry.size.h },
      };
      return commit(() => {
        if (isManual(id)) {
          const index = manualIndex(id);
          if (sameGeometry(next, manual[index])) return false;
          manual[index] = { ...manual[index], ...next };
          return true;
        }
        const original = geometryOf(detectedById.get(id));
        const current = entryFor(id);
        const effective = current.override ?? original;
        if (sameGeometry(next, effective)) return false;
        entries.set(id, { ...current, override: sameGeometry(next, original) ? null : next });
        return true;
      });
    },

    /** Drop a hand edit, returning a detected candidate to what the detector found. */
    resetOverride(id) {
      requireCandidate(id);
      return commit(() => {
        if (isManual(id) || !entryFor(id).override) return false;
        entries.set(id, { ...entryFor(id), override: null });
        return true;
      });
    },

    // --- manual candidates ------------------------------------------------------
    /**
     * Add a candidate by hand. It starts accepted: you placed it on purpose.
     * @returns {string} its id
     */
    addManual({ class: cls, feature, position, normal, size }) {
      const id = `manual_${String(nextManualNumber).padStart(3, '0')}`;
      nextManualNumber++;
      commit(() => {
        const entry = { id, class: cls, position: [...position], normal: normalised(normal), size: clone(size), status: 'accepted', role: null };
        if (feature !== undefined) entry.feature = feature;
        manual = [...manual, entry];
        return true;
      });
      return id;
    },

    deleteManual(id) {
      requireCandidate(id);
      return commit(() => {
        if (!isManual(id)) return false;
        manual = manual.filter((m) => m.id !== id);
        return true;
      });
    },

    /** Switch a manual candidate between face and circular, converting its size. */
    setManualClass(id, cls) {
      requireCandidate(id);
      return commit(() => {
        const index = manualIndex(id);
        if (index === -1 || manual[index].class === cls) return false;
        const entry = manual[index];
        // Keep the footprint similar: a circle's diameter becomes a square's side, and back.
        const size = cls === 'circular'
          ? Math.sqrt(entry.size.w * entry.size.h) / 2
          : { w: entry.size * 2, h: entry.size * 2 };
        const { feature, ...rest } = entry; // a feature (hole/boss) only means something for detected rims
        manual[index] = { ...rest, class: cls, size };
        return true;
      });
    },

    // --- orphans ------------------------------------------------------------------
    discardOrphan(index) {
      if (index < 0 || index >= orphans.length) return false;
      return commit(() => {
        orphans = orphans.filter((_, i) => i !== index);
        return true;
      });
    },

    // --- history ------------------------------------------------------------------
    canUndo: () => undoStack.length > 0,
    canRedo: () => redoStack.length > 0,

    undo() {
      if (undoStack.length === 0) return false;
      redoStack.push(snapshot());
      restore(undoStack.pop());
      lastCoalesceKey = null;
      onChange();
      return true;
    },

    redo() {
      if (redoStack.length === 0) return false;
      undoStack.push(snapshot());
      restore(redoStack.pop());
      lastCoalesceKey = null;
      onChange();
      return true;
    },

    // --- saving ---------------------------------------------------------------------
    /** The document to PUT. Orphans are carried through untouched. */
    toDocument() {
      const live = [];
      for (const candidate of detected) {
        const entry = entryFor(candidate.id);
        if (isMeaningful(entry)) live.push(decisionFor(candidate, entry)); // signature from the detected geometry
      }
      return serializeReview({ source, decisions: [...live, ...orphans], manual: clone(manual) });
    },
  };
  return state;
}

/**
 * decided/total for a part that isn't open, from its raw files. Uses the same
 * matching as the open part, so the picker and the part agree.
 */
function summariseProgress(candidates, decisions, manual = []) {
  const { byCandidateId } = matchDecisions(candidates, decisions);
  let decided = 0;
  for (const decision of byCandidateId.values()) if (decision.status !== 'pending') decided++;
  for (const entry of manual) if (entry.status !== 'pending') decided++;
  return { decided, total: candidates.length + manual.length };
}

export { createReviewState, summariseProgress };
