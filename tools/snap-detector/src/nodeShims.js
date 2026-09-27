/**
 * three.js's loader machinery (FileLoader, LoadingManager, etc.) assumes a
 * browser environment even when driven purely through GLTFLoader.parse()
 * against an in-memory buffer - no network request ever happens, but the
 * progress-reporting code path still constructs browser-only globals.
 *
 * This file exists so that dependency is visible and explained in one place
 * rather than discovered as a cryptic ReferenceError. Import it once, before
 * anything from `three/examples/jsm/...`, and only add to it if a future
 * three.js upgrade surfaces another missing global - don't reach for this as
 * a general "silence the error" tool.
 *
 * None of this affects src/geometry/* or src/detect.js, which never touch
 * three.js at all.
 */
if (typeof globalThis.ProgressEvent === 'undefined') {
  globalThis.ProgressEvent = class ProgressEvent {
    constructor(type, init = {}) {
      this.type = type;
      this.lengthComputable = init.lengthComputable ?? false;
      this.loaded = init.loaded ?? 0;
      this.total = init.total ?? 0;
    }
  };
}
