/**
 * Defines a scene archetype's characteristics
 */
export class SceneArchetype {
  /**
   * @param {Object} definition
   */
  constructor(definition) {
    this.name = definition.name;
    this.description = definition.description || '';

    // Object preferences
    this.objectPreferences = {
      requiredTags: definition.objectPreferences?.requiredTags || [],
      preferredTags: definition.objectPreferences?.preferredTags || [],
      excludedTags: definition.objectPreferences?.excludedTags || [],
      minAffinity: definition.objectPreferences?.minAffinity || 0.6
    };

    // Visual properties
    this.defaultPalette = definition.defaultPalette || ['#808080'];
    this.lightingMood = definition.lightingMood || 'neutral';

    // Placement preferences
    this.placementStyle = definition.placementStyle || 'scatter';
    this.placementParams = definition.placementParams || {};

    // Camera preferences (for future)
    this.cameraStyle = definition.cameraStyle || 'static';

    // Transition preferences
    this.transitionStyle = definition.transitionStyle || 'cross_fade';
    this.defaultTransitionDuration = definition.defaultTransitionDuration || 8.0;
  }

  /**
   * Check if an object is a good fit for this archetype
   * @param {Object} objectMetadata
   * @returns {boolean}
   */
  isGoodFit(objectMetadata) {
    // Check affinity score
    const affinity = objectMetadata.archetypeAffinity[this.name];
    if (affinity === undefined) {
      return false;  // Object doesn't know about this archetype
    }

    return affinity >= this.objectPreferences.minAffinity;
  }

  /**
   * Get affinity score for an object
   * @param {Object} objectMetadata
   * @returns {number} 0.0 to 1.0
   */
  getAffinity(objectMetadata) {
    return objectMetadata.archetypeAffinity[this.name] || 0.0;
  }

  /**
   * Check if object should be excluded
   * @param {Object} objectMetadata
   * @returns {boolean}
   */
  isExcluded(objectMetadata) {
    return this.objectPreferences.excludedTags.some(tag =>
      objectMetadata.tags.includes(tag)
    );
  }

  /**
   * Check if object meets requirements
   * @param {Object} objectMetadata
   * @returns {boolean}
   */
  meetsRequirements(objectMetadata) {
    // Must have all required tags
    if (this.objectPreferences.requiredTags.length > 0) {
      const hasAllRequired = this.objectPreferences.requiredTags.every(tag =>
        objectMetadata.tags.includes(tag)
      );
      if (!hasAllRequired) return false;
    }

    // Must not have excluded tags
    if (this.isExcluded(objectMetadata)) {
      return false;
    }

    return true;
  }

  /**
   * Score how well an object fits (0.0 to 1.0)
   * @param {Object} objectMetadata
   * @returns {number}
   */
  scoreObject(objectMetadata) {
    // Excluded objects get 0
    if (this.isExcluded(objectMetadata)) {
      return 0.0;
    }

    // Doesn't meet requirements gets 0
    if (!this.meetsRequirements(objectMetadata)) {
      return 0.0;
    }

    // Base score is affinity
    let score = this.getAffinity(objectMetadata);

    // Bonus for preferred tags
    if (this.objectPreferences.preferredTags.length > 0) {
      const matchedPreferred = this.objectPreferences.preferredTags.filter(tag =>
        objectMetadata.tags.includes(tag)
      ).length;
      const preferredBonus = (matchedPreferred / this.objectPreferences.preferredTags.length) * 0.2;
      score = Math.min(1.0, score + preferredBonus);
    }

    return score;
  }
}
