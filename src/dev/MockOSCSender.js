/**
 * Development tool: Send mock OSC messages for testing
 * Simulates messages coming through the WebSocket bridge
 */
import { MODES } from "../state_store.js";

export class MockOSCSender {
  /**
   * @param {OSCSystem} oscSystem - Direct reference to OSCSystem
   */
  constructor(oscSystem) {
    this.oscSystem = oscSystem;
    this.sequenceRunning = false;
    this.sequenceInterval = null;
  }

  /**
   * Send a raw OSC message (simulates WebSocket message)
   * @param {string} address
   * @param  {...any} args
   */
  send(address, ...args) {
    const message = {
      type: 'osc-message',  // This matches what OSCSystem expects from WebSocket
      address,
      args
    };

    console.log(`[MockOSC] Sending: ${address}`, args);

    // Directly call OSCSystem's handler as if it came from WebSocket
    this.oscSystem.handleOSCMessage(message);
  }

  // ========== MACRO MESSAGES ==========

  performanceStart({ tempo = 120, seed = 12345, archetype = 'geometric_void' } = {}) {
    this.send('/macro/performance/start', tempo, seed, archetype);
  }

  performanceEnd() {
    this.send('/macro/performance/end');
  }

  sectionBegin({ name = 'intro', archetype = 'geometric_void', tension = 0.2 } = {}) {
    this.send('/macro/section/begin', name, archetype, tension);
  }

  sectionTransition({ from = 'verse', to = 'chorus', duration = 8.0 } = {}) {
    this.send('/macro/section/transition', from, to, duration);
  }

  sectionEnd(name = 'intro') {
    this.send('/macro/section/end', name);
  }

  archetypeChange({ archetype = 'organic_flow', blendDuration = 16.0 } = {}) {
    this.send('/macro/aesthetic/archetype', archetype, blendDuration);
  }

  paletteChange(colors = ['#ff0000', '#00ff00', '#0000ff']) {
    this.send('/macro/aesthetic/palette', ...colors);
  }

  narrativeTension(tension = 0.5) {
    this.send('/macro/narrative/tension', tension);
  }

  narrativeEnergy(energy = 0.5) {
    this.send('/macro/narrative/energy', energy);
  }

  narrativeEmotion(emotion = 'calm') {
    this.send('/macro/narrative/emotion', emotion);
  }

  // ========== MESO MESSAGES ==========

  loopStart({ id = 'test_loop', loopType = 'melodic', intensity = 0.6, persistence = 'section' } = {}) {
    this.send('/meso/loop/start', id, loopType, intensity, persistence);
  }

  loopStop({ id = 'test_loop', despawn = 'gradual', duration = 4.0 } = {}) {
    this.send('/meso/loop/stop', id, despawn, duration);
  }

  phraseBegin({ id = 'phrase_a', character = 'playful', harmony = 'major', durationBeats = 16 } = {}) {
    this.send('/meso/phrase/begin', id, character, harmony, durationBeats);
  }

  phraseEnd(id = 'phrase_a') {
    this.send('/meso/phrase/end', id);
  }

  textureChange({ density = 'medium', brightness = 0.5 } = {}) {
    this.send('/meso/texture/change', density, brightness);
  }

  harmonicShift({ quality = 'minor', tension = 0.6 } = {}) {
    this.send('/meso/harmony/shift', quality, tension);
  }

  // ========== MICRO MESSAGES (Phase 2) ==========

  beatTrigger({ intensity = 0.8, beatNum = 1, barNum = 1 } = {}) {
    this.send('/micro/beat/trigger', intensity, beatNum, barNum);
  }

  loopHit({ id = 'drums', name = 'snare', intensity = 0.8 } = {}) {
    this.send('/micro/loop/hit', id, name, intensity);
  }

  // ========== EXISTING CONTROL MESSAGES (for testing existing functionality) ==========

  createObject({ type = 'cube', x = 0, y = 0, z = 0 } = {}) {
    this.send('/objects/single/create', type, x, y, z);
  }

  removeObject(id) {
    this.send('/objects/single/remove', id);
  }

  removeAllObjects() {
    this.send('/objects/all/remove');
  }

  setMode(mode = MODES.USER) {
    this.send('/mode/set', mode);
  }

