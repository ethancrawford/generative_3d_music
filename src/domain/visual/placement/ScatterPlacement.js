import * as THREE from 'three';
import { PlacementAlgorithm } from './PlacementAlgorithm.js';

/**
 * Scatter placement - randomly distributes objects within a region
 */
export class ScatterPlacement extends PlacementAlgorithm {
  generate(params) {
    const { quantity = 1, region } = params;

    // Provide defaults if region is null/undefined
    const center = region?.center || new THREE.Vector3(0, 1, 0);
    const radius = region?.radius || 10.0;
    const minDistance = region?.minDistance || 1.5;

    const positions = [];
    const maxAttempts = quantity * 10; // Give up after this many failed attempts
    let attempts = 0;

    while (positions.length < quantity && attempts < maxAttempts) {
      // Generate random position within circular region
      const angle = Math.random() * Math.PI * 2;
      const distance = Math.random() * radius;

      const x = center.x + Math.cos(angle) * distance;
      const y = center.y;
      const z = center.z + Math.sin(angle) * distance;

      const newPos = new THREE.Vector3(x, y, z);

      // Check if too close to existing positions
      const tooClose = positions.some(existingPos =>
        existingPos.distanceTo(newPos) < minDistance
      );

      if (!tooClose) {
        positions.push(newPos);
      }

      attempts++;
    }

    // If we couldn't place all objects, fill remaining with best-effort positions
    while (positions.length < quantity) {
      const angle = Math.random() * Math.PI * 2;
      const distance = Math.random() * radius;

      const x = center.x + Math.cos(angle) * distance;
      const y = center.y;
      const z = center.z + Math.sin(angle) * distance;

      positions.push(new THREE.Vector3(x, y, z));
    }

    return positions;
  }
}
