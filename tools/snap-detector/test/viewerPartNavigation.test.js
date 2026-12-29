import { describe, it, expect } from 'vitest';
import { visibleParts, stepPart, nextUndecided, isCompleted } from '../viewer/partNavigation.js';
import { pendingShown } from '../viewer/listOrder.js';
import { createReviewState } from '../viewer/reviewState.js';

const part = (id, detected = true) => ({ id, sidecarPath: detected ? `${id}.detected.json` : null });
const parts = [part('a'), part('b'), part('c', false), part('d'), part('e')];
const progress = { a: { decided: 3, total: 3 }, b: { decided: 1, total: 4 }, d: { decided: 0, total: 2 }, e: { decided: 2, total: 2 } };
const progressOf = (id) => progress[id] ?? null;
const ids = (list) => list.map((p) => p.id);

describe('isCompleted', () => {
  it('needs candidates, all decided', () => {
    expect(isCompleted({ decided: 3, total: 3 })).toBe(true);
    expect(isCompleted({ decided: 2, total: 3 })).toBe(false);
    expect(isCompleted({ decided: 0, total: 0 })).toBe(false); // nothing to review is not "done"
    expect(isCompleted(null)).toBe(false);
  });
});

describe('visibleParts', () => {
  it('lists everything when not hiding', () => {
    expect(ids(visibleParts(parts, { hideCompleted: false, progressOf, openId: null }))).toEqual(['a', 'b', 'c', 'd', 'e']);
  });
  it('hides completed parts but keeps undetected ones', () => {
    expect(ids(visibleParts(parts, { hideCompleted: true, progressOf, openId: null }))).toEqual(['b', 'c', 'd']);
  });
  it('keeps the open part even when it is complete', () => {
    expect(ids(visibleParts(parts, { hideCompleted: true, progressOf, openId: 'a' }))).toEqual(['a', 'b', 'c', 'd']);
  });
  it('keeps parts whose progress is not known yet', () => {
    expect(ids(visibleParts([part('x')], { hideCompleted: true, progressOf, openId: null }))).toEqual(['x']);
  });
});

describe('stepPart', () => {
  it('steps through detected parts only, clamped at the ends', () => {
    expect(stepPart(parts, 'b', 1)).toBe('d'); // skips undetected c
    expect(stepPart(parts, 'd', -1)).toBe('b');
    expect(stepPart(parts, 'e', 1)).toBeNull();
    expect(stepPart(parts, 'a', -1)).toBeNull();
  });
  it('starts from the first or last when the current part is not listed', () => {
    expect(stepPart(parts, 'zzz', 1)).toBe('a');
    expect(stepPart(parts, 'zzz', -1)).toBe('e');
    expect(stepPart([part('x', false)], 'x', 1)).toBeNull();
  });
  it('follows the list it is given (so "hide completed" shapes it)', () => {
    const shown = visibleParts(parts, { hideCompleted: true, progressOf, openId: 'b' });
    expect(stepPart(shown, 'b', 1)).toBe('d');
    expect(stepPart(shown, 'b', -1)).toBeNull();
  });
});

describe('nextUndecided', () => {
  it('finds the next part with candidates still pending, after the current one', () => {
    expect(nextUndecided(parts, { progressOf, currentId: 'a' })).toBe('b');
    expect(nextUndecided(parts, { progressOf, currentId: 'b' })).toBe('d');
  });
  it('wraps round to the start and never returns the current part', () => {
    expect(nextUndecided(parts, { progressOf, currentId: 'd' })).toBe('b');
    expect(nextUndecided(parts, { progressOf: (id) => (id === 'b' ? progress.b : { decided: 1, total: 1 }), currentId: 'b' })).toBeNull();
  });
  it('is null when everything is decided or nothing is detected', () => {
    expect(nextUndecided([part('x', false)], { progressOf, currentId: 'x' })).toBeNull();
    expect(nextUndecided(parts, { progressOf: () => ({ decided: 1, total: 1 }), currentId: 'a' })).toBeNull();
  });
});

describe('bulk status', () => {
  const candidates = [0.9, 0.8, 0.6, 0.4].map((confidence, i) => ({
    id: `flat_00${i}`, type: { class: 'face', size: { w: 1, h: 1 } }, position: [i * 5, 0, 0], normal: [0, 1, 0], confidence, exposure: 1,
  }));
  const make = () => createReviewState({ source: 'p', candidates });

  it('pendingShown selects pending candidates that pass the filters, nothing else', () => {
    const state = make();
    state.setStatus('flat_001', 'accepted');
    state.setStatus('flat_000', 'rejected');
    const shown = pendingShown(state.candidates(), { statusOf: state.getStatus, passes: (c) => c.confidence >= 0.5 });
    expect(shown).toEqual(['flat_002']);
  });

  it('setStatusMany changes many in one undo step and skips unchanged ones', () => {
    const state = make();
    state.setStatus('flat_000', 'accepted');
    expect(state.setStatusMany(['flat_000', 'flat_001', 'flat_002'], 'accepted')).toBe(2);
    expect(['flat_000', 'flat_001', 'flat_002'].map(state.getStatus)).toEqual(['accepted', 'accepted', 'accepted']);
    state.undo();
    expect(['flat_000', 'flat_001', 'flat_002'].map(state.getStatus)).toEqual(['accepted', 'pending', 'pending']);
    state.redo();
    expect(state.getStatus('flat_002')).toBe('accepted');
  });

  it('does nothing (no history entry) when nothing would change, and rejects unknown ids up front', () => {
    const state = make();
    expect(state.setStatusMany([], 'accepted')).toBe(0);
    expect(state.canUndo()).toBe(false);
    expect(() => state.setStatusMany(['flat_000', 'nope'], 'accepted')).toThrow(/Unknown candidate/);
    expect(state.getStatus('flat_000')).toBe('pending'); // nothing half-applied
  });

  it('applies to hand-added candidates too', () => {
    const state = make();
    const id = state.addManual({ class: 'face', position: [0, 0, 0], normal: [0, 0, 1], size: { w: 1, h: 1 } });
    state.setStatus(id, 'pending');
    expect(state.setStatusMany([id], 'rejected')).toBe(1);
    expect(state.getStatus(id)).toBe('rejected');
  });
});
