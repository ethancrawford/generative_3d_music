class ObjectSnapping {
  constructor(world, stateStore) {
    this.world = world;
    this.stateStore = stateStore;
  }

  apply(candidatePosition, objectToPlace) {
    if (!this.stateStore.get("snapToObjects")) {
      return candidatePosition;
    }

    const snapTargets = this.findSnapTargets(candidatePosition);
    if (snapTargets.length === 0) {
      return candidatePosition;
    }

    return this.computeSnapPosition(candidatePosition, snapTargets, objectToPlace);
  }

  findSnapTargets(position) {
    // Query world entities within snap radius
    const snapRadius = this.stateStore.get("snapRadius");
    const targets = [];

    for (const entity of this.world.entities) {
      const transform = entity.getComponent(Transform);
      if (!transform) continue;

      const distance = transform.position.distanceTo(position);
      if (distance < snapRadius) {
        targets.push({
          entity,
          position: transform.position.clone(),
          distance
        });
      }
    }

    return targets;
  }

  computeSnapPosition(candidatePosition, snapTargets, objectToPlace) {
    // Find best snap point (edges, faces, centers, etc.)
    // This could get quite sophisticated...
  }
}

export { ObjectSnapping };
