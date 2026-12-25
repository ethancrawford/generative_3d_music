import { describe, it, expect, vi } from 'vitest';
import {
  decisionFor, isMeaningful, serializeReview, validateReview, matchDecisions,
  geometryOf, sameGeometry, applyOverride, manualToCandidate,
} from '../src/review.js';
import { createReviewState, summariseProgress } from '../viewer/reviewState.js';

const face = (id, position, size = { w: 1, h: 2 }) => ({
  id, type: { class: 'face', size }, position, normal: [0, 1, 0], confidence: 0.9, exposure: 1,
});
const hole = (id, position, size = 0.1) => ({
  id, type: { class: 'circular', feature: 'hole', size }, position, normal: [0, 0, 1], confidence: 0.8, exposure: 1,
});
const a = face('flat_000', [0, 0, 0]);
const b = hole('rim_000', [5, 0, 0]);
const detected = [a, b];

const moved = { position: [0.1, 0, 0], normal: [0, 1, 0], size: { w: 1.5, h: 2 } };

describe('review document: edits', () => {
  it('an override makes an otherwise empty decision meaningful', () => {
    expect(isMeaningful({ status: 'pending', role: null })).toBe(false);
    expect(isMeaningful({ status: 'pending', role: null, override: moved })).toBe(true);
  });

  it('a decision keeps the detected signature and carries the override', () => {
    const decision = decisionFor(a, { status: 'accepted', override: moved });
    expect(decision.signature.position).toEqual([0, 0, 0]);
    expect(decision.override).toEqual(moved);
    expect(decisionFor(a, {})).not.toHaveProperty('override');
  });

  it('validates overrides against the class and manual entries as a whole', () => {
    const doc = (extra) => ({ ...serializeReview({ source: 'p', decisions: [decisionFor(a, { override: moved })] }), ...extra });
    expect(validateReview(doc({})).valid).toBe(true);

    const badOverride = serializeReview({ source: 'p', decisions: [{ ...decisionFor(a, { status: 'accepted' }), override: { ...moved, size: 3 } }] });
    expect(validateReview(badOverride).errors.join()).toMatch(/override\.size/);

    const manual = { id: 'manual_001', class: 'circular', position: [0, 0, 0], normal: [0, 0, 1], size: 0.2, status: 'accepted', role: null };
    expect(validateReview(doc({ manual: [manual] })).valid).toBe(true);
    expect(validateReview(doc({ manual: [{ ...manual, size: { w: 1, h: 1 } }] })).valid).toBe(false);
    expect(validateReview(doc({ manual: [{ ...manual, id: 'x' }] })).valid).toBe(false);
    expect(validateReview(doc({ manual: [{ ...manual, normal: [0, 0, 0] }] })).valid).toBe(false);
    expect(validateReview(doc({ manual: [manual, manual] })).errors.join()).toMatch(/duplicate/);
    expect(validateReview(doc({ manual: 'no' })).valid).toBe(false);
  });

  it('files written before edits existed (no manual key) still validate', () => {
    const old = { version: 1, source: 'p', savedAt: 'x', decisions: [decisionFor(a, { status: 'accepted' })] };
    expect(validateReview(old).valid).toBe(true);
  });

  it('applyOverride / manualToCandidate produce candidates shaped like detected ones', () => {
    const edited = applyOverride(a, moved);
    expect(edited.position).toEqual([0.1, 0, 0]);
    expect(edited.type.size).toEqual({ w: 1.5, h: 2 });
    expect(edited.edited).toBe(true);
    expect(a.position).toEqual([0, 0, 0]); // original untouched

    const m = manualToCandidate({ id: 'manual_002', class: 'circular', position: [1, 2, 3], normal: [0, 0, 1], size: 0.3, status: 'accepted', role: null });
    expect(m).toMatchObject({ id: 'manual_002', manual: true, confidence: 1, exposure: 1, type: { class: 'circular', size: 0.3 } });
    expect(sameGeometry(geometryOf(a), geometryOf(a))).toBe(true);
    expect(sameGeometry(geometryOf(a), moved)).toBe(false);
  });

  it('an edited candidate still matches the detector by its detected signature', () => {
    const decision = decisionFor(a, { status: 'accepted', override: moved });
    const { byCandidateId, orphaned } = matchDecisions([a, b], [decision]);
    expect(byCandidateId.get('flat_000').override).toEqual(moved);
    expect(orphaned).toEqual([]);
  });
});

