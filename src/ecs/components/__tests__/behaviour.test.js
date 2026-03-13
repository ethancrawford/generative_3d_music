import { describe, it, expect } from 'vitest';
import { Behaviour } from '../behaviour.js';

describe('Behaviour component', () => {
  it('stores type and params', () => {
    const b = new Behaviour('slow_rotate', { axis: 'y', speed: 0.5 });
    expect(b.type).toBe('slow_rotate');
    expect(b.params.axis).toBe('y');
    expect(b.params.speed).toBe(0.5);
  });

  it('defaults params to an empty object', () => {
    const b = new Behaviour('float');
    expect(b.params).toEqual({});
  });

  it('stores a copy of params, not the original reference', () => {
    const original = { speed: 0.4 };
    const b = new Behaviour('slow_rotate', original);
    original.speed = 99;
    expect(b.params.speed).toBe(0.4);
  });

  it('initialises modulation to null', () => {
    const b = new Behaviour('pulse');
    expect(b.modulation).toBeNull();
  });

  it('initialises runtime state fields to null', () => {
    const b = new Behaviour('pulse');
    expect(b._baseScale).toBeNull();
    expect(b._baseY).toBeNull();
  });

  it('_phase is a finite number (randomised start)', () => {
    const b = new Behaviour('pulse');
    expect(Number.isFinite(b._phase)).toBe(true);
  });

  it('is a plain data object with no logic methods', () => {
    const b = new Behaviour('slow_rotate');
    expect(typeof b.getEffectiveParams).toBe('undefined');
  });
});
