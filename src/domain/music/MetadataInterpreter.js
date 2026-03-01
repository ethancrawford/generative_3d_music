import { OSCMessageParser } from './OSCMessageParser.js';

/**
 * Service: Interprets incoming OSC messages and emits domain events
 */
export class MetadataInterpreter {
  /**
   * @param {EventBus} eventBus
   */
  constructor(eventBus) {
    this.eventBus = eventBus;
    this.parser = new OSCMessageParser();
    this.isEnabled = true;

    // Statistics for debugging
    this.stats = {
      messagesReceived: 0,
      messagesParsed: 0,
      messagesIgnored: 0,
      parseErrors: 0
    };
  }

  /**
   * Process an incoming OSC message
   * @param {Object} message
   * @param {string} message.address
   * @param {Array} message.args
   */
  processMessage(message) {
    if (!this.isEnabled) {
      return;
    }

    this.stats.messagesReceived++;

    // Parse OSC message into metadata
    const metadata = this.parser.parse(message);

    if (!metadata) {
      this.stats.messagesIgnored++;
      return;
    }

    this.stats.messagesParsed++;

    // Emit domain event based on metadata level
    this._emitMetadataEvent(metadata);
  }

  /**
   * Emit appropriate event based on metadata level and type
   * @param {MacroMetadata|MesoMetadata|MicroMetadata} metadata
   * @private
   */
  _emitMetadataEvent(metadata) {
    // Emit level-specific event
    const levelEvent = `music:${metadata.level.toLowerCase()}`;
    this.eventBus.emit(levelEvent, metadata);

    // Emit type-specific event for granular subscriptions
    const typeEvent = `music:${metadata.level.toLowerCase()}:${metadata.type}`;
    this.eventBus.emit(typeEvent, metadata);

    // Also emit general music metadata event
    this.eventBus.emit('music:metadata', metadata);

    // Log for development
    if (import.meta.env?.DEV) {
      console.log(`[MetadataInterpreter] ${typeEvent}`, metadata.data);
    }
  }

  /**
   * Enable/disable interpretation
   * @param {boolean} enabled
   */
  setEnabled(enabled) {
    this.isEnabled = enabled;
    console.log(`[MetadataInterpreter] ${enabled ? 'Enabled' : 'Disabled'}`);
  }

  /**
   * Get statistics
   * @returns {Object}
   */
  getStats() {
    return { ...this.stats };
  }

  /**
   * Reset statistics
   */
  resetStats() {
    this.stats = {
      messagesReceived: 0,
      messagesParsed: 0,
      messagesIgnored: 0,
      parseErrors: 0
    };
  }
}