describe('review state: edits', () => {
  const make = (extra = {}) => createReviewState({ source: 'p', candidates: detected, ...extra });

  it('editing stores an override; effective candidates show it; detected stay untouched', () => {
    const state = make();
    expect(state.setGeometry('flat_000', moved)).toBe(true);
    expect(state.isEdited('flat_000')).toBe(true);
    expect(state.getCandidate('flat_000').position).toEqual([0.1, 0, 0]);
    expect(a.position).toEqual([0, 0, 0]);
    const doc = state.toDocument();
    expect(doc.decisions).toHaveLength(1);
    expect(doc.decisions[0].signature.position).toEqual([0, 0, 0]); // detected geometry
    expect(doc.decisions[0].override.position).toEqual([0.1, 0, 0]);
  });

  it('setting geometry back to the detected values clears the override', () => {
    const state = make();
    state.setGeometry('flat_000', moved);
    state.setGeometry('flat_000', geometryOf(a));
    expect(state.isEdited('flat_000')).toBe(false);
    expect(state.toDocument().decisions).toEqual([]);
  });

  it('ignores a no-op geometry change and normalises normals', () => {
    const onChange = vi.fn();
    const state = make({ onChange });
    expect(state.setGeometry('flat_000', geometryOf(a))).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
    state.setGeometry('flat_000', { ...moved, normal: [0, 5, 0] });
    expect(state.getCandidate('flat_000').normal).toEqual([0, 1, 0]);
    expect(() => state.setGeometry('flat_000', { ...moved, normal: [0, 0, 0] })).toThrow(/normal/);
  });

  it('resetOverride returns to what was detected', () => {
    const state = make();
    state.setGeometry('rim_000', { position: [5, 1, 0], normal: [0, 0, 1], size: 0.2 });
    expect(state.getCandidate('rim_000').type.size).toBe(0.2);
    expect(state.resetOverride('rim_000')).toBe(true);
    expect(state.getCandidate('rim_000').type.size).toBe(0.1);
    expect(state.resetOverride('rim_000')).toBe(false);
  });

  it('an edit survives a round trip and re-matches by the detected geometry', () => {
    const first = make();
    first.setGeometry('flat_000', moved);
    first.setStatus('flat_000', 'accepted');
    const doc = first.toDocument();
    const second = make({ decisions: doc.decisions, manual: doc.manual });
    expect(second.getCandidate('flat_000').position).toEqual([0.1, 0, 0]);
    expect(second.getStatus('flat_000')).toBe('accepted');
    expect(second.orphans()).toEqual([]);
  });

  it('when the detector no longer finds an edited candidate, the edit is orphaned with its override', () => {
    const first = make();
    first.setGeometry('flat_000', moved);
    const doc = first.toDocument();
    const second = createReviewState({ source: 'p', candidates: [b], decisions: doc.decisions });
    expect(second.orphans()).toHaveLength(1);
    expect(second.orphans()[0].override.position).toEqual([0.1, 0, 0]);
    expect(second.toDocument().decisions[0].override).toBeDefined(); // kept until discarded
  });
});

