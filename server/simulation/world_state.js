import { worldTransformOf } from "../../src/ecs/utils/world_transform.js";
import { config } from '../../config/default.js';
import { PrimitiveType } from "../../src/ecs/components/primitive_type.js";
import { Transform } from "../../src/ecs/components/transform.js";
import { OSCEmitter } from "../../src/ecs/components/osc_emitter.js";
import { StateDelta } from "./state_delta.js";


/**
 * WorldState - Domain entity representing a snapshot of the simulation world
 * Contains all the information needed to reconstruct or synchronize the world
 */
class WorldState {
  constructor(timestamp, entities) {
    this.timestamp = timestamp;
    this.entities = new Map(entities); // entityId -> serialized entity data
    this.entityIds = new Set(this.entities.keys());
  }

  /**
   * Capture the current state of a world
   * Factory method to create a WorldState from a CoreWorld instance
   */
  static capture(world) {
    const timestamp = Date.now();
    const entities = new Map();

    for (const entity of world.entities) {
      // Only capture entities with primitive types (actual game objects)
      if (!entity.hasComponent(PrimitiveType)) continue;

      const serialized = WorldState.serializeEntity(entity);
      entities.set(entity.id, serialized);
    }

    return new WorldState(timestamp, entities);
  }

  /**
   * Serialize a single entity to a plain object
   */
  static serializeEntity(entity) {
    const transform = entity.hasComponent(Transform) ? worldTransformOf(entity) : null;
    const primitiveType = entity.getComponent(PrimitiveType);
    const oscEmitter = entity.getComponent(OSCEmitter);

    return {
      id: entity.id,
      type: primitiveType?.type,
      position: transform ? { ...transform.position } : { x: 0, y: 0, z: 0 },
      rotation: transform ? { ...transform.rotation } : { x: 0, y: 0, z: 0 },
      scale: transform ? { ...transform.scale } : { x: 1, y: 1, z: 1 },
      oscAddress: oscEmitter?.address,
      oscParams: oscEmitter?.params ? { ...oscEmitter.params } : {}
    };
  }

  /**
   * Compute the delta (changes) between this state and another state
   * Returns a StateDelta representing what changed
   */
  computeDelta(previousState) {
    const created = [];
    const updated = [];
    const deleted = [];

    // Find created entities (in current but not in previous)
    for (const [id, entityData] of this.entities) {
      if (!previousState.entityIds.has(id)) {
        created.push(entityData);
      }
    }

    // Find deleted entities (in previous but not in current)
    for (const id of previousState.entityIds) {
      if (!this.entityIds.has(id)) {
        deleted.push(id);
      }
    }

    // Find updated entities (in both, but different)
    for (const [id, currentData] of this.entities) {
      const previousData = previousState.entities.get(id);

      if (previousData && this.hasEntityChanged(previousData, currentData)) {
        updated.push(currentData);
      }
    }

    return new StateDelta(created, updated, deleted);
  }

  /**
   * Check if an entity has changed significantly between two states
   */
  hasEntityChanged(previous, current, threshold = 0.01) {
    const delta = threshold || config.world.deltaThreshold;
    // Position changed
    const posChanged =
      Math.abs(previous.position.x - current.position.x) > delta ||
      Math.abs(previous.position.y - current.position.y) > delta ||
      Math.abs(previous.position.z - current.position.z) > delta;

    // Rotation changed
    const rotChanged =
      Math.abs(previous.rotation.x - current.rotation.x) > delta ||
      Math.abs(previous.rotation.y - current.rotation.y) > delta ||
      Math.abs(previous.rotation.z - current.rotation.z) > delta;

    return posChanged || rotChanged;
  }

  /**
   * Get a serializable representation for network transmission or persistence
   */
  toJSON() {
    return {
      timestamp: this.timestamp,
      entityCount: this.entities.size,
      entities: Array.from(this.entities.values())
    };
  }

  /**
   * Reconstruct a WorldState from JSON
   */
  static fromJSON(json) {
    const entities = new Map(
      json.entities.map(entity => [entity.id, entity])
    );
    return new WorldState(json.timestamp, entities);
  }
}

export { WorldState };
