/**
 * Runtime state for one growing/complete assembly.
 * Analogous to SceneState, but scoped to a single composite object.
 */
export class AssemblyInstance {
  /**
   * @param {string} id
   * @param {string} blueprintId
   * @param {Object} [opts]
   * @param {string} [opts.ownerId] - Musical element that owns this assembly (mirrors ObjectOwnership)
   * @param {{x:number,y:number,z:number}} [opts.origin] - Where in the world it's built
   */
  constructor(id, blueprintId, { ownerId = null, origin = { x: 0, y: 0, z: 0 } } = {}) {
    this.id = id;
    this.blueprintId = blueprintId;
    this.ownerId = ownerId;
    this.origin = origin;
    this.seed = null // decides its random choices; set when its first part is placed
    this.rootEntityId = null // what the parts are attached to, so it moves them all. Null while there are none
    this.filledSlots = new Map(); // slotId -> entityId
    this.status = 'growing'; // 'growing' | 'complete'
    this.isRetired = false; // see retire()
  }

  /**
   * Its parts are all on their way out, so it mustn't be given any more, and
   * its owner can start another one.
   */
  retire() {
    this.isRetired = true;
  }

  isSlotFilled(slotId) {
    return this.filledSlots.has(slotId);
  }

  fillSlot(slotId, entityId) {
    this.filledSlots.set(slotId, entityId);
  }

  vacateSlot(slotId) {
    this.filledSlots.delete(slotId);
    if (this.status === 'complete') {
      this.status = 'growing';
    }
  }

  isEmpty() {
    return this.filledSlots.size === 0;
  }

  entityIdForSlot(slotId) {
    return this.filledSlots.get(slotId) ?? null;
  }

  /**
   * Find the next fillable slot: unfilled, with every dependency already
   * filled. v1 resolver - deterministic, first match in blueprint order.
   * This is the seam a WFC-based resolver replaces later.
   * @param {AssemblyBlueprint} blueprint
   * @returns {Object|null}
   */
  nextFillableSlot(blueprint) {
    for (const slot of blueprint.slots) {
      if (this.isSlotFilled(slot.id)) continue;
      if (slot.dependsOn.every(depId => this.isSlotFilled(depId))) return slot;
    }
    return null;
  }

  /** Whether the parts the blueprint's behaviour depends on are all in place. */
  shouldRun(blueprint) {
    return blueprint.defaultBehaviour?.startsWhen.every(slotId => this.isSlotFilled(slotId)) ?? false;
  }

  isComplete(blueprint) {
    return blueprint.slots.every(slot => this.isSlotFilled(slot.id));
  }

  getSummary() {
    return {
      id: this.id,
      blueprintId: this.blueprintId,
      ownerId: this.ownerId,
      status: this.status,
      seed: this.seed,
      filledSlots: Object.fromEntries(this.filledSlots)
    };
  }
}
