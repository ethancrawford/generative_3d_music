import * as THREE from 'three';
import { PlacementAlgorithm } from './PlacementAlgorithm.js';

/**
 * Grid placement - arranges objects in a regular grid pattern
 */
export class GridPlacement extends PlacementAlgorithm {
  generate(params) {
    const { quantity = 1, region } = params;

    // Provide defaults if region is null/undefined
    const center = region?.center || new THREE.Vector3(0, 1, 0);
    const spacing = region?.spacing || 2.0;

    const positions = [];

    // Calculate grid dimensions (try to make it roughly square)
    const gridSize = Math.ceil(Math.sqrt(quantity));

    // Calculate offset to center the grid
    const offset = (gridSize - 1) * spacing / 2;

    let count = 0;
    for (let row = 0; row < gridSize && count < quantity; row++) {
      for (let col = 0; col < gridSize && count < quantity; col++) {
        const x = center.x + (col * spacing) - offset;
        const y = center.y;
        const z = center.z + (row * spacing) - offset;

        positions.push(new THREE.Vector3(x, y, z));
        count++;
      }
    }

    return positions;
  }
}