describe('review state: manual candidates', () => {
  const make = (extra = {}) => createReviewState({ source: 'p', candidates: detected, ...extra });
  const spec = { class: 'face', position: [1, 1, 1], normal: [0, 0, 2], size: { w: 0.3, h: 0.3 } };

  it('adds an accepted candidate with a fresh id, shown after the detected ones', () => {
    const state = make();
    const id = state.addManual(spec);
    expect(id).toBe('manual_001');
    expect(state.isManual(id)).toBe(true);
    expect(state.getStatus(id)).toBe('accepted');
    expect(state.candidates().map((c) => c.id)).toEqual(['flat_000', 'rim_000', 'manual_001']);
    expect(state.getCandidate(id).normal).toEqual([0, 0, 1]);
    expect(state.addManual(spec)).toBe('manual_002');
  });

  it('manual candidates take status, role and geometry edits, and are never orphaned', () => {
    const state = make();
    const id = state.addManual(spec);
    state.setStatus(id, 'rejected');
    state.setRole(id, 'extra');
    state.setGeometry(id, { position: [2, 2, 2], normal: [1, 0, 0], size: { w: 0.5, h: 0.4 } });
    expect(state.isEdited(id)).toBe(false); // "edited" means a detected one with an override
    const doc = state.toDocument();
    expect(doc.manual).toEqual([expect.objectContaining({ id, status: 'rejected', role: 'extra', position: [2, 2, 2] })]);

    const reopened = createReviewState({ source: 'p', candidates: [], decisions: [], manual: doc.manual });
    expect(reopened.orphans()).toEqual([]);
    expect(reopened.getCandidate(id).position).toEqual([2, 2, 2]);
  });

  it('continues numbering after the highest saved id', () => {
    const state = make({ manual: [{ id: 'manual_007', ...spec, status: 'accepted', role: null }] });
    expect(state.addManual(spec)).toBe('manual_008');
  });

  it('deletes manual candidates only', () => {
    const state = make();
    const id = state.addManual(spec);
    expect(state.deleteManual('flat_000')).toBe(false);
    expect(state.deleteManual(id)).toBe(true);
    expect(state.getCandidate(id)).toBeNull();
    expect(state.toDocument().manual).toEqual([]);
  });

  it('converts size when switching class, and back', () => {
    const state = make();
    const id = state.addManual({ ...spec, size: { w: 0.4, h: 0.4 } });
    state.setManualClass(id, 'circular');
    expect(state.getCandidate(id).type).toEqual({ class: 'circular', size: 0.2 });
    state.setManualClass(id, 'face');
    expect(state.getCandidate(id).type.size).toEqual({ w: 0.4, h: 0.4 });
    expect(state.setManualClass(id, 'face')).toBe(false);
  });

  it('counts manual candidates in progress, including for parts that are not open', () => {
    const state = make();
    state.addManual(spec); // accepted
    expect(state.progress()).toEqual({ decided: 1, total: 3 });
    expect(summariseProgress(detected, [], state.toDocument().manual)).toEqual({ decided: 1, total: 3 });
  });

  it('offers roles from manual candidates for autocomplete', () => {
    const state = make();
    state.setRole(state.addManual(spec), 'bracket');
    expect(state.roles().has('bracket')).toBe(true);
  });
});

describe('review state: undo and redo', () => {
  const make = (extra = {}) => createReviewState({ source: 'p', candidates: detected, ...extra });

  it('undoes and redoes status, geometry, add and delete', () => {
    const state = make();
    state.setStatus('flat_000', 'accepted');
    state.setGeometry('flat_000', moved);
    const id = state.addManual({ class: 'face', position: [0, 0, 0], normal: [0, 0, 1], size: { w: 1, h: 1 } });
    state.deleteManual(id);

    expect(state.undo()).toBe(true); // delete
    expect(state.getCandidate(id)).not.toBeNull();
    state.undo(); // add
    expect(state.getCandidate(id)).toBeNull();
    state.undo(); // geometry
    expect(state.isEdited('flat_000')).toBe(false);
    expect(state.getStatus('flat_000')).toBe('accepted');
    state.undo(); // status
    expect(state.getStatus('flat_000')).toBe('pending');
    expect(state.canUndo()).toBe(false);

    state.redo(); state.redo();
    expect(state.isEdited('flat_000')).toBe(true);
    expect(state.canRedo()).toBe(true);
  });

  it('a new change clears the redo stack', () => {
    const state = make();
    state.setStatus('flat_000', 'accepted');
    state.undo();
    expect(state.canRedo()).toBe(true);
    state.setStatus('flat_000', 'rejected');
    expect(state.canRedo()).toBe(false);
  });

  it('typing a role is one undo step; a different change or endGroup starts a new one', () => {
    const state = make();
    for (const text of ['a', 'ar', 'arm']) state.setRole('flat_000', text);
    state.undo();
    expect(state.getRole('flat_000')).toBeNull();

    state.setRole('flat_000', 'one');
    state.endGroup();
    state.setRole('flat_000', 'two');
    state.undo();
    expect(state.getRole('flat_000')).toBe('one');
  });

  it('calls onChange for undo and redo, and does nothing when there is nothing to undo', () => {
    const onChange = vi.fn();
    const state = make({ onChange });
    expect(state.undo()).toBe(false);
    expect(state.redo()).toBe(false);
    state.setStatus('flat_000', 'accepted');
    state.undo();
    state.redo();
    expect(onChange).toHaveBeenCalledTimes(3);
  });

  it('restores orphans when undoing a discard', () => {
    const gone = face('flat_099', [50, 50, 50]);
    const state = make({ decisions: [decisionFor(gone, { status: 'accepted' })] });
    state.discardOrphan(0);
    expect(state.orphans()).toHaveLength(0);
    state.undo();
    expect(state.orphans()).toHaveLength(1);
  });
});
