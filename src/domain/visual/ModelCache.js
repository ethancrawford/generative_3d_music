import { Box3, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/**
 * Loads and caches glTF model templates for cloning at spawn time.
 *
 * getOrLoad() is the single entry point for both preload-at-startup and
 * load-on-demand usage: the first caller for a given path triggers the
 * actual load, and every caller (concurrent or later) shares the same
 * cached Promise. "Preload" is simply calling this ahead of time for
 * every known model path - there is no separate on-demand code path.
 */
export class ModelCache {
  constructor() {
    this.loader = new GLTFLoader();
    this.cache = new Map();    // path -> Promise<{ scene, boundingSize }>
    this.resolved = new Map(); // path -> { boundingSize } - sync-readable once loaded once
  }

  /**
   * @param {string} path
   * @param {[number,number,number]} [authoredBoundingSize] - Precomputed
   *   local-space bounding size (e.g. from the offline extraction
   *   script). Used instead of a runtime measurement when provided.
   * @returns {Promise<{ scene: THREE.Group, boundingSize: THREE.Vector3 }>}
   */
  getOrLoad(path, authoredBoundingSize = null) {
    if (!this.cache.has(path)) {
      const promise = this.loader.loadAsync(path).then(gltf => {
        const boundingSize = authoredBoundingSize
          ? new Vector3(...authoredBoundingSize)
          : this._measureBoundingSize(gltf.scene);

        this.resolved.set(path, { boundingSize });
        return { scene: gltf.scene, boundingSize };
      });
      this.cache.set(path, promise);
    }
    return this.cache.get(path);
  }

  /**
   * Synchronously returns a previously-resolved bounding size for path,
   * or null if it hasn't loaded (even once) yet. Lets a placeholder
   * benefit from an earlier runtime measurement even when no
   * boundingSize was authored in object-library.json.
   */
  getKnownBoundingSize(path) {
    return this.resolved.get(path)?.boundingSize ?? null;
  }

  isReady(path) {
    return this.cache.has(path);
  }

  /**
   * Preload every given path. Intended to be awaited once at startup,
   * ahead of a performance.
   * @param {{ path: string, boundingSize?: number[] }[]} modelRefs
   */
  async preloadAll(modelRefs) {
    await Promise.all(
      modelRefs.map(({ path, boundingSize }) => this.getOrLoad(path, boundingSize))
    );
  }

  /**
   * Fallback measurement used when a model has no authored boundingSize
   * yet. Cached in-memory for this session only - not written back to
   * object-library.json; the offline script is the source of truth for
   * persisted values.
   * @private
   */
  _measureBoundingSize(scene) {
    const box = new Box3().setFromObject(scene);
    const size = new Vector3();
    box.getSize(size);
    return size;
  }
}
