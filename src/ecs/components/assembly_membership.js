import { Component } from "../core/component.js";

class AssemblyMembership extends Component {
  /**
   * @param {string} assemblyInstanceId - ID of the owning AssemblyInstance
   * @param {string} slotId - Which blueprint slot this entity fills
   */
  constructor(assemblyInstanceId, slotId) {
    super();
    this.assemblyInstanceId = assemblyInstanceId;
    this.slotId = slotId;
  }
}

export { AssemblyMembership };
