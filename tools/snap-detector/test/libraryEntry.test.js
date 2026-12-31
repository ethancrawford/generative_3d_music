import { describe, it, expect } from 'vitest';
import { approvedSnapPoints, entryIdFor, boundingSizeOf, mergeLibrary } from '../src/libraryEntry.js';
import { decisionFor } from '../src/review.js';

const rim = (id, position) => ({
  id, type: { class: 'circular', size: 0.5, feature: 'hole' }, position, normal: [0, 0, 1], confidence: 1, exposure: 1,
});
const face = (id, position) => ({
  id, type: { class: 'face', size: { w: 2, h: 1 } }, position, normal: [0, 1, 0], confidence: 1, exposure: 1,
});
const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);

describe('approvedSnapPoints', () => {
  it('exports accepted candidates only, and counts pending ones', () => {
    const [a, b, c, d] = [0, 5, 10, 15].map((x, i) => rim(`rim_${i}`, [x, 0, 0]));
    const decisions = [
      decisionFor(a, { status: 'accepted', role: 'socket' }),
      decisionFor(b, { status: 'rejected' }),
      decisionFor(c, { status: 'pending', role: 'maybe' }),
    ];
    const result = approvedSnapPoints({ candidates: [a, b, c, d], review: { decisions } });
    expect(result.snapPoints).toHaveLength(1);
    expect(result.snapPoints[0]).toMatchObject({
      role: 'socket', type: 'circular', feature: 'hole', size: 0.5, position: [0, 0, 0], normal: [0, 0, 1], sourceId: 'rim_0',
    });
    expect(result.pending).toBe(2);
  });

  it('follows a decision to its renumbered candidate', () => {
    const decision = decisionFor(rim('rim_003', [1, 1, 1]), { status: 'accepted', role: 'x' });
    const { snapPoints } = approvedSnapPoints({
      candidates: [rim('rim_003', [9, 9, 9]), rim('rim_017', [1, 1, 1])], review: { decisions: [decision] },
    });
    expect(snapPoints.map((s) => s.sourceId)).toEqual(['rim_017']);
  });

  it('uses hand-edited geometry, normalising the normal', () => {
    const f = face('flat_000', [0, 0, 0]);
    const override = { position: [0, 3, 0], normal: [0, 0, 2], size: { w: 4, h: 5 } };
    const { snapPoints: [snap] } = approvedSnapPoints({
      candidates: [f], review: { decisions: [decisionFor(f, { status: 'accepted', override })] },
    });
    expect(snap).toMatchObject({ role: null, position: [0, 3, 0], normal: [0, 0, 1], size: { w: 4, h: 5 } });
    expect(snap).not.toHaveProperty('feature');
  });

  it('includes accepted hand-added candidates', () => {
    const entry = (id, status) => ({ id, class: 'circular', position: [0, 0, 0], normal: [1, 0, 0], size: 1, status, role: 'peg' });
    const { snapPoints, pending } = approvedSnapPoints({
      candidates: [], review: { decisions: [], manual: [entry('manual_001', 'accepted'), entry('manual_002', 'pending'), entry('manual_003', 'rejected')] },
    });
    expect(snapPoints.map((s) => s.sourceId)).toEqual(['manual_001']);
    expect(pending).toBe(1);
  });

  it('returns accepted decisions that match nothing', () => {
    const lost = decisionFor(rim('a', [0, 0, 0]), { status: 'accepted' });
    const lostRejection = decisionFor(rim('b', [5, 0, 0]), { status: 'rejected' });
    const result = approvedSnapPoints({ candidates: [], review: { decisions: [lost, lostRejection] } });
    expect(result.orphanedAccepted).toEqual([lost]);
  });

  it('gives every snap point a unit up vector perpendicular to its normal', () => {
    for (const normal of [[1, 0, 0], [0, -1, 0], [0, 0, 1], [1, 2, 3]]) {
      const c = { ...rim('r', [0, 0, 0]), normal };
      const { snapPoints: [snap] } = approvedSnapPoints({ candidates: [c], review: { decisions: [decisionFor(c, { status: 'accepted' })] } });
      expect(dot(snap.up, snap.up)).toBeCloseTo(1, 5);
      expect(dot(snap.up, snap.normal)).toBeCloseTo(0, 5);
    }
  });
});

describe('entryIdFor', () => {
  it('uses the whole path, so same-named parts in different sets differ', () => {
    expect(entryIdFor('set_a/Cube.001.glb')).toBe('kitbash_set_a_cube_001');
    expect(entryIdFor('set b/Cube.001.glb')).toBe('kitbash_set_b_cube_001');
  });
});

describe('boundingSizeOf', () => {
  it('spans all meshes, and refuses an empty model', () => {
    expect(boundingSizeOf([{ positions: [0, 0, 0, 1, 2, 3] }, { positions: [-1, 0, 0] }])).toEqual([2, 2, 3]);
    expect(() => boundingSizeOf([])).toThrow(/no geometry/);
  });
});

describe('mergeLibrary', () => {
  const part = { id: 'kitbash_a', name: 'A', modelUrl: '/new.glb', boundingSize: [1, 1, 1], snapPoints: [{ role: 'new' }] };

  it('replaces what the exporter owns and leaves everything else alone', () => {
    const existing = [
      { id: 'other', tags: ['mine'] },
      { id: 'kitbash_a', name: 'My name', category: 'organic', tags: ['reactor_core'], archetypeAffinity: { x: 1 }, model: { path: '/old.glb', scale: 3 }, snapPoints: [{ role: 'old' }] },
    ];
    expect(mergeLibrary(existing, [part])).toEqual([
      existing[0],
      { ...existing[1], type: 'model', model: { path: '/new.glb', scale: 3 }, boundingSize: [1, 1, 1], snapPoints: [{ role: 'new' }] },
    ]);
  });

  it('is stable: exporting twice gives the same file', () => {
    const once = mergeLibrary([], [part]);
    expect(once[0]).toMatchObject({ id: 'kitbash_a', name: 'A', type: 'model', category: 'geometric', tags: ['kitbash'] });
    expect(mergeLibrary(once, [part])).toEqual(once);
  });
});
