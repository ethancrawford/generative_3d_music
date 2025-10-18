import { Transform } from "../../src/ecs/components/transform.js";
import { PrimitiveType } from "../../src/ecs/components/primitive_type.js";
import { OSCEmitter } from "../../src/ecs/components/osc_emitter.js";
import { Snappable } from "../../src/ecs/components/snappable.js";
import { Lifecycle } from "../../src/ecs/components/lifecycle.js";
import { SceneAssignment } from "../../src/ecs/components/scene_assignment.js";

/**
 * SimulationState - Manages serialization/deserialization of world state
 * Used for network sync and potentially save/load functionality
 */
class SimulationState {
  constructor() {
    this.version = "1.0.0";
  }

  /**
   * Serialize world state to JSON-safe object
   */
  serialize(world) {
    return {
      version: this.version,
      timestamp: Date.now(),
      metadata: {
        entityCount: world.countPrimitives(),
        isRunning: world.isRunning
      },
      entities: this.serializeEntities(world),
      // Future: rules, connections, assemblies
    };
  }

  serializeEntities(world) {
    const entities = [];

    for (const entity of world.entities) {
      const serialized = this.serializeEntity(entity);
      if (serialized) {
        entities.push(serialized);
      }
    }

    return entities;
  }

  serializeEntity(entity) {
    // Only serialize entities with PrimitiveType (actual game objects)
    const primitiveType = entity.getComponent(PrimitiveType);
    if (!primitiveType) return null;

    const transform = entity.getComponent(Transform);
    const oscEmitter = entity.getComponent(OSCEmitter);
    const snappable = entity.getComponent(Snappable);
    const lifecycle = entity.getComponent(Lifecycle);
    const sceneAssignment = entity.getComponent(SceneAssignment);

    return {
      id: entity.id,
      isAuthoritative: entity.isAuthoritative,

      // Component data
      type: primitiveType.type,

      position: transform ? {
        x: transform.position.x,
        y: transform.position.y,
        z: transform.position.z
      } : { x: 0, y: 0, z: 0 },

      rotation: transform ? {
        x: transform.rotation.x,
        y: transform.rotation.y,
        z: transform.rotation.z
      } : { x: 0, y: 0, z: 0 },

      scale: transform ? {
        x: transform.scale.x,
        y: transform.scale.y,
        z: transform.scale.z
      } : { x: 1, y: 1, z: 1 },

      osc: oscEmitter ? {
        address: oscEmitter.address,
        params: { ...oscEmitter.params },
        enabled: oscEmitter.enabled,
        running: oscEmitter.running
      } : null,

      lifecycle: lifecycle ? {
        age: lifecycle.age,
        maxAge: lifecycle.maxAge
      } : null,

      scenes: sceneAssignment ? [...sceneAssignment.sceneIds] : [],

      // Snapping info (IDs only, actual snap points are child entities)
      snapPointIds: snappable ? [...snappable.snapPointEntityIds] : []
    };
  }

  /**
   * Deserialize and apply state to world
   * Used when client connects to get initial state
   */
  deserialize(world, stateData) {
    if (stateData.version !== this.version) {
      console.warn(`State version mismatch: ${stateData.version} vs ${this.version}`);
    }

    // Clear existing primitive entities
    const entitiesToRemove = Array.from(world.entities).filter(e =>
      e.hasComponent(PrimitiveType)
    );

    entitiesToRemove.forEach(e => world.removeEntity(e));

    // Recreate entities from state
    stateData.entities.forEach(entityData => {
      this.deserializeEntity(world, entityData);
    });

    return world;
  }

  deserializeEntity(world, entityData) {
    // Create entity through normal factory
    const entity = world.createObject({
      type: entityData.type,
      args: {
        position: entityData.position
      }
    });

    // Apply additional state
    const transform = entity.getComponent(Transform);
    if (transform && entityData.rotation) {
      transform.rotation = { ...entityData.rotation };
    }
    if (transform && entityData.scale) {
      transform.scale = { ...entityData.scale };
    }

    // Update OSC emitter state
    const oscEmitter = entity.getComponent(OSCEmitter);
    if (oscEmitter && entityData.osc) {
      oscEmitter.enabled = entityData.osc.enabled;
      oscEmitter.running = entityData.osc.running;
      oscEmitter.params = { ...entityData.osc.params };
    }

    // Update lifecycle
    const lifecycle = entity.getComponent(Lifecycle);
    if (lifecycle && entityData.lifecycle) {
      lifecycle.age = entityData.lifecycle.age;
    }

    return entity;
  }

  /**
   * Create a delta update (only changed entities)
   * For efficient network updates
   */
  createDelta(previousState, currentState) {
    const delta = {
      version: this.version,
      timestamp: currentState.timestamp,
      created: [],
      updated: [],
      deleted: []
    };

    const prevIds = new Set(previousState.entities.map(e => e.id));
    const currIds = new Set(currentState.entities.map(e => e.id));

    // Find created entities
    currentState.entities.forEach(entity => {
      if (!prevIds.has(entity.id)) {
        delta.created.push(entity);
      }
    });

    // Find deleted entities
    previousState.entities.forEach(entity => {
      if (!currIds.has(entity.id)) {
        delta.deleted.push(entity.id);
      }
    });

    // Find updated entities (position/rotation changed significantly)
    currentState.entities.forEach(currEntity => {
      if (!prevIds.has(currEntity.id)) return; // Already in created

      const prevEntity = previousState.entities.find(e => e.id === currEntity.id);
      if (this.hasSignificantChange(prevEntity, currEntity)) {
        delta.updated.push(currEntity);
      }
    });

    return delta;
  }

  hasSignificantChange(prev, curr, threshold = 0.01) {
    // Check if position/rotation changed beyond threshold
    const posChanged =
      Math.abs(prev.position.x - curr.position.x) > threshold ||
      Math.abs(prev.position.y - curr.position.y) > threshold ||
      Math.abs(prev.position.z - curr.position.z) > threshold;

    const rotChanged =
      Math.abs(prev.rotation.x - curr.rotation.x) > threshold ||
      Math.abs(prev.rotation.y - curr.rotation.y) > threshold ||
      Math.abs(prev.rotation.z - curr.rotation.z) > threshold;

    return posChanged || rotChanged;
  }
}

export { SimulationState };
