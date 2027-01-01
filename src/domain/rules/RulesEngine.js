import { RuleLibrary } from './RuleLibrary.js';
import { RuleEvaluator } from './RuleEvaluator.js';

/**
 * Service: Main rules engine that processes metadata and generates commands
 */
export class RulesEngine {
  /**
   * @param {EventBus} eventBus
   * @param {() => string} [getCurrentArchetype] - Name of the scene's archetype. Without
   *   this, rules limited to certain archetypes never apply.
   */
  constructor(eventBus, getCurrentArchetype = () => null) {
    this.eventBus = eventBus;
    this.getCurrentArchetype = getCurrentArchetype;
    this.library = new RuleLibrary();
    this.evaluator = new RuleEvaluator();
    this.isEnabled = true;

    // Statistics
    this.stats = {
      metadataProcessed: 0,
      rulesEvaluated: 0,
      commandsGenerated: 0
    };

    this._setupListeners();
  }

  /**
   * Setup event listeners
   * @private
   */
  _setupListeners() {
    // Listen for all metadata events
    this.unsubscribe = this.eventBus.subscribe('music:metadata', this._processMetadata.bind(this));
  }

  /**
   * Process incoming metadata
   * @param {Object} metadata
   * @private
   */
  _processMetadata(metadata) {
    if (!this.isEnabled) {
      return;
    }

    this.stats.metadataProcessed++;

    // Get rules that match this metadata's trigger
    const archetype = this.getCurrentArchetype();
    const matchingRules = this.library.getRulesForMetadata(metadata)
      .filter(rule => !rule.archetypes || rule.archetypes.includes(archetype));

    if (matchingRules.length === 0) {
      return;
    }

    // Evaluate each matching rule
    const allCommands = [];

    matchingRules.forEach(rule => {
      this.stats.rulesEvaluated++;

      const commands = this.evaluator.evaluate(rule, metadata);

      if (commands && commands.length > 0) {
        allCommands.push(...commands);
        this.stats.commandsGenerated += commands.length;

        if (import.meta.env?.DEV) {
          console.log(
            `%c[RulesEngine]%c Rule '${rule.name}' generated ${commands.length} command(s)`,
            'background: #f57c00; color: white; padding: 2px 6px; border-radius: 3px;',
            'color: #ff9800;'
          );
        }
      }
    });

    // Emit commands
    if (allCommands.length > 0) {
      this.eventBus.emit('rules:commands:generated', {
        metadata,
        commands: allCommands
      });
    }
  }

  /**
   * Load rules from JSON array
   * @param {Object[]} rules
   * @returns {number} Number loaded
   */
  loadRules(rules) {
    return this.library.loadRules(rules);
  }

  /**
   * Enable/disable rules engine
   * @param {boolean} enabled
   */
  setEnabled(enabled) {
    this.isEnabled = enabled;
    console.log(`[RulesEngine] ${enabled ? 'Enabled' : 'Disabled'}`);
  }

  /**
   * Get statistics
   * @returns {Object}
   */
  getStats() {
    return {
      engine: { ...this.stats },
      library: this.library.getStats()
    };
  }

  /**
   * Access to library for management
   * @returns {RuleLibrary}
   */
  getRuleLibrary() {
    return this.library;
  }

  /**
   * Cleanup - releases the metadata event subscription.
   */
  dispose() {
    if (this.unsubscribe) {
      this.unsubscribe();
    }
  }

  /** @deprecated Use dispose() */
  destroy() {
    this.dispose();
  }
}
