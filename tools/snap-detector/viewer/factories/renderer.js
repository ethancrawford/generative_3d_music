import { WebGLRenderer } from 'three';

/**
 * Deliberately not reusing the main app's factories/renderer.js: that one
 * pulls in getConfig() from config/default.js, which in turn validates and
 * loads network/OSC/world settings that have nothing to do with this
 * viewer. A single-purpose part-inspection tool doesn't need any of that,
 * so this is a small local equivalent with sensible hardcoded defaults
 * instead. See docs/snap-point-detector-phase-1-plan.md, Section 1.
 */
function createRenderer(container) {
  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setClearColor(0x1a1a1a);
  return renderer;
}

export { createRenderer };
