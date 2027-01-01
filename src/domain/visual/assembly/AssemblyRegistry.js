import { AssemblyBlueprint } from './AssemblyBlueprint.js';
import { AssemblyInstance } from './AssemblyInstance.js';
import { findFreeSpot } from './freeSpot.js';

const DEFAULT_SPACING = 12;

let instanceCounter = 0;
function generateInstanceId() {
  return `assembly_${Date.now()}_${instanceCounter++}`;
}

/**
 * Repository + factory for assembly blueprints and live instances.
 * Analogous to ObjectLibrary, but also tracks runtime AssemblyInstances
 * since - unlike library objects - instances are stateful and looked up
 * frequently by owner/blueprint during rule execution.
 */
export class AssemblyRegistry {
  constructor() {
    this.blueprints = new Map(); // blueprintId -> AssemblyBlueprint
    this.instances = new Map();  // instanceId -> AssemblyInstance
  }

  /**
   * @param {Object[]} definitions
   * @returns {number} Number loaded
   */
  loadBlueprints(definitions) {
    let loaded = 0;
    definitions.forEach(def => {
      if (!def.id) {
        console.error('[AssemblyRegistry] Blueprint missing id, skipping:', def);
        return;
      }
      const blueprint = new AssemblyBlueprint(def);
      const unknown = blueprint.unknownStartSlots();
      if (unknown.length > 0) {
        console.error(
          `[AssemblyRegistry] Blueprint "${def.id}" will never start moving: startsWhen has unknown slots`, unknown
        );
      }
      this.blueprints.set(def.id, blueprint);
      loaded++;
    });
    console.log(`[AssemblyRegistry] Loaded ${loaded}/${definitions.length} blueprints`);
    return loaded;
  }

  getBlueprint(blueprintId) {
    return this.blueprints.get(blueprintId) || null;
  }

  /**
   * Find an existing growing/complete instance for an owner+blueprint pair,
   * or create a new one. Mirrors the "one live thing per ownerId" convention
   * used by ObjectOwnership elsewhere.
   * @param {string} blueprintId
   * @param {Object} [opts]
   * @param {string} [opts.ownerId]
   * @param {{x:number,y:number,z:number}} [opts.origin] - Exactly where to build a new one
   * @param {{x:number,y:number,z:number}} [opts.near] - Without an origin, build it in the
   *   closest free spot to this
   * @param {number} [opts.spacing] - How far that has to be from other assemblies' origins
   * @returns {AssemblyInstance}
   */
  getOrCreateInstance(blueprintId, {
    ownerId = null, origin = null, near = { x: 0, y: 0, z: 0 }, spacing = DEFAULT_SPACING
  } = {}) {
    if (ownerId) {
      const existing = this.findInstances({ ownerId, blueprintId })[0];
      if (existing) return existing;
    }

    // Retired ones count as being in the way: they're still there, fading out.
    const taken = Array.from(this.instances.values(), instance => instance.origin);
    const instance = new AssemblyInstance(generateInstanceId(), blueprintId, {
      ownerId,
      origin: origin ?? findFreeSpot(near, taken, spacing)
    });
    this.instances.set(instance.id, instance);
    return instance;
  }

  getInstance(instanceId) {
    return this.instances.get(instanceId) || null;
  }

  removeInstance(instanceId) {
    return this.instances.delete(instanceId);
  }

  /**
   * Resolve target AssemblyInstances from command-style params, matching
   * the ownerId / explicit-IDs precedence used by modify_object and
   * remove_object.
   * @param {Object} criteria
   * @param {string} [criteria.ownerId]
   * @param {string} [criteria.blueprintId]
   * @param {string[]} [criteria.assemblyInstanceIds]
   * @returns {AssemblyInstance[]}
   */
  findInstances({ ownerId, blueprintId, assemblyInstanceIds } = {}) {
    if (assemblyInstanceIds && assemblyInstanceIds.length > 0) {
      return assemblyInstanceIds.map(id => this.instances.get(id)).filter(Boolean);
    }

    if (!ownerId && !blueprintId) return [];

    return Array.from(this.instances.values()).filter(instance =>
      !instance.isRetired &&
      (!ownerId || instance.ownerId === ownerId) &&
      (!blueprintId || instance.blueprintId === blueprintId)
    );
  }

  /**
   * The assemblies a rule's target describes (see rules/target.js).
   * @param {{ blueprint?: string, owner?: string }} target
   * @returns {AssemblyInstance[]}
   */
  findTargets(target) {
    // A setting that's there but came out empty matches nothing, not everything.
    const matches = (setting, value) => !(setting in target) || target[setting] === value;

    return Array.from(this.instances.values()).filter(instance =>
      !instance.isRetired &&
      matches('blueprint', instance.blueprintId) &&
      matches('owner', instance.ownerId)
    );
  }
}
