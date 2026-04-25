import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { CameraChoreographySystem } from '../camera_choreography_system.js';
import { CameraRef } from '../../components/camera_ref.js';
import { CameraState, CAMERA_STRATEGIES } from '../../components/camera_state.js';
import { EventBus } from '../../../event_bus.js';

// ---------------------------------------------------------------------------
// Stubs
// ---------------------------------------------------------------------------

function makeWorld() {
  return { entities: new Set(), systems: new Set() };
}

function makeStateStore(mode = 1 /* MUSICIAN */) {
  return { get: (key) => key === 'mode' ? mode : undefined };
}

/**
 * Minimal THREE.Vector3-like camera stub.
 * We only need position.set(), position.lerp(), and lookAt().
 */
function makeCamera(x = 8, y = 6, z = 8) {
  return {
    position: {
      x, y, z,
      set(nx, ny, nz) { this.x = nx; this.y = ny; this.z = nz; },
      lerp(target, t) {
        this.x += (target.x - this.x) * t;
        this.y += (target.y - this.y) * t;
        this.z += (target.z - this.z) * t;
        return this;
      },
    },
    lookAt: vi.fn(),
  };
}

function makeEntity(camera, strategyOverride) {
  const cameraRef   = new CameraRef(camera);
  const cameraState = new CameraState({ strategy: strategyOverride ?? CAMERA_STRATEGIES.STATIC });
  const components  = new Map([
    [CameraRef,   cameraRef],
    [CameraState, cameraState],
  ]);
  return {
    getComponent: (cls) => components.get(cls),
    _cameraState: cameraState,
  };
}

// Minimal archetype map stub
function makeArchetypeMap(entries = {}) {
  return new Map(Object.entries(entries).map(([name, style]) => [
    name, { cameraStyle: style }
  ]));
}

