import { MacroMetadata, MesoMetadata, MicroMetadata } from './MusicMetadata.js';

/**
 * Anti-corruption layer: Converts OSC messages to domain metadata objects
 */
export class OSCMessageParser {
  constructor() {
    // Map OSC addresses to parser functions
    this.parsers = new Map([
      // MACRO parsers
      ['/macro/performance/start', this._parsePerformanceStart.bind(this)],
      ['/macro/performance/end', this._parsePerformanceEnd.bind(this)],
      ['/macro/section/begin', this._parseSectionBegin.bind(this)],
      ['/macro/section/transition', this._parseSectionTransition.bind(this)],
      ['/macro/section/end', this._parseSectionEnd.bind(this)],
      ['/macro/aesthetic/archetype', this._parseArchetypeChange.bind(this)],
      ['/macro/aesthetic/palette', this._parsePaletteChange.bind(this)],
      ['/macro/narrative/tension', this._parseNarrativeTension.bind(this)],
      ['/macro/narrative/energy', this._parseNarrativeEnergy.bind(this)],
      ['/macro/narrative/emotion', this._parseNarrativeEmotion.bind(this)],

      // MESO parsers
      ['/meso/loop/start', this._parseLoopStart.bind(this)],
      ['/meso/loop/stop', this._parseLoopStop.bind(this)],
      ['/meso/phrase/begin', this._parsePhraseBegin.bind(this)],
      ['/meso/phrase/end', this._parsePhraseEnd.bind(this)],
      ['/meso/texture/change', this._parseTextureChange.bind(this)],
      ['/meso/texture/brightness', this._parseTextureBrightness.bind(this)],
      ['/meso/harmony/shift', this._parseHarmonicShift.bind(this)],

      // MICRO parsers (Phase 2, but structure ready)
      ['/micro/beat/trigger', this._parseBeatTrigger.bind(this)],
      ['/micro/loop/hit', this._parseLoopHit.bind(this)],
    ]);
  }

  /**
   * Parse an OSC message into metadata object(s)
   * @param {Object} message - OSC message with address and args
   * @param {string} message.address - OSC address (e.g., '/macro/section/begin')
   * @param {Array} message.args - OSC arguments
   * @returns {MacroMetadata|MesoMetadata|MicroMetadata|null}
   */
  parse(message) {
    const parser = this.parsers.get(message.address);

    if (!parser) {
      console.warn(`[OSCMessageParser] No parser for address: ${message.address}`);
      return null;
    }

    try {
      return parser(message.args);
    } catch (error) {
      console.error(`[OSCMessageParser] Error parsing ${message.address}:`, error);
      return null;
    }
  }

  // ============ MACRO PARSERS ============

  /**
   * @param {Array} args - [tempo, seed, archetype]
   * @private
   */
  _parsePerformanceStart(args) {
    const [tempo, seed, archetype] = args;
    return MacroMetadata.performanceStart({ tempo, seed, archetype });
  }

  /**
   * @param {Array} args - []
   * @private
   */
  _parsePerformanceEnd(args) {
    return new MacroMetadata({
      type: 'performance_end',
      timestamp: performance.now(),
      data: {}
    });
  }

  /**
   * @param {Array} args - [name, archetype, tension]
   * @private
   */
  _parseSectionBegin(args) {
    const [name, archetype, tension] = args;
    return MacroMetadata.sectionBegin({ name, archetype, tension });
  }

  /**
   * @param {Array} args - [from, to, duration]
   * @private
   */
  _parseSectionTransition(args) {
    const [from, to, duration] = args;
    return MacroMetadata.sectionTransition({ from, to, duration });
  }

  /**
   * @param {Array} args - [name]
   * @private
   */
  _parseSectionEnd(args) {
    const [name] = args;
    return new MacroMetadata({
      type: 'section_end',
      timestamp: performance.now(),
      data: { name }
    });
  }

  /**
   * @param {Array} args - [archetype, blendDuration]
   * @private
   */
  _parseArchetypeChange(args) {
    const [archetype, blendDuration] = args;
    return MacroMetadata.archetypeChange({ archetype, blendDuration });
  }

  /**
   * @param {Array} args - Array of color strings
   * @private
   */
  _parsePaletteChange(args) {
    return MacroMetadata.paletteChange(args);
  }

  /**
   * @param {Array} args - [tension]
   * @private
   */
  _parseNarrativeTension(args) {
    const [tension] = args;
    return MacroMetadata.narrativeChange({ tension, energy: null, emotion: null });
  }

  /**
   * @param {Array} args - [energy]
   * @private
   */
  _parseNarrativeEnergy(args) {
    const [energy] = args;
    return MacroMetadata.narrativeChange({ tension: null, energy, emotion: null });
  }

  /**
   * @param {Array} args - [emotion]
   * @private
   */
  _parseNarrativeEmotion(args) {
    const [emotion] = args;
    return MacroMetadata.narrativeChange({ tension: null, energy: null, emotion });
  }

  // ============ MESO PARSERS ============

  /**
   * @param {Array} args - [id, type, intensity, persistence]
   * @private
   */
  _parseLoopStart(args) {
    const [id, loopType, intensity, persistence] = args;
    return MesoMetadata.loopStart({ id, loopType, intensity, persistence });
  }

  /**
   * @param {Array} args - [id, despawn, duration]
   * @private
   */
  _parseLoopStop(args) {
    const [id, despawn, duration] = args;
    return MesoMetadata.loopStop({ id, despawn, duration });
  }

  /**
   * @param {Array} args - [id, character, harmony, durationBeats]
   * @private
   */
  _parsePhraseBegin(args) {
    const [id, character, harmony, durationBeats] = args;
    return MesoMetadata.phraseBegin({ id, character, harmony, durationBeats });
  }

  /**
   * @param {Array} args - [id]
   * @private
   */
  _parsePhraseEnd(args) {
    const [id] = args;
    return MesoMetadata.phraseEnd(id);
  }

  /**
   * @param {Array} args - [density, brightness?]
   * @private
   */
  _parseTextureChange(args) {
    const [density, brightness] = args;
    return MesoMetadata.textureChange({ density, brightness });
  }

  /**
   * @param {Array} args - [brightness]
   * @private
   */
  _parseTextureBrightness(args) {
    const [brightness] = args;
    return MesoMetadata.textureChange({ density: null, brightness });
  }

  /**
   * @param {Array} args - [quality, tension]
   * @private
   */
  _parseHarmonicShift(args) {
    const [quality, tension] = args;
    return MesoMetadata.harmonicShift({ quality, tension });
  }

  // ============ MICRO PARSERS (Phase 2) ============

  /**
   * @param {Array} args - [intensity, beatNum, barNum]
   * @private
   */
  _parseBeatTrigger(args) {
    const [intensity, beatNum, barNum] = args;
    return MicroMetadata.beatTrigger({ intensity, beatNum, barNum });
  }

  /**
   * @param {Array} args - [loopId, name, intensity]
   * @private
   */
  _parseLoopHit(args) {
    const [id, name, intensity] = args;
    return MicroMetadata.loopHit({ id, name, intensity });
  }
}
