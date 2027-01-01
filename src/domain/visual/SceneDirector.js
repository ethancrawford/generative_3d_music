import { SceneState } from './SceneState.js';
import { SceneArchetype } from './SceneArchetype.js';

/**
 * Service: Manages scene state, archetypes, and transitions
 */
export class SceneDirector {
  /**
   * @param {EventBus} eventBus
   * @param {ObjectLibrary} objectLibrary
   * @param {string} initialArchetype
   */
  constructor(eventBus, objectLibrary, initialArchetype = 'geometric_void') {
    this.eventBus = eventBus;
    this.objectLibrary = objectLibrary;

    // Scene state
    this.state = new SceneState(initialArchetype);
    this.isInitialScene = true

    // Archetype registry
    this.archetypes = new Map();

    // Configuration
    this.config = {
      persistenceAffinityThreshold: 0.5  // Objects with >= this affinity stay during transitions
    };

    this._setupListeners();
  }

  /**
   * Load archetype definitions
   * @param {Object[]} definitions
   */
  loadArchetypes(definitions) {
    definitions.forEach(def => {
      const archetype = new SceneArchetype(def);
      this.archetypes.set(archetype.name, archetype);
      console.log(`[SceneDirector] Loaded archetype: ${archetype.name}`);
    });

    // Set initial archetype palette
    const initialArchetype = this.archetypes.get(this.state.currentArchetype);
    if (initialArchetype) {
      this.state.setPalette(initialArchetype.defaultPalette);
      this.state.setLightingMood(initialArchetype.lightingMood);
    }
  }

  /**
   * Setup event listeners
   * @private
   */
  _setupListeners() {
    // Listen for macro narrative changes
    this.unsubscribeNarrative = this.eventBus.subscribe(
      'music:macro:narrative_change',
      this._handleNarrativeChange.bind(this)
    );

    // Listen for archetype changes
    this.unsubscribeArchetype = this.eventBus.subscribe(
      'music:macro:archetype_change',
      this._handleArchetypeChange.bind(this)
    );

    // Listen for palette changes
    this.unsubscribePalette = this.eventBus.subscribe(
      'music:macro:palette_change',
      this._handlePaletteChange.bind(this)
    );

    // Listen for section changes
    this.unsubscribeSection = this.eventBus.subscribe(
      'music:macro:section_begin',
      this._handleSectionBegin.bind(this)
    );

    // Listen for performance start
    this.unsubscribePerformanceStart = this.eventBus.subscribe(
      'music:macro:performance_start',
      this._handlePerformanceStart.bind(this)
    );

    // Listen for performance end
    this.unsubscribePerformanceEnd = this.eventBus.subscribe(
      'music:macro:performance_end',
      this._handlePerformanceEnd.bind(this)
    );
  }

  /**
   * Handle narrative change
   * @param {Object} metadata
   * @private
   */
  _handleNarrativeChange(metadata) {
    this.state.updateNarrative(metadata.data);
    this.eventBus.emit('scene:state:updated', this.state.getSummary());
  }

  /**
   * Handle archetype change
   * @param {Object} metadata
   * @private
   */
  _handleArchetypeChange(metadata) {
    const { archetype, blendDuration } = metadata.data;
    this.changeArchetype(archetype, blendDuration);
  }

  /**
   * Handle palette change
   * @param {Object} metadata
   * @private
   */
  _handlePaletteChange(metadata) {
    this.state.setPalette(metadata.data.colors);
    this.eventBus.emit('scene:state:updated', this.state.getSummary());
  }

  /**
   * Handle section begin
   * @param {Object} metadata
   * @private
   */
  _handleSectionBegin(metadata) {
    const { name } = metadata.data;
    // Infer narrative phase from section name if possible
    const phaseMap = {
      'intro': 'intro',
      'verse': 'buildup',
      'chorus': 'climax',
      'bridge': 'buildup',
      'outro': 'resolution'
    };

    const phase = phaseMap[name.toLowerCase()] || this.state.narrativePhase;
    this.state.setNarrativePhase(phase);
  }

  /**
   * Handle performance start
   * @param {Object} metadata
   * @private
   */
  _handlePerformanceStart(metadata) {
    const { archetype, seed } = metadata.data
    this.state.setSeed(seed)

    if (archetype && this.archetypes.has(archetype)) {
      // Set archetype immediately (no transition)
      this.changeArchetype(archetype, 0);
    }
  }

  _handlePerformanceEnd(metadata) {
  }

  /**
   * Change to a new archetype
   * @param {string} archetypeName
   * @param {number} blendDuration - Transition duration in seconds
   */
  changeArchetype(archetypeName, blendDuration = 8.0) {
    const targetArchetype = this.archetypes.get(archetypeName);

    if (!targetArchetype) {
      console.warn(`[SceneDirector] Unknown archetype: ${archetypeName}`);
      return;
    }

    if (this.state.currentArchetype === archetypeName && !this.isInitialScene) {
      console.log(`[SceneDirector] Already in archetype: ${archetypeName}`);
      this.isInitialScene = false
      return;
    }

    if (blendDuration === 0) {
      // Immediate change (no transition)
      const previousArchetype = this.state.currentArchetype;
      this.state.currentArchetype = archetypeName;
      this.state.setPalette(targetArchetype.defaultPalette);
      this.state.setLightingMood(targetArchetype.lightingMood);

      console.log(`[SceneDirector] Instant archetype change: ${archetypeName}`);
      this.eventBus.emit('scene:archetype:changed', {
        from: previousArchetype,
        to: archetypeName,
        duration: 0
      });
      this.eventBus.emit('scene:state:updated', this.state.getSummary());
      return;
    }

    // Start transition
    this.state.startTransition(archetypeName, blendDuration);

    console.log(
      `[SceneDirector] Starting transition: ${this.state.currentArchetype} ? ${archetypeName} (${blendDuration}s)`
    );

    this.eventBus.emit('scene:transition:started', {
      from: this.state.currentArchetype,
      to: archetypeName,
      duration: blendDuration
    });

    // Mark existing objects for potential removal
    this._evaluateObjectsPersistence(archetypeName);
  }

