class Entity {
  static nextId = 0;

  constructor(isAuthoritative = true, id = null) {
    if (id !== null) {
      this.id = id;  // Use provided ID
      // Ensure nextId stays ahead of any provided IDs
      if (id >= Entity.nextId) {
        Entity.nextId = id + 1;
      }
    } else {
      this.id = Entity.nextId++;  // Generate new ID
    }
    this.isAuthoritative = isAuthoritative;
    this.world = null;
    this.components = new Map();
  }


  addComponent(component) {
    this.components.set(component.constructor.name, component);
    component.entity = this;
    if (this.world) {
      this.world.checkEntityForSystems(this);
    }
    return this;
  }

  removeComponent(ComponentClass) {
    const name = ComponentClass.name;
    this.components.delete(name);
    return this;
  }

  getComponent(ComponentClass) {
    return this.components.get(ComponentClass.name);
  }

  hasComponent(ComponentClass) {
    return this.components.has(ComponentClass.name);
  }

  destroy() {
    this.active = false;
    this.components.clear();
  }
}

export { Entity };
