import { describe, it, expect } from 'vitest';
import { Vector3 } from 'three';
import { SnapPoint } from '../SnapPoint.js';
import { snapPointInWorld, placementOnto } from '../snapGeometry.js';

const transform = ({ position = [0, 0, 0], rotation = [0, 0, 0], scale = 1 } = {}) => ({
  position: { x: position[0], y: position[1], z: position[2] },
  rotation: { x: rotation[0], y: rotation[1], z: rotation[2] },
  scale: { x: scale, y: scale, z: scale }
});
const near = (actual, expected) => expect(actual.distanceTo(new Vector3(...expected))).toBeLessThan(1e-6);

describe('snapPointInWorld', () => {
  it('applies scale, then rotation, then position', () => {
    const snapPoint = new SnapPoint({ position: [1, 0, 0], normal: [1, 0, 0], up: [0, 1, 0] });
    const world = snapPointInWorld(snapPoint, transform({ position: [10, 0, 0], rotation: [0, 0, Math.PI / 2], scale: 2 }));
    near(world.position, [10, 2, 0]);
    near(world.normal, [0, 1, 0]);
    near(world.up, [-1, 0, 0]);
  });
});

describe('placementOnto', () => {
  const directions = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [1, 2, 3]];
  const perpendicularTo = (n) => {
    const normal = new Vector3(...n).normalize();
    const helper = Math.abs(normal.x) < 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
    return helper.cross(normal).normalize();
  };

  for (const own of directions) {
    for (const onto of directions) {
      it(`mates ${own} onto ${onto}: same place, facing, ups aligned`, () => {
        const ownSnap = new SnapPoint({ position: [0.5, -1, 2], normal: own, up: perpendicularTo(own) });
        const parentSnap = new SnapPoint({ position: [3, 1, 0], normal: onto, up: perpendicularTo(onto) });
        const target = snapPointInWorld(parentSnap, transform({ position: [1, 2, 3], rotation: [0.3, 0.7, -1.1], scale: 1.5 }));

        const placed = placementOnto(ownSnap, { x: 2, y: 2, z: 2 }, target);
        const result = snapPointInWorld(ownSnap, { ...placed, scale: { x: 2, y: 2, z: 2 } });

        near(result.position, target.position.toArray());
        near(result.normal, target.normal.clone().negate().toArray());
        near(result.up, target.up.toArray());
      });
    }
  }

  it('still mates when a snap point has no up', () => {
    const ownSnap = new SnapPoint({ position: [0, -1, 0], normal: [0, -1, 0] });
    const target = snapPointInWorld(new SnapPoint({ position: [1, 0, 0], normal: [1, 0, 0], up: [0, 1, 0] }), transform());
    const result = snapPointInWorld(ownSnap, { ...placementOnto(ownSnap, { x: 1, y: 1, z: 1 }, target), scale: { x: 1, y: 1, z: 1 } });
    near(result.position, [1, 0, 0]);
    near(result.normal, [-1, 0, 0]);
  });
});
