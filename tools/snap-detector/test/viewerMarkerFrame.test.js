import { describe, it, expect } from 'vitest';
import { Vector3, Quaternion, Euler } from 'three';
import { frameQuaternion, geometryFromTransform, placementFromHit, defaultManualSize } from '../viewer/markerFrame.js';
import { faceBasis } from '../src/geometry/faceBasis.js';

const close = (actual, expected, digits = 9) => expected.forEach((e, i) => expect(actual[i]).toBeCloseTo(e, digits));
const identity = () => ({ position: new Vector3(), quaternion: new Quaternion(), scale: new Vector3(1, 1, 1) });

describe('frameQuaternion', () => {
  it.each([[[0, 0, 1]], [[1, 0, 0]], [[0, -1, 0]], [[1, 2, 3]], [[0.99, 0.1, 0]]])(
    'maps local X/Y/Z onto the face basis for normal %j', (normal) => {
      const q = frameQuaternion(normal);
      const { u, v, normal: n } = faceBasis(normal);
      close(new Vector3(1, 0, 0).applyQuaternion(q).toArray(), u);
      close(new Vector3(0, 1, 0).applyQuaternion(q).toArray(), v);
      close(new Vector3(0, 0, 1).applyQuaternion(q).toArray(), n);
    });
});

describe('geometryFromTransform', () => {
  const face = { type: { class: 'face', size: { w: 2, h: 1 } }, position: [1, 2, 3], normal: [0, 0, 1] };
  const circle = { type: { class: 'circular', size: 0.5 }, position: [0, 0, 0], normal: [0, 0, 1] };

  it('an untouched marker gives back its own geometry', () => {
    const t = identity();
    t.position.set(1, 2, 3);
    const g = geometryFromTransform(face, t);
    expect(g.position).toEqual([1, 2, 3]);
    close(g.normal, [0, 0, 1]);
    expect(g.size).toEqual({ w: 2, h: 1 });
  });

  it('takes position from the group and normal from its rotated Z', () => {
    const t = identity();
    t.position.set(5, 6, 7);
    t.quaternion.setFromEuler(new Euler(Math.PI / 2, 0, 0)); // Z -> -Y
    const g = geometryFromTransform(face, t);
    expect(g.position).toEqual([5, 6, 7]);
    close(g.normal, [0, -1, 0]);
  });

  it('a twist about the normal changes nothing that is stored', () => {
    const t = identity();
    t.quaternion.setFromEuler(new Euler(0, 0, 1.2));
    close(geometryFromTransform(face, t).normal, [0, 0, 1]);
  });

  it('scales face width and height independently along X and Y, ignoring Z', () => {
    const t = identity();
    t.scale.set(1.5, 0.5, 9);
    expect(geometryFromTransform(face, t).size).toEqual({ w: 3, h: 0.5 });
  });

  it('scales a circle by whichever axis moved most, in either direction', () => {
    const t = identity();
    t.scale.set(2, 1, 1);
    expect(geometryFromTransform(circle, t).size).toBeCloseTo(1, 12);
    t.scale.set(1, 0.5, 1);
    expect(geometryFromTransform(circle, t).size).toBeCloseTo(0.25, 12);
    t.scale.set(1.2, 1.2, 1.2);
    expect(geometryFromTransform(circle, t).size).toBeCloseTo(0.6, 12);
  });

  it('never returns a zero or negative size', () => {
    const t = identity();
    t.scale.set(0, -1, 1);
    const g = geometryFromTransform(face, t);
    expect(g.size.w).toBeGreaterThan(0);
    expect(g.size.h).toBeGreaterThan(0);
  });
});

describe('placementFromHit', () => {
  it('keeps a normal that already faces the viewer', () => {
    const p = placementFromHit(new Vector3(1, 2, 3), new Vector3(0, 0, 1), new Vector3(0, 0, -1));
    expect(p).toEqual({ position: [1, 2, 3], normal: [0, 0, 1] });
  });
  it('flips a normal pointing away from the viewer (back-facing winding)', () => {
    const p = placementFromHit(new Vector3(0, 0, 0), new Vector3(0, 0, -2), new Vector3(0, 0, -1));
    close(p.normal, [0, 0, 1]);
  });
});

describe('defaultManualSize', () => {
  it('is relative to the part and class-appropriate', () => {
    expect(defaultManualSize(2, 'face')).toEqual({ w: 0.2, h: 0.2 });
    expect(defaultManualSize(2, 'circular')).toBeCloseTo(0.1, 12);
  });
});
