/**
 * Static definition of a composable multi-part object - the
 * assembly-domain equivalent of SceneArchetype.
 *
 * A blueprint is a graph of named slots. Each slot declares which
 * ObjectLibrary tags are acceptable fillers, which other slot(s) must
 * already be filled before it can be, and (for non-root slots) how the
 * new part attaches via semantic snap-point roles.
 *
 * `scale` (default 1) resizes the whole assembly. It multiplies each part's
 * own scale, so parts keep their sizes relative to each other.
 *
 * `defaultBehaviour` moves the assembly as one, as it does for a single object
 * in the ObjectLibrary: { type, params }, with the types in behaviour.js. It
 * turns about the origin of its first part. Two more settings decide when:
 *  - startsWhen: ids of the slots that must be filled for it to run. It stops
 *    again if one is emptied. Default: every slot. [] means from the start.
 *  - rampSeconds: how long it takes to get going, and to stop (default 2)
 *
 * Each slot declares:
 *  - acceptsTags: ObjectLibrary tags a filler object must match
 *  - dependsOn: slot ids that must already be filled first
 *  - attachTo / attachSnapRole: which already-placed slot's snap point
 *    (by semantic role) this slot attaches to (null/omitted for roots)
 *  - ownSnapRole: which of this slot's own snap points aligns to that
 *    attachment point
 *  - params: for procedural parts, numbers or [min, max] ranges to use
 *    instead of those in the part's ObjectLibrary entry
 *
 * Roles belong to the parts: each ObjectLibrary entry gives them to its own
 * `snapPoints`, so any part offering the roles a slot needs can fill it.
 */
const DEFAULT_RAMP_SECONDS = 2;

export class AssemblyBlueprint {
  constructor(definition) {
    this.id = definition.id;
    this.name = definition.name || definition.id;
    this.scale = definition.scale ?? 1;
    this.slots = (definition.slots || []).map(slot => ({
      id: slot.id,
      acceptsTags: slot.acceptsTags || [],
      dependsOn: slot.dependsOn || [],
      attachTo: slot.attachTo || null,
      attachSnapRole: slot.attachSnapRole || null,
      ownSnapRole: slot.ownSnapRole || null,
      params: slot.params ?? {}
    }));
    this.defaultBehaviour = definition.defaultBehaviour
      ? {
          startsWhen: this.slots.map(slot => slot.id),
          rampSeconds: DEFAULT_RAMP_SECONDS,
          ...definition.defaultBehaviour
        }
      : null;
  }

  /** Slots the behaviour waits for that don't exist, so could never be filled. */
  unknownStartSlots() {
    return (this.defaultBehaviour?.startsWhen ?? []).filter(slotId => !this.getSlot(slotId));
  }

  getRootSlots() {
    return this.slots.filter(s => !s.attachTo);
  }

  /**
   * Snap point roles a part must offer to fill a slot: its own attachment
   * point, plus one for every slot that attaches to it. A role is listed as
   * many times as it's needed.
   * @returns {string[]}
   */
  rolesNeededBy(slot) {
    const attached = this.slots.filter(s => s.attachTo === slot.id).map(s => s.attachSnapRole);
    return slot.attachTo ? [slot.ownSnapRole, ...attached] : attached;
  }

  /**
   * Whether an ObjectLibrary entry can fill a slot: it has an accepted tag
   * and enough snap points of every role needed.
   */
  accepts(slot, objectMetadata) {
    if (!slot.acceptsTags.some(tag => objectMetadata.tags.includes(tag))) return false;

    const offered = (objectMetadata.snapPoints ?? []).map(snapPoint => snapPoint.role);
    return this.rolesNeededBy(slot).every(role => {
      const index = role ? offered.indexOf(role) : -1;
      if (index === -1) return false;
      offered.splice(index, 1);
      return true;
    });
  }

  getSlot(slotId) {
    return this.slots.find(s => s.id === slotId) || null;
  }
}
