import { OPERATORS } from './RuleSchema.js';
import {
  AddObjectCommand,
  RemoveObjectCommand,
  ModifySceneCommand,
  ChangeArchetypeCommand,
  ModifyCameraCommand,
  ModifyObjectCommand,
  GrowAssemblyCommand
} from '../visual/VisualCommand.js';

/**
 * Service: Evaluates rules against metadata and generates visual commands
 */
export class RuleEvaluator {
  constructor() {
    this.commandFactories = new Map([
      ['add_object', AddObjectCommand],
      ['remove_object', RemoveObjectCommand],
      ['modify_scene', ModifySceneCommand],
      ['change_archetype', ChangeArchetypeCommand],
      ['modify_camera', ModifyCameraCommand],
      ['modify_object', ModifyObjectCommand],
      ['grow_assembly', GrowAssemblyCommand]
    ]);
  }

  /**
   * Evaluate a rule against metadata
   * @param {Object} rule - Rule definition
   * @param {Object} metadata - Music metadata object
   * @returns {VisualCommand[]|null} Array of commands if rule matches, null otherwise
   */
  evaluate(rule, metadata) {
    // Check if rule is enabled
    if (!rule.enabled) {
      return null;
    }

    // Check if trigger matches
    if (!this._triggerMatches(rule.trigger, metadata)) {
      return null;
    }

    // Check if all conditions are met
    if (rule.conditions && !this._conditionsMet(rule.conditions, metadata)) {
      return null;
    }

    // Generate commands from actions
    return this._generateCommands(rule.actions, metadata);
  }

  /**
   * Check if trigger matches metadata
   * @param {Object} trigger
   * @param {Object} metadata
   * @returns {boolean}
   * @private
   */
  _triggerMatches(trigger, metadata) {
    // Check level matches
    if (trigger.level !== metadata.level.toLowerCase()) {
      return false;
    }

    // Check type matches
    if (trigger.type !== metadata.type) {
      return false;
    }

    return true;
  }

  /**
   * Check if all conditions are met
   * @param {Array} conditions
   * @param {Object} metadata
   * @returns {boolean}
   * @private
   */
  _conditionsMet(conditions, metadata) {
    return conditions.every(condition => this._evaluateCondition(condition, metadata));
  }

  /**
   * Evaluate a single condition
   * @param {Object} condition
   * @param {Object} metadata
   * @returns {boolean}
   * @private
   */
  _evaluateCondition(condition, metadata) {
    // Get value from metadata using property path
    const actualValue = this._getPropertyValue(metadata.data, condition.property);
    const expectedValue = condition.value;

    // Handle null/undefined
    if (actualValue === null || actualValue === undefined) {
      return false;
    }

    // Evaluate based on operator
    switch (condition.operator) {
      case OPERATORS.EQUALS:
        return actualValue === expectedValue;

      case OPERATORS.NOT_EQUALS:
        return actualValue !== expectedValue;

      case OPERATORS.GREATER_THAN:
        return actualValue > expectedValue;

      case OPERATORS.LESS_THAN:
        return actualValue < expectedValue;

      case OPERATORS.GREATER_THAN_OR_EQUALS:
        return actualValue >= expectedValue;

      case OPERATORS.LESS_THAN_OR_EQUALS:
        return actualValue <= expectedValue;

      case OPERATORS.CONTAINS:
        if (Array.isArray(actualValue)) {
          return actualValue.includes(expectedValue);
        }
        if (typeof actualValue === 'string') {
          return actualValue.includes(expectedValue);
        }
        return false;

      case OPERATORS.NOT_CONTAINS:
        if (Array.isArray(actualValue)) {
          return !actualValue.includes(expectedValue);
        }
        if (typeof actualValue === 'string') {
          return !actualValue.includes(expectedValue);
        }
        return true;

      default:
        console.warn(`[RuleEvaluator] Unknown operator: ${condition.operator}`);
        return false;
    }
  }

  /**
   * Get nested property value from object using dot notation
   * @param {Object} obj
   * @param {string} path - e.g., 'tension' or 'harmony.quality'
   * @returns {*}
   * @private
   */
  _getPropertyValue(obj, path) {
    return path.split('.').reduce((current, key) => current?.[key], obj);
  }

  /**
   * Generate visual commands from rule actions
   * @param {Array} actions
   * @param {Object} metadata - Metadata context for dynamic values
   * @returns {VisualCommand[]}
   * @private
   */
  _generateCommands(actions, metadata) {
    return actions.map(action => {
      const CommandFactory = this.commandFactories.get(action.type);

      if (!CommandFactory) {
        console.warn(`[RuleEvaluator] Unknown action type: ${action.type}`);
        return null;
      }

      // Substitute dynamic values in params (e.g., {metadata.tension})
      const params = this._substituteDynamicValues(action.params, metadata);

      return CommandFactory.create(params);
    }).filter(cmd => cmd !== null);
  }

  /**
   * Fill in the parts of action params that come from the metadata, at any depth:
   *   "{metadata.id}"                          the value itself
   *   { "from": "energy", "to": [0.25, 2] }    a value of 0 to 1, rescaled
   * @param {*} value
   * @param {Object} metadata
   * @returns {*}
   * @private
   */
  _substituteDynamicValues(value, metadata) {
    if (typeof value === 'string') {
      const [, path] = value.match(/^\{metadata\.(.+)\}$/) ?? [];
      return path ? this._getPropertyValue(metadata.data, path) : value;
    }
    if (Array.isArray(value)) {
      return value.map(item => this._substituteDynamicValues(item, metadata));
    }
    if (value === null || typeof value !== 'object') {
      return value;
    }
    if (typeof value.from === 'string' && Array.isArray(value.to)) {
      return this._rescale(this._getPropertyValue(metadata.data, value.from), value.to);
    }
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, this._substituteDynamicValues(item, metadata)])
    );
  }

  /** @private */
  _rescale(amount, [low, high]) {
    if (typeof amount !== 'number') return undefined;
    return low + (high - low) * Math.min(1, Math.max(0, amount));
  }
}
