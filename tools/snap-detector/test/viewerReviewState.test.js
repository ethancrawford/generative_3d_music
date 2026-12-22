import { describe, it, expect, vi } from 'vitest';
import { createReviewState, summariseProgress } from '../viewer/reviewState.js';
import { decisionFor } from '../src/review.js';

const flat = (id, position, extra = {}) => ({
  id,
  type: { class: 'face', size: { w: 1, h: 1 } },
  position,
  normal: [0, 1, 0],
  confidence: 0.9,
  exposure: 1,
  ...extra,
});
const hole = (id, position) => ({
  id,
  type: { class: 'circular', feature: 'hole', size: 0.1 },
  position,
  normal: [0, 0, 1],
  confidence: 0.8,
  exposure: 1,
});

const a = flat('flat_000', [0, 0, 0]);
const b = flat('flat_001', [5, 0, 0]);
const c = hole('rim_000', [0, 5, 0]);
const candidates = [a, b, c];

describe('createReviewState', () => {
  it('starts everything pending with no role', () => {
    const state = createReviewState({ source: 'p', candidates });
    expect(state.getStatus('flat_000')).toBe('pending');
    expect(state.getRole('flat_000')).toBeNull();
    expect(state.progress()).toEqual({ decided: 0, total: 3 });
    expect(state.toDocument().decisions).toEqual([]);
  });

  it('applies saved decisions by signature, even when ids have changed', () => {
    const renumbered = [{ ...a, id: 'flat_007' }, b, c];
    const state = createReviewState({
      source: 'p',
      candidates: renumbered,
      decisions: [decisionFor(a, { status: 'accepted', role: 'mount' })],
    });
    expect(state.getStatus('flat_007')).toBe('accepted');
    expect(state.getRole('flat_007')).toBe('mount');
    expect(state.orphans()).toEqual([]);
  });

  it('reports a change only when something actually changes, and calls onChange once', () => {
    const onChange = vi.fn();
    const state = createReviewState({ source: 'p', candidates, onChange });
    expect(state.setStatus('flat_000', 'pending')).toBe(false);
    expect(state.setStatus('flat_000', 'accepted')).toBe(true);
    expect(state.setStatus('flat_000', 'accepted')).toBe(false);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('trims roles and treats blank as clearing', () => {
    const state = createReviewState({ source: 'p', candidates });
    state.setRole('flat_000', '  mount  ');
    expect(state.getRole('flat_000')).toBe('mount');
    state.setRole('flat_000', '   ');
    expect(state.getRole('flat_000')).toBeNull();
  });

  it('rejects unknown ids', () => {
    const state = createReviewState({ source: 'p', candidates });
    expect(() => state.setStatus('nope', 'accepted')).toThrow(/Unknown candidate/);
  });

  it('serialises only meaningful decisions, and a role alone is meaningful', () => {
    const state = createReviewState({ source: 'p', candidates });
    state.setStatus('flat_000', 'accepted');
    state.setRole('flat_001', 'detail');
    const doc = state.toDocument();
    expect(doc.source).toBe('p');
    expect(doc.decisions.map((d) => [d.lastSeenId, d.status, d.role])).toEqual([
      ['flat_000', 'accepted', null],
      ['flat_001', 'pending', 'detail'],
    ]);
  });

  it('returns a decision to pending and drops it from the document', () => {
    const state = createReviewState({ source: 'p', candidates });
    state.setStatus('flat_000', 'rejected');
    state.setStatus('flat_000', 'pending');
    expect(state.toDocument().decisions).toEqual([]);
  });

  it('keeps orphaned decisions in the document until discarded', () => {
    const gone = flat('flat_099', [50, 50, 50]);
    const state = createReviewState({
      source: 'p',
      candidates,
      decisions: [decisionFor(gone, { status: 'accepted', role: 'old' })],
    });
    expect(state.orphans()).toHaveLength(1);
    state.setStatus('flat_000', 'accepted');
    expect(state.toDocument().decisions).toHaveLength(2); // live + orphan
    expect(state.roles().has('old')).toBe(true);

    const onChange = vi.fn();
    const watched = createReviewState({ source: 'p', candidates, decisions: [decisionFor(gone, { status: 'accepted' })], onChange });
    expect(watched.discardOrphan(5)).toBe(false);
    expect(watched.discardOrphan(0)).toBe(true);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(watched.orphans()).toEqual([]);
    expect(watched.toDocument().decisions).toEqual([]);
  });

  it('counts decided as accepted + rejected', () => {
    const state = createReviewState({ source: 'p', candidates });
    state.setStatus('flat_000', 'accepted');
    state.setStatus('flat_001', 'rejected');
    state.setRole('rim_000', 'bolt');
    expect(state.progress()).toEqual({ decided: 2, total: 3 });
  });

  it('round-trips through its own document', () => {
    const first = createReviewState({ source: 'p', candidates });
    first.setStatus('flat_000', 'accepted');
    first.setRole('flat_000', 'mount');
    first.setStatus('rim_000', 'rejected');
    const second = createReviewState({ source: 'p', candidates, decisions: first.toDocument().decisions });
    expect(second.getStatus('flat_000')).toBe('accepted');
    expect(second.getRole('flat_000')).toBe('mount');
    expect(second.getStatus('rim_000')).toBe('rejected');
    expect(second.getStatus('flat_001')).toBe('pending');
  });
});

describe('summariseProgress', () => {
  it('counts matched non-pending decisions only', () => {
    const gone = flat('flat_099', [50, 50, 50]);
    const decisions = [
      decisionFor(a, { status: 'accepted' }),
      decisionFor(b, { status: 'pending', role: 'x' }),
      decisionFor(gone, { status: 'rejected' }),
    ];
    expect(summariseProgress(candidates, decisions)).toEqual({ decided: 1, total: 3 });
  });
});
