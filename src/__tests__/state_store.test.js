import { describe, it, expect, beforeEach, vi } from 'vitest';
import { StateStore, MODES, PRIMITIVES, PRIMITIVE_TYPE_MAP, NETWORK_MODES } from '../state_store.js';

describe('StateStore', () => {
  let store;

  beforeEach(() => {
    store = new StateStore();
  });

  describe('get() / set()', () => {
    it('reads initial state values', () => {
      expect(store.get('networkMode')).toBe(NETWORK_MODES.STANDALONE);
      expect(store.get('worldRunning')).toBe(false);
    });

    it('set() updates a value and notifies subscribers', () => {
      const cb = vi.fn();
      store.subscribe('worldRunning', cb);
      store.set('worldRunning', true);
      expect(store.get('worldRunning')).toBe(true);
      expect(cb).toHaveBeenCalledWith(true, false);
    });

    it('set() does not notify when value is unchanged', () => {
      const cb = vi.fn();
      store.subscribe('worldRunning', cb);
      store.set('worldRunning', false); // same as initial
      expect(cb).not.toHaveBeenCalled();
    });
  });

  describe('getState()', () => {
    it('returns a shallow copy of the full state', () => {
      const state = store.getState();
      expect(state).toMatchObject({ networkMode: NETWORK_MODES.STANDALONE, worldRunning: false });
    });

    it('returns a copy - mutating it does not affect the store', () => {
      const state = store.getState();
      state.worldRunning = true;
      expect(store.get('worldRunning')).toBe(false);
    });
  });

  describe('setState()', () => {
    it('applies a partial update object', () => {
      store.setState({ worldRunning: true, mode: MODES.MUSICIAN });
      expect(store.get('worldRunning')).toBe(true);
      expect(store.get('mode')).toBe(MODES.MUSICIAN);
    });

    it('notifies subscribers for each changed key', () => {
      const cb = vi.fn();
      store.subscribe('mode', cb);
      // Initial mode is ARTIST (0); switching to MUSICIAN (1) should notify
      store.setState({ mode: MODES.MUSICIAN });
      expect(cb).toHaveBeenCalledWith(MODES.MUSICIAN, MODES.ARTIST);
    });

    it('does not notify for keys whose values are unchanged', () => {
      const cb = vi.fn();
      store.subscribe('worldRunning', cb);
      store.setState({ worldRunning: false }); // already false
      expect(cb).not.toHaveBeenCalled();
    });
  });

  describe('subscribe() / unsubscribe()', () => {
    it('returns an unsubscribe function that stops notifications', () => {
      const cb = vi.fn();
      const unsub = store.subscribe('worldRunning', cb);
      unsub();
      store.set('worldRunning', true);
      expect(cb).not.toHaveBeenCalled();
    });
  });

  describe('dispose()', () => {
    it('clears all subscribers and state', () => {
      store.dispose();
      expect(store.get('worldRunning')).toBeUndefined();
    });
  });
});

describe('MODES constants', () => {
  it('ARTIST equals 0 (human places visuals)', () => {
    expect(MODES.ARTIST).toBe(0);
  });

  it('MUSICIAN equals 1 (system places objects generatively)', () => {
    expect(MODES.MUSICIAN).toBe(1);
  });

  it('legacy USER alias equals ARTIST', () => {
    expect(MODES.USER).toBe(MODES.ARTIST);
  });

  it('legacy GENERATIVE alias equals MUSICIAN', () => {
    expect(MODES.GENERATIVE).toBe(MODES.MUSICIAN);
  });
});

describe('PRIMITIVE_TYPE_MAP', () => {
  it('maps all five primitive strings to PRIMITIVES constants', () => {
    expect(PRIMITIVE_TYPE_MAP['cube']).toBe(PRIMITIVES.CUBE);
    expect(PRIMITIVE_TYPE_MAP['sphere']).toBe(PRIMITIVES.SPHERE);
    expect(PRIMITIVE_TYPE_MAP['cylinder']).toBe(PRIMITIVES.CYLINDER);
    expect(PRIMITIVE_TYPE_MAP['cone']).toBe(PRIMITIVES.CONE);
    expect(PRIMITIVE_TYPE_MAP['torus']).toBe(PRIMITIVES.TORUS);
  });

  it('returns undefined for an unknown primitive type string', () => {
    expect(PRIMITIVE_TYPE_MAP['unknown']).toBeUndefined();
  });
});
