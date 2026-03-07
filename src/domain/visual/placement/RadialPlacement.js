import * as THREE from 'three';
import { PlacementAlgorithm } from './PlacementAlgorithm.js';

/**
 * Radial placement - arranges objects in a circle around a center point
 */
export class RadialPlacement extends PlacementAlgorithm {
  generate(params) {
    const { quantity = 1, region } = params;

    // Provide defaults if region is null/undefined
    const center = region?.center || new THREE.Vector3(0, 1, 0);
    const radius = region?.radius || 5.0;
    const angleOffset = region?.angleOffset || 0;

    const positions = [];
    const angleStep = (Math.PI * 2) / quantity;

    for (let i = 0; i < quantity; i++) {
      const angle = angleOffset + (i * angleStep);

      const x = center.x + Math.cos(angle) * radius;
      const y = center.y;
      const z = center.z + Math.sin(angle) * radius;

      positions.push(new THREE.Vector3(x, y, z));
    }

    return positions;
  }
}
