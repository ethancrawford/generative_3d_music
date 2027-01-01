import { System } from '../core/system.js';
import { DespawnAnimation } from '../components/despawn_animation.js';
import { Transform } from '../components/transform.js';
import { ThreeMesh } from '../components/three_mesh.js';
import { detachFromParent } from '../utils/world_transform.js';

/**
 * DespawnAnimationSystem - drives despawn animations and removes entities
 * when the animation is complete.
 *
 * Registration order: should run BEFORE BehaviourSystem and TransformSystem
 * so that its Transform mutations are the last word before Three.js sync.
 *
 * Supported strategies
 * --------------------
 *  fade_out  opacity 1 ? 0  (relies on material.transparent = true)
 *  shrink    uniform scale ? 0
 *  fall      downward drift + simultaneous fade
 *
 * When an animation completes the entity is removed via world.removeEntity(),
 * which triggers ThreeObjectCleanupSystem to dispose geometry/materials.
 */
export class DespawnAnimationSystem extends System {
  static get requiredComponents() {
    return [DespawnAnimation, Transform, ThreeMesh];
  }

  static get runOn() {
    return ['client'];
  }

  update(deltaTime) {
    // Collect entities to remove after iteration to avoid mutating the set mid-loop
    const toRemove = [];

    for (const entity of this.entities) {
      const anim      = entity.getComponent(DespawnAnimation);
      const transform = entity.getComponent(Transform);
      const threeMesh = entity.getComponent(ThreeMesh);
      const mesh      = threeMesh?.mesh;

      // Capture initial state on the first tick
      if (!anim._initialised) {
        // A falling part comes away from its assembly, so that it drops
        // straight down whatever the assembly's own rotation and scale.
        if (anim.strategy === 'fall') detachFromParent(entity);

        anim._initialScale = { ...transform.scale };
        anim._initialY     = transform.position.y;
        anim._initialised  = true;

        // Ensure transparency is enabled so fade strategies work correctly.
        // The cube factory already sets transparent:true from config, but
        // guard here in case a future object type does not.
        this._forEachMaterial(mesh, material => { material.transparent = true; });
      }

      anim.elapsed += deltaTime;
      const t = Math.min(1, anim.elapsed / anim.duration); // normalised progress 0 ? 1

      switch (anim.strategy) {
        case 'fade_out':
          this._applyFade(mesh, t);
          break;

        case 'shrink':
          this._applyShrink(transform, anim, t);
          break;

        case 'fall':
          this._applyFall(transform, mesh, anim, t);
          break;

        default:
          // Unknown strategy - fall back to instant fade so the entity
          // always gets removed rather than hanging around forever.
          this._applyFade(mesh, t);
          break;
      }

      if (anim.elapsed >= anim.duration) {
        toRemove.push(entity);
      }
    }

    toRemove.forEach(entity => this.world.removeEntity(entity));
  }

  // -- private helpers --------------------------------------------------------

  /**
   * Drive opacity from 1 ? 0.
   * @param {THREE.Mesh|null} mesh
   * @param {number}          t    normalised progress 0?1
   */
  _applyFade(mesh, t) {
    this._forEachMaterial(mesh, material => { material.opacity = 1 - t; });
  }

  /**
   * Visit every material under an object: a loaded model is a group whose
   * meshes hold the materials, not a single mesh.
   * @param {THREE.Object3D|null} object
   * @param {(material: THREE.Material) => void} callback
   */
  _forEachMaterial(object, callback) {
    object?.traverse(child => {
      if (child.material) [child.material].flat().forEach(callback);
    });
  }

  /**
   * Drive uniform scale from initial ? 0.
   * @param {Transform}        transform
   * @param {DespawnAnimation} anim
   * @param {number}           t
   */
  _applyShrink(transform, anim, t) {
    const factor = 1 - t;
    transform.scale.x = anim._initialScale.x * factor;
    transform.scale.y = anim._initialScale.y * factor;
    transform.scale.z = anim._initialScale.z * factor;
  }

  /**
   * Drift downward while simultaneously fading out.
   * @param {Transform}        transform
   * @param {THREE.Mesh|null}  mesh
   * @param {DespawnAnimation} anim
   * @param {number}           t
   */
  _applyFall(transform, mesh, anim, t) {
    // Ease-in fall: drop distance accelerates over the duration
    const fallDistance = 4.0; // world-units to drop over full duration
    transform.position.y = anim._initialY - (t * t) * fallDistance;
    this._applyFade(mesh, t);
  }
}
