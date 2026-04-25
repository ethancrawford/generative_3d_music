import * as THREE from 'three';
import { PlacementAlgorithm } from './PlacementAlgorithm.js';

/**
 * Spiral placement - distributes objects along an Archimedean spiral that
 * expands outward from the centre of the region.
 *
 * The spiral is parameterised so that each successive object is separated
 * from the previous one by a consistent arc-length step, giving an even
 * visual spread regardless of quantity.
 *
 * Region params:
 *   center      {THREE.Vector3}  - Origin of the spiral  (default: 0,1,0)
 *   radius      {number}         - Maximum outer radius   (default: 12)
 *   tightness   {number}         - Radians between each turn; smaller values
 *                                  produce tighter coils  (default: 0.6)
 *   angleOffset {number}         - Starting angle in radians (default: 0)
 */
export class SpiralPlacement extends PlacementAlgorithm {
  generate(params) {
    const { quantity = 1, region } = params;

    const center      = region?.center      ?? new THREE.Vector3(0, 1, 0);
    const radius      = region?.radius      ?? 12.0;
    const tightness   = region?.tightness   ?? 0.6;   // radians per turn step
    const angleOffset = region?.angleOffset ?? 0;

    const positions = [];

    // Spread total angle range across the requested quantity so the spiral
    // always reaches near the outer radius at the last object.
    const totalAngle = (radius / tightness) * Math.PI * 2;
    const angleStep  = quantity > 1 ? totalAngle / (quantity - 1) : 0;

    for (let i = 0; i < quantity; i++) {
      const angle = angleOffset + i * angleStep;
      // Archimedean spiral: r grows linearly with angle
      const r = (tightness * angle) / (Math.PI * 2);

      const x = center.x + Math.cos(angle) * r;
      const z = center.z + Math.sin(angle) * r;

      positions.push(new THREE.Vector3(x, center.y, z));
    }

    return positions;
  }
}
