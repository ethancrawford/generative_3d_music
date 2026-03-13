/**
 * Integration test: music metadata event ? rules engine ? ProceduralGenerationSystem
 * ? Behaviour.modulation / material.color
 *
 * This test wires up the real EventBus, RulesEngine, RuleEvaluator, RuleLibrary,
 * and ProceduralGenerationSystem against a minimal world stub, then fires a
 * metadata event and asserts on the resulting component state.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { EventBus } from '../event_bus.js';
import { RulesEngine } from '../domain/rules/RulesEngine.js';
import { ProceduralGenerationSystem } from '../ecs/systems/procedural_generation_system.js';
import { Behaviour } from '../ecs/components/behaviour.js';
import { ObjectOwnership } from '../ecs/components/object_ownership.js';
import { ThreeMesh } from '../ecs/components/three_mesh.js';

// -- helpers -------------------------------------------------------------------

function makeColor() {
  let val = '#ffffff';
  return { set: vi.fn((v) => { val = v; }), get: () => val };
}

function makeEntity(ownerId) {
  const components = new Map();
  const b  = new Behaviour('slow_rotate', { axis: 'y', speed: 0.4 });
  const tm = new ThreeMesh();
  tm.mesh  = { material: { color: makeColor(), transparent: false, opacity: 1.0 } };

  components.set(ObjectOwnership, new ObjectOwnership(ownerId, 'loop'));
  components.set(Behaviour,       b);
  components.set(ThreeMesh,       tm);

  return {
    id: 'entity_' + ownerId,
    getComponent: (cls) => components.get(cls),
    hasComponent:  (cls) => components.has(cls),
  };
}

function makeWorld(entities) {
  return {
    entities: new Set(entities),
    eventBus: null, // set after construction
    createObject: vi.fn(),
    removeEntity: vi.fn(),
  };
}

// -- tests ---------------------------------------------------------------------

describe('modify_object integration: metadata ? Behaviour.modulation', () => {
  let eventBus, world, system, rulesEngine, entity;

  beforeEach(() => {
    entity   = makeEntity('loop_1');
    eventBus = new EventBus();
    world    = makeWorld([entity]);
    world.eventBus = eventBus;

    const objectLibrary = { getObject: () => null };
    system = new ProceduralGenerationSystem(world, eventBus, objectLibrary);

    rulesEngine = new RulesEngine(eventBus);

    // Register only the rules we want to exercise
    rulesEngine.loadRules([
      {
        id: 'test_high_energy_speed_up',
        name: 'Test: High Energy Speed Up',
        enabled: true,
        trigger: { level: 'macro', type: 'narrative_change' },
        conditions: [{ property: 'energy', operator: 'greater_than_or_equals', value: 0.7 }],
        actions: [{
          type: 'modify_object',
          params: { ownerId: '{metadata.id}', property: 'behaviour', value: { speed: 1.8 } }
        }]
      },
      {
        id: 'test_low_energy_revert',
        name: 'Test: Low Energy Revert',
        enabled: true,
        trigger: { level: 'macro', type: 'narrative_change' },
        conditions: [{ property: 'energy', operator: 'less_than', value: 0.3 }],
        actions: [{
          type: 'modify_object',
          params: { ownerId: '{metadata.id}', property: 'behaviour', value: null }
        }]
      },
      {
        id: 'test_harmonic_shift_minor_cool',
        name: 'Test: Minor Harmonic Cool Colour',
        enabled: true,
        trigger: { level: 'meso', type: 'harmonic_shift' },
        conditions: [{ property: 'quality', operator: 'equals', value: 'minor' }],
        actions: [{
          type: 'modify_object',
          params: { ownerId: '{metadata.id}', property: 'color', value: '#5566cc' }
        }]
      }
    ]);
  });

  afterEach(() => {
    system.dispose();
    rulesEngine.dispose();
  });

  it('sets Behaviour.modulation when high-energy narrative_change fires', () => {
    eventBus.emit('music:metadata', {
      level: 'MACRO',
      type: 'narrative_change',
      data: { id: 'loop_1', energy: 0.85, tension: 0.4 }
    });

    expect(entity.getComponent(Behaviour).modulation).toEqual({ speed: 1.8 });
  });

  it('clears Behaviour.modulation when low-energy narrative_change fires', () => {
    // First set a modulation
    entity.getComponent(Behaviour).modulation = { speed: 1.8 };

    eventBus.emit('music:metadata', {
      level: 'MACRO',
      type: 'narrative_change',
      data: { id: 'loop_1', energy: 0.2, tension: 0.1 }
    });

    expect(entity.getComponent(Behaviour).modulation).toBeNull();
  });

  it('sets material colour on a minor harmonic_shift', () => {
    eventBus.emit('music:metadata', {
      level: 'MESO',
      type: 'harmonic_shift',
      data: { id: 'loop_1', quality: 'minor', tension: 0.6 }
    });

    const mat = entity.getComponent(ThreeMesh).mesh.material;
    expect(mat.color.set).toHaveBeenCalledWith('#5566cc');
  });

  it('does not modulate when energy is in the mid range (no matching rule)', () => {
    eventBus.emit('music:metadata', {
      level: 'MACRO',
      type: 'narrative_change',
      data: { id: 'loop_1', energy: 0.5, tension: 0.5 }
    });

    expect(entity.getComponent(Behaviour).modulation).toBeNull();
  });

  it('does not affect unrelated entities', () => {
    const other = makeEntity('loop_2');
    world.entities.add(other);

    eventBus.emit('music:metadata', {
      level: 'MACRO',
      type: 'narrative_change',
      data: { id: 'loop_1', energy: 0.9, tension: 0.3 }
    });

    expect(other.getComponent(Behaviour).modulation).toBeNull();
  });
});
