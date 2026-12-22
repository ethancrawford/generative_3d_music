import { describe, it, expect } from 'vitest';
import { pickNearest } from '../viewer/pickNearest.js';
import { buildListOrder, step } from '../viewer/listOrder.js';

describe('pickNearest', () => {
  const items = [
    { id: 'far', x: 100, y: 100, depth: 10 },
    { id: 'near', x: 106, y: 100, depth: 3 },
    { id: 'outside', x: 130, y: 100, depth: 1 },
  ];

  it('picks the dot nearest the camera among those within the radius', () => {
    expect(pickNearest(items, { x: 100, y: 100 })).toBe('near'); // not the pixel-closest 'far'
  });
  it('ignores dots beyond the radius and returns null when none are close', () => {
    expect(pickNearest(items, { x: 130, y: 100 }, 14)).toBe('outside');
    expect(pickNearest(items, { x: 300, y: 300 })).toBeNull();
  });
  it('breaks equal-depth ties by screen distance', () => {
    const tied = [{ id: 'a', x: 10, y: 0, depth: 5 }, { id: 'b', x: 3, y: 0, depth: 5 }];
    expect(pickNearest(tied, { x: 0, y: 0 })).toBe('b');
  });
  it('treats the radius as inclusive', () => {
    expect(pickNearest([{ id: 'edge', x: 14, y: 0, depth: 1 }], { x: 0, y: 0 }, 14)).toBe('edge');
  });
});

describe('buildListOrder / step', () => {
  const candidates = [
    { id: 'a', confidence: 0.5 },
    { id: 'b', confidence: 0.9 },
    { id: 'c', confidence: 0.7 },
    { id: 'd', confidence: 0.95 },
    { id: 'e', confidence: 0.9 },
  ];
  const statuses = { d: 'rejected', c: 'accepted' };
  const base = { statusOf: (id) => statuses[id] ?? 'pending', passes: () => true, showRejected: false };
  const ids = (list) => list.map((c) => c.id);

  it('orders by confidence (id tie-break), hides rejected by default', () => {
    const order = buildListOrder(candidates, base);
    expect(ids(order.main)).toEqual(['b', 'e', 'c', 'a']);
    expect(order.rejected).toEqual([]);
  });

  it('lists rejected last, dimmed section, when shown', () => {
    const order = buildListOrder(candidates, { ...base, showRejected: true });
    expect(ids(order.navigation)).toEqual(['b', 'e', 'c', 'a', 'd']);
  });

  it('applies the filters, but keeps the selected candidate listed', () => {
    const passes = (c) => c.confidence >= 0.9;
    expect(ids(buildListOrder(candidates, { ...base, passes }).navigation)).toEqual(['b', 'e']);
    expect(ids(buildListOrder(candidates, { ...base, passes, selectedId: 'a' }).navigation)).toContain('a');
  });

  it('keeps a just-rejected selected candidate visible while selected', () => {
    const order = buildListOrder(candidates, { ...base, selectedId: 'd' });
    expect(ids(order.rejected)).toEqual(['d']);
  });

  it('steps through navigation order, clamped at the ends', () => {
    const order = buildListOrder(candidates, base);
    expect(step(order, null, 1)).toBe('b');
    expect(step(order, null, -1)).toBe('a');
    expect(step(order, 'b', 1)).toBe('e');
    expect(step(order, 'a', 1)).toBe('a');
    expect(step(order, 'b', -1)).toBe('b');
    expect(step(buildListOrder([], base), 'b', 1)).toBeNull();
  });

  it('starts from the first/last item when the current one is no longer listed', () => {
    expect(step(buildListOrder(candidates, base), 'zzz', 1)).toBe('b');
  });

  it('after rejecting the selected item (hidden), J goes to the next one below where it was and K to the one above', () => {
    // b(.9) e(.9) c(.7) a(.5) are listed; reject e while it is selected
    const order = buildListOrder(candidates, { ...base, statusOf: (id) => (id === 'd' || id === 'e' ? 'rejected' : 'pending'), selectedId: 'e' });
    expect(order.hiddenSelected).toBe('e');
    expect(step(order, 'e', 1)).toBe('c');
    expect(step(order, 'e', -1)).toBe('b');
  });

  it('at the end of the list, J from a hidden rejected selection stays put', () => {
    const order = buildListOrder(candidates, { ...base, statusOf: (id) => (id === 'a' ? 'rejected' : 'pending'), selectedId: 'a' });
    expect(step(order, 'a', 1)).toBe('a');
    expect(step(order, 'a', -1)).toBe('c');
  });

  it('with show-rejected on, a rejected selection steps through the visible list as usual', () => {
    const order = buildListOrder(candidates, { ...base, showRejected: true, selectedId: 'd' });
    expect(order.hiddenSelected).toBeNull();
    expect(step(order, 'd', -1)).toBe('a');
  });
});
