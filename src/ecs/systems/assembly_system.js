import { System } from "../core/system.js";
import { AssemblyMembership } from "../components/assembly_membership.js";

/**
 * Thin ECS adapter for the Assembly domain layer. Growth is executed by
 * ProceduralGenerationSystem via grow_assembly; this system only keeps
 * AssemblyInstance.filledSlots in sync when a member entity leaves the
 * world, removes the assembly's root entity after its last part, and
 * notifies other systems via events.
 */
class AssemblySystem extends System {
  constructor(world, eventBus, assemblyRegistry) {
    super(world);
    this.eventBus = eventBus;
    this.assemblyRegistry = assemblyRegistry;
  }

  static get requiredComponents() {
    return [AssemblyMembership];
  }

  static get runOn() {
    return ['client', 'server'];
  }

  onEntityRemoved(entity) {
    const membership = entity.getComponent(AssemblyMembership);
    if (!membership) return;

    const instance = this.assemblyRegistry.getInstance(membership.assemblyInstanceId);
    if (!instance) return;

    instance.vacateSlot(membership.slotId);
    this.eventBus.emit('assembly:slot:vacated', {
      assemblyInstanceId: instance.id,
      slotId: membership.slotId,
      entityId: entity.id
    });

    if (instance.isEmpty()) this.removeRoot(instance);
  }

  removeRoot(instance) {
    const root = Array.from(this.world.entities).find(e => e.id === instance.rootEntityId);
    instance.rootEntityId = null;
    if (root) this.world.removeEntity(root);
  }

  dispose() {
    this.eventBus = null;
    this.assemblyRegistry = null;
    super.dispose();
  }
}

export { AssemblySystem };
