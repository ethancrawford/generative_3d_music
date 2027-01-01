/**
 * Schema and validation for generative rules
 */

import { findTargetProblems } from './target.js';

/**
 * Valid trigger types
 */
export const TRIGGER_TYPES = {
  MACRO: 'macro',
  MESO: 'meso',
  MICRO: 'micro'
};

/**
 * Valid operators for conditions
 */
export const OPERATORS = {
  EQUALS: 'equals',
  NOT_EQUALS: 'not_equals',
  GREATER_THAN: 'greater_than',
  LESS_THAN: 'less_than',
  GREATER_THAN_OR_EQUALS: 'greater_than_or_equals',
  LESS_THAN_OR_EQUALS: 'less_than_or_equals',
  CONTAINS: 'contains',
  NOT_CONTAINS: 'not_contains'
};

/**
 * Validate a rule definition
 * @param {Object} rule - Rule to validate
 * @returns {Object} { valid: boolean, errors: string[] }
 */
export function validateRule(rule) {
  const errors = [];

  // Check required fields
  if (!rule.id) errors.push('Rule must have an id');
  if (!rule.name) errors.push('Rule must have a name');
  if (!rule.enabled === undefined) rule.enabled = true; // Default to enabled

  if (rule.archetypes !== undefined &&
      !(Array.isArray(rule.archetypes) && rule.archetypes.every(name => typeof name === 'string'))) {
    errors.push('Archetypes must be an array of archetype names');
  }

  // Validate trigger
  if (!rule.trigger) {
    errors.push('Rule must have a trigger');
  } else {
    if (!rule.trigger.level) {
      errors.push('Trigger must specify a level (macro, meso, or micro)');
    } else if (!Object.values(TRIGGER_TYPES).includes(rule.trigger.level)) {
      errors.push(`Invalid trigger level: ${rule.trigger.level}`);
    }

    if (!rule.trigger.type) {
      errors.push('Trigger must specify a type (e.g., "loop_start", "narrative_change")');
    }
  }

  // Validate conditions
  if (rule.conditions) {
    if (!Array.isArray(rule.conditions)) {
      errors.push('Conditions must be an array');
    } else {
      rule.conditions.forEach((condition, index) => {
        if (!condition.property) {
          errors.push(`Condition ${index} must have a property`);
        }
        if (!condition.operator) {
          errors.push(`Condition ${index} must have an operator`);
        } else if (!Object.values(OPERATORS).includes(condition.operator)) {
          errors.push(`Condition ${index} has invalid operator: ${condition.operator}`);
        }
        if (condition.value === undefined) {
          errors.push(`Condition ${index} must have a value`);
        }
      });
    }
  }

  // Validate actions
  if (!rule.actions) {
    errors.push('Rule must have actions');
  } else if (!Array.isArray(rule.actions)) {
    errors.push('Actions must be an array');
  } else if (rule.actions.length === 0) {
    errors.push('Rule must have at least one action');
  } else {
    rule.actions.forEach((action, index) => {
      if (!action.type) {
        errors.push(`Action ${index} must have a type`);
      }
      if (action.params?.target !== undefined) {
        errors.push(...findTargetProblems(action.params.target).map(problem => `Action ${index}: ${problem}`));
      }
      // Other action params are validated at execution time
    });
  }

  return {
    valid: errors.length === 0,
    errors
  };
}

/**
 * Example rule structure for documentation
 */
export const EXAMPLE_RULE = {
  id: 'tension_high_red_palette',
  name: 'High Tension ? Red Palette',
  description: 'When musical tension is high, switch to red color palette',
  enabled: true,

  trigger: {
    level: 'macro',           // macro, meso, or micro
    type: 'narrative_change'  // The metadata type to listen for
  },

  conditions: [
    {
      property: 'tension',    // Property path in metadata.data
      operator: 'greater_than',
      value: 0.7
    }
  ],

  actions: [
    {
      type: 'modify_scene',
      params: {
        property: 'palette',
        value: ['#ff0000', '#cc0000', '#990000'],
        transitionDuration: 2.0
      }
    }
  ]
};
