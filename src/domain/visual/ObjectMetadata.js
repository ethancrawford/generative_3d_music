/**
 * Metadata for objects in the library
 */

/**
 * @typedef {Object} ObjectMetadata
 * @property {string} id - Unique identifier (e.g., "cube_basic", "tree_oak")
 * @property {string} name - Display name
 * @property {string} type - 'primitive', 'model' or 'procedural'
 * @property {string} category - 'geometric', 'organic', 'representational', 'abstract'
 * @property {string[]} tags - Searchable tags
 * @property {string} colorMode - 'palette' or 'fixed'
 * @property {string} fixedColor - Hex color, or null
 * @property {Object} emotionalQualities - Associations for rule matching
 * @property {Object} archetypeAffinity - How well it fits each archetype (0-1)
 * @property {string[]} despawnOptions - Available despawn strategies
 * @property {Object} spawning - Spawning configuration
 * @property {Object} behaviour - Animation/interaction configuration
 * @property {Object} geometry - Geometry definition (for primitives) or model path
 * @property {string} generator - For procedural objects: name in PartGeneratorRegistry
 * @property {Object} params - For procedural objects: a number or [min, max] range for
 *   any of the generator's parameters; the rest use its defaults
 * @property {Object} material - For procedural objects: MeshStandardMaterial properties
 * @property {Object[]} snapPoints - Where other objects can attach. Procedural objects give
 *   { point, role }: which of the generator's points, and the role it has in blueprints
 *   (`point` can be left out if they're the same). Others give SnapPoint definitions.
 */

/**
 * Validate object metadata
 * @param {Object} metadata
 * @returns {Object} { valid: boolean, errors: string[] }
 */
export function validateObjectMetadata(metadata) {
  const errors = [];

  // Required fields
  if (!metadata.id) errors.push('Object must have an id');
  if (!metadata.name) errors.push('Object must have a name');
  if (!metadata.type) errors.push('Object must have a type');
  if (!["primitive", "model", "procedural"].includes(metadata.type)) {
    errors.push('Type must be "primitive", "model" or "procedural"')
  }

  // Category validation
  const validCategories = ['geometric', 'organic', 'representational', 'abstract'];
  if (!metadata.category) {
    errors.push('Object must have a category');
  } else if (!validCategories.includes(metadata.category)) {
    errors.push(`Invalid category: ${metadata.category}`);
  }

  // Tags
  if (!metadata.tags || !Array.isArray(metadata.tags)) {
    errors.push('Object must have tags array');
  }

  // Geometry for primitives
  if (metadata.type === 'primitive' && !metadata.geometry) {
    errors.push('Primitive objects must have geometry definition');
  }

  // Model path for models
  if (metadata.type === 'model' && !metadata.model?.path) {
    errors.push('Model objects must have model.path');
  }

  return {
    valid: errors.length === 0,
    errors
  };
}

/**
 * Default values for object metadata
 */
export const DEFAULT_OBJECT_METADATA = {
  tags: [],
  colorMode: 'palette',
  fixedColor: null,
  emotionalQualities: {
    calming: 0.5,
    tense: 0.5,
    chaotic: 0.5,
    ordered: 0.5
  },
  archetypeAffinity: {
    geometric_void: 0.5,
    organic_flow: 0.5,
    kinetic_narrative: 0.5
  },
  despawnOptions: ['fade_out', 'shrink'],
  spawning: {
    cost: 'medium',  // 'low', 'medium', 'high'
    duration: 0.5,   // seconds
    defaultScale: 1.0
  },
  behaviour: {
    cost: 'low',     // computational cost of animations
    canRotate: true,
    canFloat: false,
    canPulse: false
  }
};

/**
 * Create object metadata with defaults
 * @param {Object} metadata
 * @returns {Object} Complete metadata object
 */
export function createObjectMetadata(metadata) {
  return {
    ...DEFAULT_OBJECT_METADATA,
    ...metadata,
    emotionalQualities: {
      ...DEFAULT_OBJECT_METADATA.emotionalQualities,
      ...metadata.emotionalQualities
    },
    archetypeAffinity: {
      ...DEFAULT_OBJECT_METADATA.archetypeAffinity,
      ...metadata.archetypeAffinity
    },
    spawning: {
      ...DEFAULT_OBJECT_METADATA.spawning,
      ...metadata.spawning
    },
    behaviour: {
      ...DEFAULT_OBJECT_METADATA.behaviour,
      ...metadata.behaviour
    }
  };
}
