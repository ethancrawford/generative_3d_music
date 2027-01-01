import { validateObjectMetadata, createObjectMetadata } from './ObjectMetadata.js';
import { PartGeneratorRegistry } from "./procedural/PartGeneratorRegistry.js"
import { seededRandom } from "../../utils/seeded_random.js"

/**
 * Repository: Manages object library
 */
export class ObjectLibrary {
  /**
   * @param {PartGeneratorRegistry} [partGenerators] - what procedural objects are made with
   */
  constructor (partGenerators = new PartGeneratorRegistry()) {
    this.partGenerators = partGenerators
    this.objects = new Map();

    // Indexes for fast querying
    this.byCategory = new Map();
    this.byTag = new Map();
    this.byArchetype = new Map();
  }

  /**
   * Add an object to the library
   * @param {Object} objectDef - Object definition
   * @returns {boolean} Success
   */
  addObject(objectDef) {
    // Create full metadata with defaults
    const metadata = createObjectMetadata(objectDef);

    // Validate
    const validation = validateObjectMetadata(metadata);
    const errors = metadata.type === "procedural"
      ? [...validation.errors, ...this.partGenerators.validate(metadata)]
      : validation.errors
    if (errors.length > 0) {
      console.error(`[ObjectLibrary] Invalid object '${objectDef.id}':`, errors)
      return false;
    }

    // Store object
    this.objects.set(metadata.id, metadata);

    // Index by category
    if (!this.byCategory.has(metadata.category)) {
      this.byCategory.set(metadata.category, []);
    }
    this.byCategory.get(metadata.category).push(metadata);

    // Index by tags
    metadata.tags.forEach(tag => {
      if (!this.byTag.has(tag)) {
        this.byTag.set(tag, []);
      }
      this.byTag.get(tag).push(metadata);
    });

    // Index by archetype affinity (objects with affinity >= 0.6)
    Object.entries(metadata.archetypeAffinity).forEach(([archetype, affinity]) => {
      if (affinity >= 0.6) {
        if (!this.byArchetype.has(archetype)) {
          this.byArchetype.set(archetype, []);
        }
        this.byArchetype.get(archetype).push(metadata);
      }
    });

    console.log(`[ObjectLibrary] Added object: ${metadata.name} (${metadata.id})`);
    return true;
  }

  /**
   * Get an object by ID
   * @param {string} id
   * @returns {Object|null}
   */
  getObject(id) {
    return this.objects.get(id) || null;
  }

  /**
   * Get all objects
   * @returns {Object[]}
   */
  getAllObjects() {
    return Array.from(this.objects.values());
  }

  /**
   * Query objects by criteria
   * @param {Object} criteria
   * @param {string} [criteria.category] - Filter by category
   * @param {string[]} [criteria.tags] - Must have ALL these tags
   * @param {string[]} [criteria.anyTags] - Must have ANY of these tags
   * @param {string} [criteria.archetype] - Filter by archetype affinity
   * @param {Object} [criteria.emotionalQualities] - Filter by emotional qualities
   * @returns {Object[]}
   */
  query(criteria = {}) {
    let results = this.getAllObjects();

    // Filter by category
    if (criteria.category) {
      results = results.filter(obj => obj.category === criteria.category);
    }

    // Filter by tags (must have ALL)
    if (criteria.tags && criteria.tags.length > 0) {
      results = results.filter(obj =>
        criteria.tags.every(tag => obj.tags.includes(tag))
      );
    }

    // Filter by tags (must have ANY)
    if (criteria.anyTags && criteria.anyTags.length > 0) {
      results = results.filter(obj =>
        criteria.anyTags.some(tag => obj.tags.includes(tag))
      );
    }

    // Filter by archetype affinity
    if (criteria.archetype) {
      const minAffinity = criteria.minArchetypeAffinity || 0.6;
      results = results.filter(obj =>
        obj.archetypeAffinity[criteria.archetype] >= minAffinity
      );
    }

    // Filter by emotional qualities
    if (criteria.emotionalQualities) {
      Object.entries(criteria.emotionalQualities).forEach(([quality, minValue]) => {
        results = results.filter(obj =>
          obj.emotionalQualities[quality] >= minValue
        );
      });
    }

    return results;
  }

  /**
   * Get random object(s) from query results
   * @param {Object} criteria - Query criteria
   * @param {number} count - How many to get
   * @param {number} [seed] - The same seed gives the same objects
   * @returns {Object[]}
   */
  getRandom (criteria = {}, count = 1, seed = Math.random()) {
    const matches = this.query(criteria);

    if (matches.length === 0) {
      console.warn('[ObjectLibrary] No objects match criteria:', criteria);
      return [];
    }

    // Fisher-Yates shuffle
    const shuffled = [...matches];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(seededRandom(seed, i) * (i + 1))
      ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
    }

    return shuffled.slice(0, Math.min(count, shuffled.length));
  }

  /**
   * Get objects by category
   * @param {string} category
   * @returns {Object[]}
   */
  getByCategory(category) {
    return this.byCategory.get(category) || [];
  }

  /**
   * Get objects by tag
   * @param {string} tag
   * @returns {Object[]}
   */
  getByTag(tag) {
    return this.byTag.get(tag) || [];
  }

  /**
   * Get objects good for an archetype
   * @param {string} archetype
   * @param {number} minAffinity
   * @returns {Object[]}
   */
  getByArchetype(archetype, minAffinity = 0.6) {
    const objects = this.byArchetype.get(archetype) || [];
    return objects.filter(obj => obj.archetypeAffinity[archetype] >= minAffinity);
  }

  /**
   * Load objects from JSON array
   * @param {Object[]} objectsArray
   * @returns {number} Number successfully loaded
   */
  loadObjects(objectsArray) {
    let loadedCount = 0;

    objectsArray.forEach(obj => {
      if (this.addObject(obj)) {
        loadedCount++;
      }
    });

    console.log(`[ObjectLibrary] Loaded ${loadedCount}/${objectsArray.length} objects`);
    return loadedCount;
  }

  /**
   * Get statistics
   * @returns {Object}
   */
  getStats() {
    const all = this.getAllObjects();
    return {
      total: all.length,
      byCategory: {
        geometric: this.getByCategory('geometric').length,
        organic: this.getByCategory('organic').length,
        representational: this.getByCategory('representational').length,
        abstract: this.getByCategory('abstract').length
      },
      byType: {
        primitive: all.filter(o => o.type === 'primitive').length,
        model: all.filter(o => o.type === 'model').length,
        procedural: all.filter(o => o.type === "procedural").length
      }
    };
  }

  /**
   * Clear library
   */
  clear() {
    this.objects.clear();
    this.byCategory.clear();
    this.byTag.clear();
    this.byArchetype.clear();
    console.log('[ObjectLibrary] Cleared all objects');
  }
}
