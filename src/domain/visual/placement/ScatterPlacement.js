import * as THREE from 'three';
import { PlacementAlgorithm } from './PlacementAlgorithm.js';
import { seededRandom } from "../../../utils/seeded_random.js"

/**
 * Scatter placement - randomly distributes objects within a region. The same
 * seed gives the same positions.
 */
export class ScatterPlacement extends PlacementAlgorithm {
  generate(params) {
    const { quantity = 1, region, seed = Math.random() } = params

    // Provide defaults if region is null/undefined
    const center = region?.center || new THREE.Vector3(0, 1, 0);
    const radius = region?.radius || 10.0;
    const minDistance = region?.minDistance || 1.5;

    const positions = [];
    const maxAttempts = quantity * 10; // Give up after this many failed attempts

    // Once out of attempts, fill the remainder with best-effort positions
    for (let attempt = 0; positions.length < quantity; attempt++) {
      // Generate random position within circular region
      const angle = seededRandom(seed, attempt, "angle") * Math.PI * 2
      const distance = seededRandom(seed, attempt, "distance") * radius

      const newPos = new THREE.Vector3(
        center.x + Math.cos(angle) * distance,
        center.y,
        center.z + Math.sin(angle) * distance
      )

      // Check if too close to existing positions
      const tooClose = positions.some(existingPos =>
        existingPos.distanceTo(newPos) < minDistance
      );

      if (!tooClose || attempt >= maxAttempts) {
        positions.push(newPos);
      }
    }

    return positions;
  }
}
