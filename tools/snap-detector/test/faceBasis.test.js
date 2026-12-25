import { describe, it, expect } from 'vitest';
import { faceBasis } from '../src/geometry/faceBasis.js';

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

describe('faceBasis', () => {
  it.each([
    [[0, 0, 1]], [[0, 1, 0]], [[1, 0, 0]], [[-1, 0, 0]],
    [[1, 1, 1]], [[0.95, 0.1, 0.2]], [[0, -0.3, 0.9]],
  ])('is orthonormal and right-handed for normal %j', (normal) => {
    const { u, v, normal: n } = faceBasis(normal);
    expect(Math.hypot(...u)).toBeCloseTo(1, 12);
    expect(Math.hypot(...v)).toBeCloseTo(1, 12);
    expect(Math.hypot(...n)).toBeCloseTo(1, 12);
    expect(dot(u, v)).toBeCloseTo(0, 12);
    expect(dot(u, n)).toBeCloseTo(0, 12);
    expect(dot(v, n)).toBeCloseTo(0, 12);
    const w = cross(u, v);
    for (let i = 0; i < 3; i++) expect(w[i]).toBeCloseTo(n[i], 12);
  });

  it('matches the rule the detector has always used', () => {
    const close = (actual, expected) => expected.forEach((e, k) => expect(actual[k]).toBeCloseTo(e, 12));
    // normal +Z: helper X, u = X x Z = -Y, v = Z x u = X
    const z = faceBasis([0, 0, 1]);
    close(z.u, [0, -1, 0]);
    close(z.v, [1, 0, 0]);
    // normal +X switches the helper to Y: u = Y x X = -Z
    close(faceBasis([1, 0, 0]).u, [0, 0, -1]);
  });

  it('does not depend on the length of the normal', () => {
    expect(faceBasis([0, 0, 5])).toEqual(faceBasis([0, 0, 1]));
  });
});
