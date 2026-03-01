/**
 * Development tool: Log metadata events for verification
 */
export class MetadataLogger {
  /**
   * @param {EventBus} eventBus
   */
  constructor(eventBus) {
    this.eventBus = eventBus;
    this.enabled = true;
    this.loggedEvents = [];
    this.unsubscribers = []; // Store unsubscribe functions

    this._setupListeners();
  }

  /**
   * Setup event listeners
   * @private
   */
  _setupListeners() {
    // Listen to all music metadata events
    this.unsubscribers.push(
      this.eventBus.subscribe('music:metadata', this._logMetadata.bind(this))
    );

    // Listen to specific levels
    this.unsubscribers.push(
      this.eventBus.subscribe('music:macro', this._logMacro.bind(this))
    );
    this.unsubscribers.push(
      this.eventBus.subscribe('music:meso', this._logMeso.bind(this))
    );
    this.unsubscribers.push(
      this.eventBus.subscribe('music:micro', this._logMicro.bind(this))
    );
  }

  /**
   * Log general metadata
   * @param {*} metadata
   * @private
   */
  _logMetadata(metadata) {
    if (!this.enabled) return;

    this.loggedEvents.push({
      timestamp: performance.now(),
      level: metadata.level,
      type: metadata.type,
      data: metadata.data
    });
  }

  /**
   * Log macro event
   * @param {MacroMetadata} metadata
   * @private
   */
  _logMacro(metadata) {
    if (!this.enabled) return;
    console.log(
      '%c[MACRO]%c ' + metadata.type,
      'background: #4a148c; color: white; padding: 2px 6px; border-radius: 3px;',
      'color: #7b1fa2;',
      metadata.data
    );
  }

  /**
   * Log meso event
   * @param {MesoMetadata} metadata
   * @private
   */
  _logMeso(metadata) {
    if (!this.enabled) return;
    console.log(
      '%c[MESO]%c ' + metadata.type,
      'background: #1565c0; color: white; padding: 2px 6px; border-radius: 3px;',
      'color: #1976d2;',
      metadata.data
    );
  }

  /**
   * Log micro event
   * @param {MicroMetadata} metadata
   * @private
   */
  _logMicro(metadata) {
    if (!this.enabled) return;
    console.log(
      '%c[MICRO]%c ' + metadata.type,
      'background: #2e7d32; color: white; padding: 2px 6px; border-radius: 3px;',
      'color: #388e3c;',
      metadata.data
    );
  }

  /**
   * Get logged events
   * @returns {Array}
   */
  getEvents() {
    return [...this.loggedEvents];
  }

  /**
   * Clear logged events
   */
  clearEvents() {
    this.loggedEvents = [];
  }

  /**
   * Export events as JSON
   * @returns {string}
   */
  exportEventsJSON() {
    return JSON.stringify(this.loggedEvents, null, 2);
  }

  /**
   * Enable/disable logging
   * @param {boolean} enabled
   */
  setEnabled(enabled) {
    this.enabled = enabled;
  }

  /**
   * Cleanup
   */
  destroy() {
    // Call all unsubscribe functions
    this.unsubscribers.forEach(unsubscribe => unsubscribe());
    this.unsubscribers = [];
  }
}
