import { describe, it, expect, beforeEach } from 'vitest';
import * as THREE from 'three';
import { SpiralPlacement } from '../SpiralPlacement.js';
import { WavePlacement } from '../WavePlacement.js';
import { CompositionPlacement } from '../CompositionPlacement.js';
import { PlacementRegistry } from '../PlacementRegistry.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const ORIGIN = new THREE.Vector3(0, 1, 0);

function xzDist(a, b) {
  return Math.sqrt((a.x - b.x) ** 2 + (a.z - b.z) ** 2);
}

// ---------------------------------------------------------------------------
// SpiralPlacement
// ---------------------------------------------------------------------------

describe('SpiralPlacement', () => {
  let placement;
  beforeEach(() => { placement = new SpiralPlacement(); });

  it('returns the requested quantity of positions', () => {
    const result = placement.generate({ quantity: 7, region: { center: ORIGIN, radius: 10 } });
    expect(result).toHaveLength(7);
  });

  it('returns THREE.Vector3 instances', () => {
    const result = placement.generate({ quantity: 3, region: { center: ORIGIN, radius: 8 } });
    result.forEach(p => expect(p).toBeInstanceOf(THREE.Vector3));
  });

  it('preserves the Y coordinate of the region center', () => {
    const center = new THREE.Vector3(0, 3.5, 0);
    const result = placement.generate({ quantity: 5, region: { center, radius: 10 } });
    result.forEach(p => expect(p.y).toBeCloseTo(3.5));
  });

  it('first position starts near the center (angle = 0)', () => {
    const result = placement.generate({ quantity: 5, region: { center: ORIGIN, radius: 10 } });
    // At angle=0 the first point is at the spiral origin - very close to center
    expect(xzDist(result[0], ORIGIN)).toBeLessThan(2);
  });

  it('successive positions move outward - last is further from center than first', () => {
    const result = placement.generate({ quantity: 8, region: { center: ORIGIN, radius: 12 } });
    const dFirst = xzDist(result[0], ORIGIN);
    const dLast  = xzDist(result[result.length - 1], ORIGIN);
    expect(dLast).toBeGreaterThan(dFirst);
  });

  it('respects a custom angleOffset', () => {
    const withOffset    = placement.generate({ quantity: 4, region: { center: ORIGIN, radius: 10, angleOffset: Math.PI } });
    const withoutOffset = placement.generate({ quantity: 4, region: { center: ORIGIN, radius: 10, angleOffset: 0 } });
    // First positions should differ when offset changes
    expect(withOffset[1].x).not.toBeCloseTo(withoutOffset[1].x, 1);
  });

  it('handles quantity = 1 without throwing', () => {
    expect(() => placement.generate({ quantity: 1, region: { center: ORIGIN, radius: 5 } })).not.toThrow();
  });

  it('uses sensible defaults when region is omitted', () => {
    const result = placement.generate({ quantity: 4 });
    expect(result).toHaveLength(4);
  });
});

// ---------------------------------------------------------------------------
// WavePlacement
// ---------------------------------------------------------------------------

describe('WavePlacement', () => {
  let placement;
  beforeEach(() => { placement = new WavePlacement(); });

  it('returns the requested quantity of positions', () => {
    const result = placement.generate({ quantity: 6, region: { center: ORIGIN, radius: 10 } });
    expect(result).toHaveLength(6);
  });

  it('returns THREE.Vector3 instances', () => {
    const result = placement.generate({ quantity: 3, region: { center: ORIGIN, radius: 8 } });
    result.forEach(p => expect(p).toBeInstanceOf(THREE.Vector3));
  });

  it('preserves the Y coordinate of the region center', () => {
    const center = new THREE.Vector3(0, 2, 0);
    const result = placement.generate({ quantity: 4, region: { center, radius: 10 } });
    result.forEach(p => expect(p.y).toBeCloseTo(2));
  });

  it('X coordinates span from center-radius to center+radius', () => {
    const center = new THREE.Vector3(5, 1, 0);
    const result = placement.generate({ quantity: 5, region: { center, radius: 8 } });
    const xValues = result.map(p => p.x);
    expect(Math.min(...xValues)).toBeCloseTo(center.x - 8, 1);
    expect(Math.max(...xValues)).toBeCloseTo(center.x + 8, 1);
  });

  it('Z values oscillate - not all equal', () => {
    const result = placement.generate({ quantity: 6, region: { center: ORIGIN, radius: 10, amplitude: 4 } });
    const zValues = result.map(p => p.z);
    const uniqueZ = new Set(zValues.map(z => z.toFixed(3)));
    expect(uniqueZ.size).toBeGreaterThan(1);
  });

  it('respects amplitude - Z displacement bounded by amplitude', () => {
    const amplitude = 3;
    const result = placement.generate({ quantity: 8, region: { center: ORIGIN, radius: 10, amplitude } });
    result.forEach(p => {
      expect(Math.abs(p.z - ORIGIN.z)).toBeLessThanOrEqual(amplitude + 0.001);
    });
  });

  it('applies phaseShift - different phase produces different Z values', () => {
    const base    = placement.generate({ quantity: 4, region: { center: ORIGIN, radius: 10, phaseShift: 0 } });
    const shifted = placement.generate({ quantity: 4, region: { center: ORIGIN, radius: 10, phaseShift: Math.PI } });
    expect(base[1].z).not.toBeCloseTo(shifted[1].z, 1);
  });

  it('handles quantity = 1 without throwing', () => {
    expect(() => placement.generate({ quantity: 1, region: { center: ORIGIN, radius: 5 } })).not.toThrow();
  });

  it('uses sensible defaults when region is omitted', () => {
    const result = placement.generate({ quantity: 4 });
    expect(result).toHaveLength(4);
  });
});

