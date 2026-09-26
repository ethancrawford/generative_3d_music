/**
 * Static definition of a composable multi-part object - the
 * assembly-domain equivalent of SceneArchetype.
 *
 * A blueprint is a graph of named slots. Each slot declares which
 * ObjectLibrary tags are acceptable fillers, which other slot(s) must
 * already be filled before it can be, and (for non-root slots) how the
 * new part attaches via semantic snap-point roles.
 *
 * Each slot declares:
 *  - acceptsTags: ObjectLibrary tags a filler object must match
 *  - dependsOn: slot ids that must already be filled first
 *  - attachTo / attachSnapRole: which already-placed slot's snap point
 *    (by semantic role) this slot attaches to (null/omitted for roots)
 *  - ownSnapRole: which of this slot's own snap points aligns to that
 *    attachment point
 *  - snapRoles: { roleName: snapPointIndex } - assigns semantic roles
 *    onto whichever object fills this slot, by index into that object's
 *    snap-point creation order (see cubeSnapPointDefinitions() etc.)
 */
export class AssemblyBlueprint {
  constructor(definition) {
    this.id = definition.id;
    this.name = definition.name || definition.id;
    this.slots = (definition.slots || []).map(slot => ({
      id: slot.id,
      acceptsTags: slot.acceptsTags || [],
      dependsOn: slot.dependsOn || [],
      attachTo: slot.attachTo || null,
      attachSnapRole: slot.attachSnapRole || null,
      ownSnapRole: slot.ownSnapRole || null,
      snapRoles: slot.snapRoles || {}
    }));
  }

  getRootSlots() {
    return this.slots.filter(s => !s.attachTo);
  }

  getSlot(slotId) {
    return this.slots.find(s => s.id === slotId) || null;
  }
}
