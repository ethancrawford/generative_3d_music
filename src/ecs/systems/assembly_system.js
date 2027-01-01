import { System } from "../core/system.js";
import { AssemblyMembership } from "../components/assembly_membership.js";
import { Behaviour } from "../components/behaviour.js";

/**
 * Thin ECS adapter for the Assembly domain layer. Growth is executed by
 * ProceduralGenerationSystem via grow_assembly; this system only keeps
 * AssemblyInstance.filledSlots in sync when a member entity leaves the
 * world, starts and stops the assembly's behaviour as its parts come and
 * go, removes the assembly and its root entity after its last part, and
 * notifies other systems via events.
 */
class AssemblySystem extends System {
  constructor(world, eventBus, assemblyRegistry) {
    super(world);
    this.eventBus = eventBus;
    this.assemblyRegistry = assemblyRegistry;

    this.registerSubscription(
      eventBus.subscribe('assembly:part:added', ({ assemblyInstanceId }) => {
        this.updateRunning(assemblyRegistry.getInstance(assemblyInstanceId));
      })
    );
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

    if (instance.isEmpty()) {
      this.removeRoot(instance);
      this.assemblyRegistry.removeInstance(instance.id);
    } else {
      this.updateRunning(instance);
    }
  }

  /** Run the assembly's behaviour if the parts it depends on are in place, or else stop it. */
  updateRunning(instance) {
    const behaviour = this.findRoot(instance)?.getComponent(Behaviour);
    if (!behaviour) return;
    behaviour.running = instance.shouldRun(this.assemblyRegistry.getBlueprint(instance.blueprintId));
  }

  findRoot(instance) {
    return Array.from(this.world.entities).find(e => e.id === instance.rootEntityId);
  }

  removeRoot(instance) {
    const root = this.findRoot(instance);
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
