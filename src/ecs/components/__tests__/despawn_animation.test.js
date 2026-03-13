import { describe, it, expect } from 'vitest';
import { DespawnAnimation } from '../despawn_animation.js';

describe('DespawnAnimation component', () => {
  it('stores strategy and duration', () => {
    const d = new DespawnAnimation('shrink', 3.0);
    expect(d.strategy).toBe('shrink');
    expect(d.duration).toBe(3.0);
  });

  it('defaults to fade_out and 2.0s', () => {
    const d = new DespawnAnimation();
    expect(d.strategy).toBe('fade_out');
    expect(d.duration).toBe(2.0);
  });

  it('starts with elapsed = 0', () => {
    const d = new DespawnAnimation();
    expect(d.elapsed).toBe(0);
  });

  it('starts uninitialised with null capture fields', () => {
    const d = new DespawnAnimation();
    expect(d._initialised).toBe(false);
    expect(d._initialScale).toBeNull();
    expect(d._initialY).toBeNull();
  });

  it('is a plain data object with no methods beyond the constructor', () => {
    const d = new DespawnAnimation();
    expect(typeof d.progress).toBe('undefined');
    expect(typeof d.isComplete).toBe('undefined');
  });
});
