import * as THREE from 'three';
import { PlacementAlgorithm } from './PlacementAlgorithm.js';

/**
 * Wave placement - arranges objects along a sinusoidal wave in the XZ plane.
 *
 * Objects are evenly spaced along the X axis while their Z coordinate
 * follows a sine curve, producing a flowing wave pattern well-suited to
 * melodic or ambient musical phrases.
 *
 * Region params:
 *   center     {THREE.Vector3} - Midpoint of the wave             (default: 0,1,0)
 *   radius     {number}        - Half-length of the wave on X axis (default: 10)
 *   amplitude  {number}        - Peak displacement on Z axis       (default: 4)
 *   frequency  {number}        - Number of complete cycles         (default: 1)
 *   phaseShift {number}        - Phase offset in radians           (default: 0)
 */
export class WavePlacement extends PlacementAlgorithm {
  generate(params) {
    const { quantity = 1, region } = params;

    const center     = region?.center     ?? new THREE.Vector3(0, 1, 0);
    const radius     = region?.radius     ?? 10.0;
    const amplitude  = region?.amplitude  ?? 4.0;
    const frequency  = region?.frequency  ?? 1.0;
    const phaseShift = region?.phaseShift ?? 0;

    const positions = [];

    // Span from -radius to +radius along X, centred on center.x
    const xStep = quantity > 1 ? (radius * 2) / (quantity - 1) : 0;

    for (let i = 0; i < quantity; i++) {
      const x = center.x - radius + i * xStep;
      // Normalise x into [0, 2p * frequency] for the sine argument
      const t = ((x - center.x + radius) / (radius * 2)) * Math.PI * 2 * frequency;
      const z = center.z + Math.sin(t + phaseShift) * amplitude;

      positions.push(new THREE.Vector3(x, center.y, z));
    }

    return positions;
  }
}
