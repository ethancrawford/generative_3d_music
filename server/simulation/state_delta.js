class StateDelta {
  constructor(created = [], updated = [], deleted = []) {
    this.created = Object.freeze([...created]);
    this.updated = Object.freeze([...updated]);
    this.deleted = Object.freeze([...deleted]);
    this.timestamp = Date.now();
    Object.freeze(this);
  }

  /**
   * Check if this delta contains any changes
   */
  hasChanges() {
    return this.created.length > 0 ||
      this.updated.length > 0 ||
      this.deleted.length > 0;
  }

  /**
   * Get a serializable representation for network transmission
   */
  toJSON() {
    return {
      created: this.created,
      updated: this.updated,
      deleted: this.deleted,
      timestamp: this.timestamp
    };
  }

  /**
   * Create an empty delta (no changes)
   */
  static empty() {
    return new StateDelta([], [], []);
  }
}

export { StateDelta };