  setCamera({ viewCollection = 'main', viewId = 'default' } = {}) {
    this.send('/cameras/single/set', viewCollection, viewId);
  }

  // ========== TEST SEQUENCES ==========

  /**
   * Run a simple test sequence demonstrating Musical Mode
   */
  async runSimpleSequence() {
    if (this.sequenceRunning) {
      console.warn('[MockOSC] Sequence already running');
      return;
    }

    this.sequenceRunning = true;
    console.log('[MockOSC] Starting simple test sequence...');

    // Performance start
    this.performanceStart({ tempo: 120, seed: 42, archetype: 'geometric_void' });
    await this._wait(1000);

    // Section begin
    this.sectionBegin({ name: 'intro', archetype: 'geometric_void', tension: 0.2 });
    await this._wait(1000);

    // Start a loop
    this.loopStart({ id: 'drums', loopType: 'rhythmic', intensity: 0.7, persistence: 'section' });
    await this._wait(2000);

    // Start another loop
    this.loopStart({ id: 'melody', loopType: 'melodic', intensity: 0.5, persistence: 'section' });
    await this._wait(3000);

    // Increase tension
    this.narrativeTension(0.6);
    await this._wait(2000);

    // Stop first loop
    this.loopStop({ id: 'drums', despawn: 'gradual', duration: 3.0 });
    await this._wait(4000);

    // Transition section
    this.sectionTransition({ from: 'intro', to: 'verse', duration: 8.0 });
    await this._wait(2000);

    // Change archetype
    this.archetypeChange({ archetype: 'organic_flow', blendDuration: 8.0 });
    await this._wait(8000);

    // Stop second loop
    this.loopStop({ id: 'melody', despawn: 'gradual', duration: 4.0 });
    await this._wait(5000);

    // End section
    this.sectionEnd('verse');
    await this._wait(1000);

    // Performance end
    this.performanceEnd();

    this.sequenceRunning = false;
    console.log('[MockOSC] Sequence complete!');
  }

  /**
   * Test existing control functionality (Visual Mode)
   */
  async testControlMessages() {
    console.log('[MockOSC] Testing control messages...');

    // Switch to user mode
    this.setMode(MODES.USER);
    await this._wait(500);

    // Create some objects
    this.createObject({ type: 'cube', x: 0, y: 1, z: 0 });
    await this._wait(500);

    this.createObject({ type: 'sphere', x: 2, y: 1, z: 0 });
    await this._wait(500);

    this.createObject({ type: 'torus', x: -2, y: 1, z: 0 });
    await this._wait(2000);

    // Remove all
    this.removeAllObjects();

    console.log('[MockOSC] Control message test complete!');
  }

  /**
   * Run a sequence that mixes Musical Mode and control messages
   */
  async runMixedSequence() {
    console.log('[MockOSC] Starting mixed sequence...');
    this.sequenceRunning = true;

    // Start performance
    this.performanceStart({ tempo: 120, seed: 42, archetype: 'geometric_void' });
    await this._wait(1000);

    // Start a musical loop (Musical Mode - will trigger generative visuals in Week 2+)
    this.loopStart({ id: 'bass', loopType: 'harmonic', intensity: 0.6, persistence: 'section' });
    await this._wait(2000);

    // Also manually create an object (control message - existing functionality)
    this.createObject({ type: 'cube', x: 0, y: 1, z: -5 });
    await this._wait(2000);

    // Change tension
    this.narrativeTension(0.8);
    await this._wait(2000);

    // Switch modes
    this.setMode(MODES.GENERATIVE);
    await this._wait(2000);

    // Stop loop
    this.loopStop({ id: 'bass', despawn: 'gradual', duration: 3.0 });
    await this._wait(4000);

    // End performance
    this.performanceEnd();

    this.sequenceRunning = false;
    console.log('[MockOSC] Mixed sequence complete!');
  }

  /**
   * Stop any running sequence
   */
  stopSequence() {
    if (this.sequenceInterval) {
      clearInterval(this.sequenceInterval);
      this.sequenceInterval = null;
    }
    this.sequenceRunning = false;
  }

  /**
   * Helper: Wait for milliseconds
   * @param {number} ms
   * @private
   */
  _wait(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
