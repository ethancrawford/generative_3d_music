import { describe, it, expect, vi } from 'vitest';
import { PlacementRegistry } from '../PlacementRegistry.js';
import { PlacementAlgorithm } from '../PlacementAlgorithm.js';

// ---------------------------------------------------------------------------
// Minimal stub algorithm for injection tests
// ---------------------------------------------------------------------------
class FixedPositionAlgorithm extends PlacementAlgorithm {
  generate({ quantity }) {
    return Array.from({ length: quantity }, (_, i) => ({ x: i, y: 0, z: 0 }));
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('PlacementRegistry', () => {
  it('exposes the three built-in algorithms by default', () => {
    const registry = new PlacementRegistry();
    const algorithms = registry.getAvailableAlgorithms();
    expect(algorithms).toContain('grid');
    expect(algorithms).toContain('scatter');
    expect(algorithms).toContain('radial');
  });

  it('executes the grid algorithm and returns the requested quantity of positions', () => {
    const registry = new PlacementRegistry();
    const positions = registry.execute('grid', { quantity: 4, region: {} });
    expect(positions).toHaveLength(4);
  });

  it('executes the scatter algorithm and returns the requested quantity of positions', () => {
    const registry = new PlacementRegistry();
    const positions = registry.execute('scatter', { quantity: 5, region: {} });
    expect(positions).toHaveLength(5);
  });

  it('executes the radial algorithm and returns the requested quantity of positions', () => {
    const registry = new PlacementRegistry();
    const positions = registry.execute('radial', { quantity: 6, region: {} });
    expect(positions).toHaveLength(6);
  });

  it('falls back to scatter for unknown algorithm names', () => {
    const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const registry = new PlacementRegistry();
    const positions = registry.execute('nonexistent', { quantity: 3, region: {} });
    expect(positions).toHaveLength(3);
    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining("nonexistent"));
    consoleSpy.mockRestore();
  });

  it('registers a custom algorithm and makes it available', () => {
    const registry = new PlacementRegistry();
    registry.register('fixed', new FixedPositionAlgorithm());
    expect(registry.getAvailableAlgorithms()).toContain('fixed');
  });

  it('executes a custom registered algorithm', () => {
    const registry = new PlacementRegistry();
    registry.register('fixed', new FixedPositionAlgorithm());
    const positions = registry.execute('fixed', { quantity: 3 });
    expect(positions).toHaveLength(3);
    expect(positions[0]).toEqual({ x: 0, y: 0, z: 0 });
    expect(positions[1]).toEqual({ x: 1, y: 0, z: 0 });
  });

  it('overwrites an existing algorithm when re-registered under the same name', () => {
    const registry = new PlacementRegistry();
    const first = new FixedPositionAlgorithm();
    const second = { generate: vi.fn(() => [{ x: 99, y: 0, z: 0 }]) };

    registry.register('fixed', first);
    registry.register('fixed', second);
    registry.execute('fixed', { quantity: 1 });

    expect(second.generate).toHaveBeenCalledOnce();
  });
});
