import { System } from '../core/system.js';
import { SpawnAnimation } from '../components/spawn_animation.js';
import { ThreeMesh } from '../components/three_mesh.js';

/**
 * Fades in newly-appeared meshes (currently used for the
 * placeholder->model swap, but generic to any future "thing appears"
 * case). Once an animation completes, this system stops tracking the
 * entity via its own removeEntity() (not world.removeEntity()) - the
 * SpawnAnimation component is left in place but inert; nothing else
 * reads it.
 */
export class SpawnAnimationSystem extends System {
  static get requiredComponents() {
    return [SpawnAnimation, ThreeMesh];
  }

  static get runOn() {
    return ['client'];
  }

  update(deltaTime) {
    const toUntrack = [];

    for (const entity of this.entities) {
      const anim = entity.getComponent(SpawnAnimation);
      const mesh = entity.getComponent(ThreeMesh)?.mesh;

      anim.elapsed += deltaTime;
      const t = Math.min(1, anim.elapsed / anim.duration);

      this._applyFadeIn(mesh, t); // only strategy for now

      if (anim.elapsed >= anim.duration) {
        toUntrack.push(entity);
      }
    }

    // Remove the component too: otherwise the entity still matches this system,
    // and adding any other component to it would replay the last frame.
    toUntrack.forEach(entity => {
      entity.removeComponent(SpawnAnimation);
      this.removeEntity(entity);
    });
  }

  /**
   * Ramps opacity 0->1 across every material found by traversal, so this
   * works uniformly for a single-mesh primitive or a multi-material
   * loaded model.
   * @private
   */
  _applyFadeIn(mesh, t) {
    if (!mesh) return;

    mesh.traverse(child => {
      if (!child.material) return;
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      materials.forEach(mat => { mat.opacity = t; });
    });
  }
}