  /**
   * Evaluate which existing objects should persist during transition
   * @param {string} targetArchetypeName
   * @private
   */
  _evaluateObjectsPersistence(_targetArchetypeName) {
    // Object persistence evaluation during archetype transitions is delegated to
    // ProceduralGenerationSystem, which has direct access to world entities.
    // SceneDirector is a domain service and intentionally has no reference to the world.
  }

  /**
   * Update transition (called each frame)
   * @param {number} deltaTime - Time since last frame
   */
  update(deltaTime) {
    if (!this.state.isTransitioning) {
      return;
    }

    const complete = this.state.updateTransition(performance.now());

    if (complete) {
      // Transition complete
      const targetArchetype = this.archetypes.get(this.state.currentArchetype);

      // Update palette and lighting to target
      this.state.setPalette(targetArchetype.defaultPalette);
      this.state.setLightingMood(targetArchetype.lightingMood);

      console.log(`[SceneDirector] Transition complete: ${this.state.currentArchetype}`);

      this.eventBus.emit('scene:transition:completed', {
        archetype: this.state.currentArchetype
      });
      this.eventBus.emit('scene:archetype:changed', {
        archetype: this.state.currentArchetype
      });
      this.eventBus.emit('scene:state:updated', this.state.getSummary());
    }
  }

  /**
   * Filter objects by current archetype
   * @param {Object[]} candidateObjects - Array of object metadata
   * @returns {Object[]} Filtered and sorted by fit score
   */
  filterObjectsByArchetype(candidateObjects) {
    const currentArchetype = this.archetypes.get(this.state.currentArchetype);

    if (!currentArchetype) {
      return candidateObjects;
    }

    // Score and filter objects
    const scoredObjects = candidateObjects
      .map(obj => ({
        object: obj,
        score: currentArchetype.scoreObject(obj)
      }))
      .filter(item => item.score > 0)
      .sort((a, b) => b.score - a.score);  // Highest score first

    return scoredObjects.map(item => item.object);
  }

  /**
   * Apply archetype-specific modifiers to placement params
   * @param {string} objectType - Object type ID
   * @param {Object} placementParams - Original placement parameters
   * @returns {Object} Modified placement parameters
   */
  applyArchetypeModifiers(objectType, placementParams) {
    const currentArchetype = this.archetypes.get(this.state.currentArchetype);

    if (!currentArchetype) {
      return placementParams;
    }

    // Use archetype's preferred placement style if not specified
    if (!placementParams.placement) {
      placementParams.placement = currentArchetype.placementStyle;
    }

    // Apply archetype's placement params as defaults
    const region = placementParams.region || {};
    const archetypeParams = currentArchetype.placementParams || {};

    return {
      ...placementParams,
      region: {
        ...archetypeParams,
        ...region  // User-specified region overrides archetype defaults
      }
    };
  }

  /**
   * Get current palette
   * @returns {string[]}
   */
  getCurrentPalette() {
    return [...this.state.palette];
  }

  /**
   * Get current lighting mood
   * @returns {string}
   */
  getCurrentLightingMood() {
    return this.state.lightingMood;
  }

  /**
   * Get current archetype
   * @returns {SceneArchetype|null}
   */
  getCurrentArchetype() {
    return this.archetypes.get(this.state.currentArchetype) || null;
  }

  /**
   * Check if currently transitioning
   * @returns {boolean}
   */
  isTransitioning() {
    return this.state.isTransitioning;
  }

  /**
   * Get scene state summary
   * @returns {Object}
   */
  getState() {
    return this.state.getSummary();
  }

  /**
   * Get statistics
   * @returns {Object}
   */
  getStats() {
    return {
      currentArchetype: this.state.currentArchetype,
      archetypesLoaded: this.archetypes.size,
      isTransitioning: this.state.isTransitioning,
      transitionProgress: this.state.transitionProgress,
      narrative: {
        tension: this.state.tension,
        energy: this.state.energy,
        emotion: this.state.emotion,
        phase: this.state.narrativePhase
      }
    };
  }

  /**
   * Cleanup - releases all event subscriptions.
   */
  dispose() {
    if (this.unsubscribeNarrative) this.unsubscribeNarrative();
    if (this.unsubscribeArchetype) this.unsubscribeArchetype();
    if (this.unsubscribePalette) this.unsubscribePalette();
    if (this.unsubscribeSection) this.unsubscribeSection();
    if (this.unsubscribePerformanceStart) this.unsubscribePerformanceStart();
    if (this.unsubscribePerformanceEnd) this.unsubscribePerformanceEnd();
  }

  /** @deprecated Use dispose() */
  destroy() {
    this.dispose();
  }
}
