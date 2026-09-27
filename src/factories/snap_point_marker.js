import { SphereGeometry, MeshBasicMaterial, Mesh } from "three";

/**
 * Create a small sphere used to visualise a snap point.
 *
 * Extracted from SnapPointSystem.createVisual() so the same visual can be
 * reused by tooling (tools/snap-detector's viewer) without depending on
 * SnapPointSystem, the ECS, or the EventBus - see
 * docs/snap-point-detector-phase-1-plan.md, Section 1.
 *
 * @param {Object} [args]
 * @param {{x:number,y:number,z:number}|[number,number,number]} [args.position]
 * @param {number} [args.colour] - hex colour, default matches the
 *   "unconnected" snap point colour used elsewhere in the app
 * @param {number} [args.radius]
 * @param {number} [args.opacity]
 * @returns {Mesh}
 */
function createSnapPointMarker({ position, colour = 0x00ff88, radius = 0.1, opacity = 0.7 } = {}) {
  const geometry = new SphereGeometry(radius, 8, 8);
  const material = new MeshBasicMaterial({
    color: colour,
    transparent: true,
    opacity,
    depthTest: false,
  });

  const marker = new Mesh(geometry, material);

  if (position) {
    const [x, y, z] = Array.isArray(position)
      ? position
      : [position.x, position.y, position.z];
    marker.position.set(x, y, z);
  }

  return marker;
}

export { createSnapPointMarker };
