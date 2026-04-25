import { System } from '../core/system.js';
import { ThreeObject } from '../components/three_object.js';
import { ThreeLight } from '../components/three_light.js';
import { ThreeAmbientLight } from '../components/three_ambient_light.js';
import { ThreeDirectionalLight } from '../components/three_directional_light.js';
import { ThreePointLight } from '../components/three_point_light.js';
import { config } from '../../../config/default.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Extract normalised R, G, B components from a packed hex integer (e.g. 0xff8833).
 * @param {number} hex
 * @returns {{ r: number, g: number, b: number }}
 */
function hexToRgb(hex) {
  return {
    r: ((hex >> 16) & 0xff) / 255,
    g: ((hex >>  8) & 0xff) / 255,
    b: ( hex        & 0xff) / 255,
  };
}

/**
 * Pack normalised R, G, B into a hex integer.
 * Components are clamped to [0, 1].
 * @param {number} r
 * @param {number} g
 * @param {number} b
 * @returns {number}
 */
function rgbToHex(r, g, b) {
  return (
    (Math.round(Math.min(1, Math.max(0, r)) * 255) << 16) |
    (Math.round(Math.min(1, Math.max(0, g)) * 255) <<  8) |
     Math.round(Math.min(1, Math.max(0, b)) * 255)
  );
}

/**
 * Linear interpolation between two scalars.
 * @param {number} a
 * @param {number} b
 * @param {number} t - Clamped to [0, 1] before use
 * @returns {number}
 */
function lerp(a, b, t) {
  return a + (b - a) * Math.min(1, Math.max(0, t));
}

/**
 * Determine which role slot ('ambient' | 'directional' | 'accent') an entity
 * fills by checking which light-type marker component it carries.
 * Returns null if the entity is not a recognised light type.
 * @param {import('../core/entity.js').Entity} entity
 * @returns {'ambient'|'directional'|'accent'|null}
 */
function lightRole(entity) {
  if (entity.hasComponent(ThreeAmbientLight))     return 'ambient';
  if (entity.hasComponent(ThreeDirectionalLight)) return 'directional';
  if (entity.hasComponent(ThreePointLight))       return 'accent';
  return null;
}

// ---------------------------------------------------------------------------
// System
// ---------------------------------------------------------------------------

/**
 * Interpolates ThreeLight component values (color, intensity) toward the
 * targets defined in the active lighting mood profile.
 *
 * Architecture:
 *  - Subscribes to 'scene:lighting:mood_changed' (emitted by SceneDirectorSystem)
 *    to know when to switch target profile.
 *  - Each frame, for every light entity, lerps current -> target colour and
 *    intensity using a configurable speed from config.lightingMoods.lerpSpeed.
 *  - The existing Three*LightSystems (Ambient / Directional / Point) remain
 *    unchanged - they simply sync whatever values are in the components to the
 *    Three.js scene.  LightingMoodSystem only writes to components; it never
 *    touches Three.js objects directly.
 *
 * requiredComponents: ThreeObject + ThreeLight
 * The system then further checks for ThreeAmbientLight / ThreeDirectionalLight /
 * ThreePointLight markers to determine each entity's role slot.
 */
export class LightingMoodSystem extends System {
  /**
   * @param {import('../core/world.js').World} world
   * @param {import('../../event_bus.js').EventBus} eventBus
   */
  constructor(world, eventBus) {
    super(world);
    this.eventBus = eventBus;

    const moodCfg = config.lightingMoods;
    this._profiles  = moodCfg.profiles;
    this._lerpSpeed = moodCfg.lerpSpeed ?? 2.0;

    // Initialise target to the default archetype's mood ('stark')
    const defaultMood = config.scene?.defaultArchetype
      ? this._moodForArchetype(config.scene.defaultArchetype)
      : 'stark';
    this._activeMood = defaultMood;

    this.registerSubscription(
      eventBus.subscribe('scene:lighting:mood_changed', ({ to }) => {
        this._activeMood = to;
      })
    );
  }

  static get requiredComponents() {
    return [ThreeObject, ThreeLight];
  }

  static get runOn() {
    return ['client'];
  }

  // ---------------------------------------------------------------------------
  // Per-frame update
  // ---------------------------------------------------------------------------

  /**
   * @param {number} deltaTime - Seconds since last frame
   */
  update(deltaTime) {
    const profile = this._profiles[this._activeMood];
    if (!profile) return;

    const t = Math.min(1, this._lerpSpeed * deltaTime);

    for (const entity of this.entities) {
      const role = lightRole(entity);
      if (!role) continue;

      const target = profile[role];
      if (!target) continue;

      const lightComp = entity.getComponent(ThreeLight);
      this._lerpLightComponent(lightComp, target, t);
    }
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  /**
   * Lerp a ThreeLight component's color and intensity toward the target values.
   * @param {ThreeLight} comp
   * @param {{ color: number, intensity: number }} target
   * @param {number} t - Lerp factor [0, 1]
   * @private
   */
  _lerpLightComponent(comp, target, t) {
    // Interpolate colour in linear RGB space
    const current = hexToRgb(comp.color ?? 0xffffff);
    const tgt     = hexToRgb(target.color);
    comp.color = rgbToHex(
      lerp(current.r, tgt.r, t),
      lerp(current.g, tgt.g, t),
      lerp(current.b, tgt.b, t),
    );

    // Interpolate intensity
    comp.intensity = lerp(comp.intensity ?? 1, target.intensity, t);
  }

  /**
   * Derive a mood name from an archetype name using the loaded profiles.
   * Falls back to 'stark' if no match.
   * @param {string} _archetypeName - Unused for now; kept for future mapping
   * @returns {string}
   * @private
   */
  _moodForArchetype(_archetypeName) {
    // The mood is set on the SceneDirector when archetypes load, then
    // propagated via scene:lighting:mood_changed.  This is just a fallback
    // for the initial state before the first event arrives.
    return Object.keys(this._profiles)[0] ?? 'stark';
  }

  dispose() {
    this.eventBus = null;
    super.dispose();
  }
}
