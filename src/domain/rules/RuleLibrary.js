import { validateRule } from './RuleSchema.js';

/**
 * Repository: Manages rule storage and retrieval
 */
export class RuleLibrary {
  constructor() {
    this.rules = new Map();
    this.rulesByTrigger = new Map(); // Index for fast lookup
  }

  /**
   * Add a rule to the library
   * @param {Object} rule - Rule definition
   * @returns {boolean} Success
   */
  addRule(rule) {
    // Validate rule
    const validation = validateRule(rule);
    if (!validation.valid) {
      console.error(`[RuleLibrary] Invalid rule '${rule.id}':`, validation.errors);
      return false;
    }

    // Store rule
    this.rules.set(rule.id, rule);

    // Index by trigger for fast lookup
    const triggerKey = `${rule.trigger.level}:${rule.trigger.type}`;
    if (!this.rulesByTrigger.has(triggerKey)) {
      this.rulesByTrigger.set(triggerKey, []);
    }
    this.rulesByTrigger.get(triggerKey).push(rule);

    console.log(`[RuleLibrary] Added rule: ${rule.name} (${rule.id})`);
    return true;
  }

  /**
   * Remove a rule from the library
   * @param {string} ruleId
   * @returns {boolean} Success
   */
  removeRule(ruleId) {
    const rule = this.rules.get(ruleId);
    if (!rule) {
      return false;
    }

    // Remove from main storage
    this.rules.delete(ruleId);

    // Remove from index
    const triggerKey = `${rule.trigger.level}:${rule.trigger.type}`;
    const indexedRules = this.rulesByTrigger.get(triggerKey);
    if (indexedRules) {
      const index = indexedRules.findIndex(r => r.id === ruleId);
      if (index > -1) {
        indexedRules.splice(index, 1);
      }
    }

    console.log(`[RuleLibrary] Removed rule: ${rule.name} (${ruleId})`);
    return true;
  }

  /**
   * Get rules that match a metadata object's trigger
   * @param {Object} metadata - Music metadata
   * @returns {Object[]} Array of matching rules
   */
  getRulesForMetadata(metadata) {
    const triggerKey = `${metadata.level.toLowerCase()}:${metadata.type}`;
    return this.rulesByTrigger.get(triggerKey) || [];
  }

  /**
   * Get a specific rule by ID
   * @param {string} ruleId
   * @returns {Object|null}
   */
  getRule(ruleId) {
    return this.rules.get(ruleId) || null;
  }

  /**
   * Get all rules
   * @returns {Object[]}
   */
  getAllRules() {
    return Array.from(this.rules.values());
  }

  /**
   * Enable/disable a rule
   * @param {string} ruleId
   * @param {boolean} enabled
   * @returns {boolean} Success
   */
  setRuleEnabled(ruleId, enabled) {
    const rule = this.rules.get(ruleId);
    if (!rule) {
      return false;
    }

    rule.enabled = enabled;
    console.log(`[RuleLibrary] Rule '${rule.name}' ${enabled ? 'enabled' : 'disabled'}`);
    return true;
  }

  /**
   * Load rules from JSON array
   * @param {Object[]} rulesArray
   * @returns {number} Number of rules successfully loaded
   */
  loadRules(rulesArray) {
    let loadedCount = 0;

    rulesArray.forEach(rule => {
      if (this.addRule(rule)) {
        loadedCount++;
      }
    });

    console.log(`[RuleLibrary] Loaded ${loadedCount}/${rulesArray.length} rules`);
    return loadedCount;
  }

  /**
   * Export rules as JSON
   * @returns {string}
   */
  exportJSON() {
    return JSON.stringify(this.getAllRules(), null, 2);
  }

  /**
   * Clear all rules
   */
  clear() {
    this.rules.clear();
    this.rulesByTrigger.clear();
    console.log('[RuleLibrary] Cleared all rules');
  }

  /**
   * Get statistics
   * @returns {Object}
   */
  getStats() {
    const all = this.getAllRules();
    return {
      total: all.length,
      enabled: all.filter(r => r.enabled).length,
      disabled: all.filter(r => !r.enabled).length,
      byLevel: {
        macro: all.filter(r => r.trigger.level === 'macro').length,
        meso: all.filter(r => r.trigger.level === 'meso').length,
        micro: all.filter(r => r.trigger.level === 'micro').length
      }
    };
  }
}