const MODES = { ARTIST: 0, MUSICIAN: 1 };

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('CameraChoreographySystem', () => {
  let eventBus;
  let system;

  beforeEach(() => {
    eventBus = new EventBus();
    system = new CameraChoreographySystem(
      makeWorld(),
      eventBus,
      makeStateStore(MODES.MUSICIAN),
      makeArchetypeMap({ organic_flow: 'slow_orbit', geometric_void: 'static' })
    );
  });

  afterEach(() => {
    system.dispose();
  });

  // -------------------------------------------------------------------------
  describe('initialisation', () => {
    it('requires CameraRef and CameraState components', () => {
      expect(CameraChoreographySystem.requiredComponents).toContain(CameraRef);
      expect(CameraChoreographySystem.requiredComponents).toContain(CameraState);
    });

    it('runs on client only', () => {
      expect(CameraChoreographySystem.runOn).toContain('client');
      expect(CameraChoreographySystem.runOn).not.toContain('server');
    });
  });

  // -------------------------------------------------------------------------
  describe('update() - mode gating', () => {
    it('sets orbitControlsEnabled = true in Artist Mode and does not move camera', () => {
      const artistSystem = new CameraChoreographySystem(
        makeWorld(), eventBus,
        makeStateStore(MODES.ARTIST),
        new Map()
      );

      const camera = makeCamera(0, 0, 0);
      const entity = makeEntity(camera, CAMERA_STRATEGIES.SLOW_ORBIT);
      artistSystem.entities.add(entity);

      artistSystem.update(1.0);

      expect(entity._cameraState.orbitControlsEnabled).toBe(true);
      // Camera position should be unchanged - orbit controls own it
      expect(camera.position.x).toBe(0);

      artistSystem.dispose();
    });

    it('sets orbitControlsEnabled = false in Musician Mode', () => {
      const camera = makeCamera();
      const entity = makeEntity(camera, CAMERA_STRATEGIES.STATIC);
      system.entities.add(entity);

      system.update(0.016);

      expect(entity._cameraState.orbitControlsEnabled).toBe(false);
    });
  });

  // -------------------------------------------------------------------------
  describe('update() - static strategy', () => {
    it('does not move the camera', () => {
      const camera = makeCamera(5, 3, 5);
      const entity = makeEntity(camera, CAMERA_STRATEGIES.STATIC);
      system.entities.add(entity);

      system.update(0.016);

      expect(camera.position.x).toBeCloseTo(5);
      expect(camera.position.y).toBeCloseTo(3);
      expect(camera.position.z).toBeCloseTo(5);
    });
  });

  // -------------------------------------------------------------------------
  describe('update() - slow_orbit strategy', () => {
    it('moves the camera in a circle around the origin', () => {
      const camera = makeCamera(0, 6, 0);
      const entity = makeEntity(camera, CAMERA_STRATEGIES.SLOW_ORBIT);
      system.entities.add(entity);

      // Several seconds worth of movement
      system.update(2.0);

      // Camera should have moved from origin - not zero
      const dist = Math.sqrt(camera.position.x ** 2 + camera.position.z ** 2);
      expect(dist).toBeGreaterThan(0);
    });

    it('accumulates the orbit angle over multiple frames', () => {
      const camera = makeCamera();
      const entity = makeEntity(camera, CAMERA_STRATEGIES.SLOW_ORBIT);
      system.entities.add(entity);

      system.update(1.0);
      const angle1 = entity._cameraState.orbitAngle;
      system.update(1.0);
      const angle2 = entity._cameraState.orbitAngle;

      expect(angle2).toBeGreaterThan(angle1);
    });

    it('calls camera.lookAt() each frame', () => {
      const camera = makeCamera();
      const entity = makeEntity(camera, CAMERA_STRATEGIES.SLOW_ORBIT);
      system.entities.add(entity);

      system.update(0.016);

      expect(camera.lookAt).toHaveBeenCalled();
    });
  });

  // -------------------------------------------------------------------------
  describe('update() - following strategy', () => {
    it('lerps camera position toward a target offset', () => {
      const camera = makeCamera(0, 0, 0);
      const entity = makeEntity(camera, CAMERA_STRATEGIES.FOLLOWING);
      system.entities.add(entity);

      system.update(10); // large dt -> reaches target

      // Camera should have moved from origin
      expect(camera.position.x).toBeGreaterThan(0);
      expect(camera.position.y).toBeGreaterThan(0);
    });

    it('calls camera.lookAt() each frame', () => {
      const camera = makeCamera();
      const entity = makeEntity(camera, CAMERA_STRATEGIES.FOLLOWING);
      system.entities.add(entity);

      system.update(0.016);

      expect(camera.lookAt).toHaveBeenCalled();
    });
  });

  // -------------------------------------------------------------------------
  describe('update() - focusing strategy', () => {
    it('lerps camera to a closer vantage point', () => {
      const camera = makeCamera(0, 0, 0);
      const entity = makeEntity(camera, CAMERA_STRATEGIES.FOCUSING);
      system.entities.add(entity);

      system.update(10);

      // Should be at a positive x/y position
      expect(camera.position.x).toBeGreaterThan(0);
    });

    it('calls camera.lookAt() each frame', () => {
      const camera = makeCamera();
      const entity = makeEntity(camera, CAMERA_STRATEGIES.FOCUSING);
      system.entities.add(entity);

      system.update(0.016);

      expect(camera.lookAt).toHaveBeenCalled();
    });
  });

  // -------------------------------------------------------------------------
  describe('scene:archetype:changed event', () => {
    it('adopts cameraStyle from the new archetype (instant change payload)', () => {
      const camera = makeCamera();
      const entity = makeEntity(camera, CAMERA_STRATEGIES.STATIC);
      system.entities.add(entity);

      eventBus.emit('scene:archetype:changed', { from: 'geometric_void', to: 'organic_flow' });

      expect(entity._cameraState.strategy).toBe('slow_orbit');
    });

    it('adopts cameraStyle from the new archetype (transition complete payload)', () => {
      const camera = makeCamera();
      const entity = makeEntity(camera, CAMERA_STRATEGIES.SLOW_ORBIT);
      system.entities.add(entity);

      eventBus.emit('scene:archetype:changed', { archetype: 'geometric_void' });

      expect(entity._cameraState.strategy).toBe('static');
    });

    it('does nothing for unknown archetypes', () => {
      const camera = makeCamera();
      const entity = makeEntity(camera, CAMERA_STRATEGIES.STATIC);
      system.entities.add(entity);

      expect(() => {
        eventBus.emit('scene:archetype:changed', { to: 'nonexistent' });
      }).not.toThrow();

      expect(entity._cameraState.strategy).toBe(CAMERA_STRATEGIES.STATIC);
    });

    it('does not re-log when strategy is already correct', () => {
      const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      const camera = makeCamera();
      const entity = makeEntity(camera, CAMERA_STRATEGIES.STATIC);
      system.entities.add(entity);

      // geometric_void maps to 'static', which is already the strategy
      eventBus.emit('scene:archetype:changed', { to: 'geometric_void' });

      expect(consoleSpy).not.toHaveBeenCalledWith(
        expect.stringContaining('[CameraChoreography]')
      );
      consoleSpy.mockRestore();
    });
  });

  // -------------------------------------------------------------------------
  describe('dispose()', () => {
    it('nulls eventBus, stateStore, and archetypeMap', () => {
      system.dispose();
      expect(system.eventBus).toBeNull();
      expect(system.stateStore).toBeNull();
      expect(system.archetypeMap).toBeNull();
    });

    it('stops responding to archetype change events after disposal', () => {
      const camera = makeCamera();
      const entity = makeEntity(camera, CAMERA_STRATEGIES.STATIC);
      system.entities.add(entity);

      system.dispose();

      eventBus.emit('scene:archetype:changed', { to: 'organic_flow' });

      // Strategy should remain unchanged after disposal
      expect(entity._cameraState.strategy).toBe(CAMERA_STRATEGIES.STATIC);
    });

    it('calling dispose() twice does not throw', () => {
      expect(() => {
        system.dispose();
        system.dispose();
      }).not.toThrow();
    });
  });
});