// ---------------------------------------------------------------------------
// CompositionPlacement
// ---------------------------------------------------------------------------

describe('CompositionPlacement', () => {
  let placement;
  beforeEach(() => { placement = new CompositionPlacement(); });

  it('returns the requested quantity of positions', () => {
    const result = placement.generate({ quantity: 5, region: { center: ORIGIN, radius: 10 } });
    expect(result).toHaveLength(5);
  });

  it('returns THREE.Vector3 instances', () => {
    const result = placement.generate({ quantity: 4, region: { center: ORIGIN, radius: 10 } });
    result.forEach(p => expect(p).toBeInstanceOf(THREE.Vector3));
  });

  it('preserves the Y coordinate of the region center', () => {
    const center = new THREE.Vector3(0, 4, 0);
    const result = placement.generate({ quantity: 4, region: { center, radius: 10 } });
    result.forEach(p => expect(p.y).toBeCloseTo(4));
  });

  it('is deterministic - same params always produce same positions', () => {
    const params = { quantity: 6, region: { center: ORIGIN, radius: 10 } };
    const a = placement.generate(params);
    const b = placement.generate(params);
    a.forEach((pos, i) => {
      expect(pos.x).toBeCloseTo(b[i].x, 5);
      expect(pos.z).toBeCloseTo(b[i].z, 5);
    });
  });

  it('first four positions land at rule-of-thirds intersections (±? of radius)', () => {
    const radius = 9;
    const third  = radius / 3;
    const result = placement.generate({ quantity: 4, region: { center: ORIGIN, radius } });
    result.forEach(p => {
      expect(Math.abs(Math.abs(p.x - ORIGIN.x) - third)).toBeLessThan(0.01);
      expect(Math.abs(Math.abs(p.z - ORIGIN.z) - third)).toBeLessThan(0.01);
    });
  });

  it('handles more than 9 objects (overflow) without throwing', () => {
    expect(() => placement.generate({ quantity: 15, region: { center: ORIGIN, radius: 10 } })).not.toThrow();
  });

  it('overflow positions remain within a reasonable distance of the region', () => {
    const radius = 10;
    const result = placement.generate({ quantity: 12, region: { center: ORIGIN, radius } });
    result.forEach(p => {
      const dist = xzDist(p, ORIGIN);
      // Allow some margin beyond radius for overflow positions
      expect(dist).toBeLessThan(radius * 1.5);
    });
  });

  it('handles quantity = 1 without throwing', () => {
    expect(() => placement.generate({ quantity: 1, region: { center: ORIGIN, radius: 5 } })).not.toThrow();
  });

  it('uses sensible defaults when region is omitted', () => {
    const result = placement.generate({ quantity: 4 });
    expect(result).toHaveLength(4);
  });
});

// ---------------------------------------------------------------------------
// PlacementRegistry - new algorithm registration
// ---------------------------------------------------------------------------

describe('PlacementRegistry - new algorithms', () => {
  let registry;
  beforeEach(() => { registry = new PlacementRegistry(); });

  it('registers spiral algorithm', () => {
    expect(registry.getAvailableAlgorithms()).toContain('spiral');
  });

  it('registers wave algorithm', () => {
    expect(registry.getAvailableAlgorithms()).toContain('wave');
  });

  it('registers composition algorithm', () => {
    expect(registry.getAvailableAlgorithms()).toContain('composition');
  });

  it('executes spiral and returns correct quantity', () => {
    const result = registry.execute('spiral', { quantity: 5, region: { center: ORIGIN, radius: 10 } });
    expect(result).toHaveLength(5);
  });

  it('executes wave and returns correct quantity', () => {
    const result = registry.execute('wave', { quantity: 6, region: { center: ORIGIN, radius: 8 } });
    expect(result).toHaveLength(6);
  });

  it('executes composition and returns correct quantity', () => {
    const result = registry.execute('composition', { quantity: 4, region: { center: ORIGIN, radius: 10 } });
    expect(result).toHaveLength(4);
  });

  it('still has all original algorithms', () => {
    const algorithms = registry.getAvailableAlgorithms();
    ['grid', 'scatter', 'radial'].forEach(name => {
      expect(algorithms).toContain(name);
    });
  });
});
