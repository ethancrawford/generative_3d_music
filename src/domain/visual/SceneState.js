const randomSeed = () => Math.floor(Math.random() * 1e9)

/**
 * Tracks the current state of the scene
 */
export class SceneState {
  /**
   * @param {string} initialArchetype - Starting archetype name
   */
  constructor(initialArchetype = 'geometric_void') {
    // What the performance's random choices are derived from. Random until a
    // performance starts with a seed of its own.
    this.seed = randomSeed()

    // Archetype state
    this.currentArchetype = initialArchetype;
    this.targetArchetype = null;  // Set during transitions

    // Transition state
    this.isTransitioning = false;
    this.transitionProgress = 0.0;  // 0.0 to 1.0
    this.transitionStartTime = null;
    this.transitionDuration = 0;

    // Visual properties
    this.palette = ['#1a1a2e', '#16213e', '#0f3460'];  // Default
    this.lightingMood = 'stark';

    // Musical state (updated from metadata)
    this.tension = 0.0;      // 0.0 to 1.0
    this.energy = 0.0;       // 0.0 to 1.0
    this.emotion = null;     // string or null
    this.narrativePhase = 'intro';  // intro, buildup, climax, resolution, outro
  }

  /**
   * Update narrative state from metadata
   * @param {Object} params
   * @param {number} [params.tension]
   * @param {number} [params.energy]
   * @param {string} [params.emotion]
   */
  updateNarrative({ tension, energy, emotion }) {
    if (tension !== null && tension !== undefined) {
      this.tension = Math.max(0, Math.min(1, tension));
    }
    if (energy !== null && energy !== undefined) {
      this.energy = Math.max(0, Math.min(1, energy));
    }
    if (emotion !== null && emotion !== undefined) {
      this.emotion = emotion;
    }
  }

  /**
   * @param {number} [seed] - leave out to get a random one
   */
  setSeed (seed) {
    this.seed = seed ?? randomSeed()
  }

  /**
   * Set narrative phase
   * @param {string} phase
   */
  setNarrativePhase(phase) {
    this.narrativePhase = phase;
  }

  /**
   * Update palette
   * @param {string[]} colors - Array of hex color strings
   */
  setPalette(colors) {
    this.palette = [...colors];
  }

  /**
   * Update lighting mood
   * @param {string} mood
   */
  setLightingMood(mood) {
    this.lightingMood = mood;
  }

  /**
   * Start an archetype transition
   * @param {string} targetArchetype
   * @param {number} duration - Duration in seconds
   */
  startTransition(targetArchetype, duration) {
    this.targetArchetype = targetArchetype;
    this.isTransitioning = true;
    this.transitionProgress = 0.0;
    this.transitionStartTime = performance.now();
    this.transitionDuration = duration;
  }

  /**
   * Update transition progress
   * @param {number} currentTime - Current timestamp
   * @returns {boolean} True if transition is complete
   */
  updateTransition(currentTime) {
    if (!this.isTransitioning) {
      return false;
    }

    const elapsed = (currentTime - this.transitionStartTime) / 1000; // Convert to seconds
    this.transitionProgress = Math.min(1.0, elapsed / this.transitionDuration);

    // Check if complete
    if (this.transitionProgress >= 1.0) {
      this.completeTransition();
      return true;
    }

    return false;
  }

  /**
   * Complete the transition
   */
  completeTransition() {
    this.currentArchetype = this.targetArchetype;
    this.targetArchetype = null;
    this.isTransitioning = false;
    this.transitionProgress = 0.0;
    this.transitionStartTime = null;
  }

  /**
   * Cancel ongoing transition
   */
  cancelTransition() {
    this.targetArchetype = null;
    this.isTransitioning = false;
    this.transitionProgress = 0.0;
    this.transitionStartTime = null;
  }

  /**
   * Get a summary of current state
   * @returns {Object}
   */
  getSummary() {
    return {
      seed: this.seed,
      archetype: this.currentArchetype,
      isTransitioning: this.isTransitioning,
      transitionProgress: this.transitionProgress,
      targetArchetype: this.targetArchetype,
      palette: [...this.palette],
      lightingMood: this.lightingMood,
      narrative: {
        tension: this.tension,
        energy: this.energy,
        emotion: this.emotion,
        phase: this.narrativePhase
      }
    };
  }
}
