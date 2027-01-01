/**
 * @typedef {Object} MacroMetadataProps
 * @property {string} type - Type of macro event (e.g., 'performance', 'section', 'aesthetic', 'narrative')
 * @property {number} timestamp - When this metadata was created
 * @property {Object} data - Type-specific data
 */

/**
 * Represents high-level performance structure metadata
 */
export class MacroMetadata {
  /**
   * @param {MacroMetadataProps} props
   */
  constructor({ type, timestamp, data }) {
    this.type = type;
    this.timestamp = timestamp;
    this.data = data;
    this.level = 'MACRO';
  }

  /**
   * Factory: Performance start
   * @param {Object} params
   * @param {number} params.tempo
   * @param {number} params.seed
   * @param {string} params.archetype
   * @returns {MacroMetadata}
   */
  static performanceStart({ tempo, seed, archetype }) {
    return new MacroMetadata({
      type: 'performance_start',
      timestamp: performance.now(),
      data: { tempo, seed, archetype }
    });
  }

  /**
   * Factory: Section begin
   * @param {Object} params
   * @param {string} params.name
   * @param {string} params.archetype
   * @param {number} params.tension
   * @returns {MacroMetadata}
   */
  static sectionBegin({ name, archetype, tension }) {
    return new MacroMetadata({
      type: 'section_begin',
      timestamp: performance.now(),
      data: { name, archetype, tension }
    });
  }

  /**
   * Factory: Section transition
   * @param {Object} params
   * @param {string} params.from
   * @param {string} params.to
   * @param {number} params.duration
   * @returns {MacroMetadata}
   */
  static sectionTransition({ from, to, duration }) {
    return new MacroMetadata({
      type: 'section_transition',
      timestamp: performance.now(),
      data: { from, to, duration }
    });
  }

  /**
   * Factory: Archetype change
   * @param {Object} params
   * @param {string} params.archetype
   * @param {number} params.blendDuration
   * @returns {MacroMetadata}
   */
  static archetypeChange({ archetype, blendDuration }) {
    return new MacroMetadata({
      type: 'archetype_change',
      timestamp: performance.now(),
      data: { archetype, blendDuration }
    });
  }

  /**
   * Factory: Narrative state change
   * @param {Object} params
   * @param {number} params.tension - 0.0 to 1.0
   * @param {number} params.energy - 0.0 to 1.0
   * @param {string} [params.emotion] - Optional emotion descriptor
   * @returns {MacroMetadata}
   */
  static narrativeChange({ tension, energy, emotion }) {
    return new MacroMetadata({
      type: 'narrative_change',
      timestamp: performance.now(),
      data: { tension, energy, emotion }
    });
  }

  /**
   * Factory: Palette change
   * @param {string[]} colors - Array of hex color strings
   * @returns {MacroMetadata}
   */
  static paletteChange(colors) {
    return new MacroMetadata({
      type: 'palette_change',
      timestamp: performance.now(),
      data: { colors }
    });
  }
}

/**
 * @typedef {Object} MesoMetadataProps
 * @property {string} type - Type of meso event (e.g., 'loop', 'phrase', 'texture', 'harmony')
 * @property {number} timestamp
 * @property {Object} data
 */

/**
 * Represents mid-level musical phrase/loop metadata
 */
export class MesoMetadata {
  /**
   * @param {MesoMetadataProps} props
   */
  constructor({ type, timestamp, data }) {
    this.type = type;
    this.timestamp = timestamp;
    this.data = data;
    this.level = 'MESO';
  }

  /**
   * Factory: Loop start
   * @param {Object} params
   * @param {string} params.id - Unique loop identifier
   * @param {string} params.loopType - Type: 'rhythmic', 'melodic', 'harmonic', 'textural'
   * @param {number} params.intensity - 0.0 to 1.0
   * @param {string} params.persistence - 'loop', 'section', or 'performance'
   * @returns {MesoMetadata}
   */
  static loopStart({ id, loopType, intensity, persistence }) {
    return new MesoMetadata({
      type: 'loop_start',
      timestamp: performance.now(),
      data: { id, loopType, intensity, persistence }
    });
  }

  /**
   * Factory: Loop stop
   * @param {Object} params
   * @param {string} params.id
   * @param {string} params.despawn - 'gradual' or 'immediate'
   * @param {number} params.duration - Despawn duration in seconds
   * @returns {MesoMetadata}
   */
  static loopStop({ id, despawn, duration }) {
    return new MesoMetadata({
      type: 'loop_stop',
      timestamp: performance.now(),
      data: { id, despawn, duration }
    });
  }

  /**
   * Factory: Phrase begin
   * @param {Object} params
   * @param {string} params.id
   * @param {string} params.character - e.g., 'playful', 'somber', 'aggressive'
   * @param {string} params.harmony - 'major', 'minor', etc.
   * @param {number} params.durationBeats
   * @returns {MesoMetadata}
   */
  static phraseBegin({ id, character, harmony, durationBeats }) {
    return new MesoMetadata({
      type: 'phrase_begin',
      timestamp: performance.now(),
      data: { id, character, harmony, durationBeats }
    });
  }

  /**
   * Factory: Phrase end
   * @param {string} id
   * @returns {MesoMetadata}
   */
  static phraseEnd(id) {
    return new MesoMetadata({
      type: 'phrase_end',
      timestamp: performance.now(),
      data: { id }
    });
  }

  /**
   * Factory: Texture change
   * @param {Object} params
   * @param {string} params.density - 'sparse', 'medium', 'dense', 'layered'
   * @param {number} [params.brightness] - 0.0 to 1.0
   * @returns {MesoMetadata}
   */
  static textureChange({ density, brightness }) {
    return new MesoMetadata({
      type: 'texture_change',
      timestamp: performance.now(),
      data: { density, brightness }
    });
  }

  /**
   * Factory: Harmonic shift
   * @param {Object} params
   * @param {string} params.quality - 'major', 'minor', 'diminished', etc.
   * @param {number} params.tension - 0.0 to 1.0
   * @returns {MesoMetadata}
   */
  static harmonicShift({ quality, tension }) {
    return new MesoMetadata({
      type: 'harmonic_shift',
      timestamp: performance.now(),
      data: { quality, tension }
    });
  }
}

/**
 * @typedef {Object} MicroMetadataProps
 * @property {string} type
 * @property {number} timestamp
 * @property {Object} data
 */

/**
 * Represents low-level beat/note metadata (Phase 2)
 */
export class MicroMetadata {
  /**
   * @param {MicroMetadataProps} props
   */
  constructor({ type, timestamp, data }) {
    this.type = type;
    this.timestamp = timestamp;
    this.data = data;
    this.level = 'MICRO';
  }

  /**
   * Factory: Beat trigger
   * @param {Object} params
   * @param {number} params.intensity
   * @param {number} params.beatNum
   * @param {number} params.barNum
   * @returns {MicroMetadata}
   */
  static beatTrigger({ intensity, beatNum, barNum }) {
    return new MicroMetadata({
      type: 'beat_trigger',
      timestamp: performance.now(),
      data: { intensity, beatNum, barNum }
    });
  }

  /**
   * Factory: A hit within a loop's pattern, such as one drum
   * @param {Object} params
   * @param {string} params.id - The loop's ID, as in loopStart
   * @param {string} params.name - What was hit, e.g. 'snare'
   * @param {number} params.intensity
   * @returns {MicroMetadata}
   */
  static loopHit({ id, name, intensity }) {
    return new MicroMetadata({
      type: 'loop_hit',
      timestamp: performance.now(),
      data: { id, name, intensity }
    });
  }

  // Additional micro factories will be added in Phase 2
}
