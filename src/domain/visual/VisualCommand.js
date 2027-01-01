/**
 * Base class for visual commands
 * These are high-level instructions that will later be translated to ECS operations
 */
export class VisualCommand {
  /**
   * @param {string} type - Command type
   * @param {Object} params - Command parameters
   */
  constructor(type, params = {}) {
    this.type = type;
    this.params = params;
    this.timestamp = performance.now();
  }
}

/**
 * Command: Add object(s) to the scene
 */
export class AddObjectCommand extends VisualCommand {
  /**
   * @param {Object} params
   * @param {string} params.objectType - Type of object to add
   * @param {number} [params.quantity] - How many to add (default: 1)
   * @param {string} [params.placement] - Placement algorithm to use
   * @param {Object} [params.region] - Where to place objects
   * @param {string} [params.ownerId] - ID of the musical element that owns this object
   * @param {string} [params.persistence] - 'loop', 'section', or 'performance'
   */
  static create({ objectType, quantity = 1, placement = 'scatter', region = null, ownerId = null, persistence = 'section' }) {
    return new VisualCommand('add_object', {
      objectType,
      quantity,
      placement,
      region,
      ownerId,
      persistence
    });
  }
}

/**
 * Command: Remove object(s) from the scene
 */
export class RemoveObjectCommand extends VisualCommand {
  /**
   * @param {Object} params
   * @param {string} [params.ownerId] - Remove objects owned by this ID
   * @param {string[]} [params.objectIds] - Specific object IDs to remove
   * @param {string} params.despawnStrategy - How to remove ('immediate', 'gradual')
   * @param {number} [params.duration] - Duration for gradual despawn
   */
  static create({ ownerId = null, objectIds = null, despawnStrategy = 'gradual', duration = 3.0 }) {
    return new VisualCommand('remove_object', {
      ownerId,
      objectIds,
      despawnStrategy,
      duration
    });
  }
}

/**
 * Command: Modify scene-wide properties
 */
export class ModifySceneCommand extends VisualCommand {
  /**
   * @param {Object} params
   * @param {string} params.property - What to modify ('palette', 'lighting', 'fog')
   * @param {*} params.value - New value
   * @param {number} [params.transitionDuration] - Transition time in seconds
   */
  static create({ property, value, transitionDuration = 0 }) {
    return new VisualCommand('modify_scene', {
      property,
      value,
      transitionDuration
    });
  }
}

/**
 * Command: Change the active scene archetype
 */
export class ChangeArchetypeCommand extends VisualCommand {
  /**
   * @param {Object} params
   * @param {string} params.archetype - New archetype name
   * @param {number} params.blendDuration - Transition duration in seconds
   */
  static create({ archetype, blendDuration = 8.0 }) {
    return new VisualCommand('change_archetype', {
      archetype,
      blendDuration
    });
  }
}

/**
 * Command: Modify camera behavior
 */
export class ModifyCameraCommand extends VisualCommand {
  /**
   * @param {Object} params
   * @param {string} params.action - 'focus', 'orbit', 'zoom'
   * @param {*} params.target - Target for the action
   * @param {number} [params.duration] - Duration in seconds
   */
  static create({ action, target, duration = 2.0 }) {
    return new VisualCommand('modify_camera', {
      action,
      target,
      duration
    });
  }
}

/**
 * Command: Modify existing object properties
 */
export class ModifyObjectCommand extends VisualCommand {
  /**
   * @param {Object} params
   * @param {string} [params.ownerId] - Modify objects owned by this ID
   * @param {string[]} [params.objectIds] - Specific object IDs to modify
   * @param {Object} [params.target] - Modify what this describes (see rules/target.js)
   * @param {string} params.property - Property to modify ('color', 'scale', 'animation')
   * @param {*} params.value - New value
   * @param {number} [params.duration] - Transition duration
   */
  static create({ ownerId = null, objectIds = null, target = null, property, value, duration = 0 }) {
    return new VisualCommand('modify_object', {
      ownerId,
      objectIds,
      target,
      property,
      value,
      duration
    });
  }
}

export class GrowAssemblyCommand extends VisualCommand {
  /**
   * @param {Object} params
   * @param {string} [params.blueprintId] - Needed unless there's a target
   * @param {string} [params.ownerId]
   * @param {Object} [params.target] - Grow the unfinished assemblies this describes (see
   *   rules/target.js), rather than one in particular. Never starts a new one.
   * @param {string[]} [params.assemblyInstanceIds]
   * @param {number} [params.count] - How many slots to fill (default 1)
   * @param {string} [params.mode] - 'step' (default) or 'complete'
   * @param {Object} [params.origin] - Exactly where to build a new one
   * @param {Object} [params.near] - Without an origin, build it in the closest free spot to this
   * @param {number} [params.seed] - Use this rather than one derived from the performance's
   *   seed. Only has an effect when the assembly has no parts yet.
   */
  static create ({
    blueprintId,
    ownerId = null,
    target = null,
    assemblyInstanceIds = null,
    count = 1,
    mode = "step",
    origin = null,
    near = { x: 0, y: 0, z: 0 },
    seed = null
  }) {
    return new VisualCommand("grow_assembly", {
      blueprintId, ownerId, target, assemblyInstanceIds, count, mode, origin, near, seed
    })
  }
}
