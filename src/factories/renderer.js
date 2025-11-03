import * as THREE from "three";
import { getConfig } from "../../config/default.js";

function createRenderer() {
  const config = {
    antialias: getConfig('rendering.renderer.antialias'),
    clearColor: getConfig('rendering.renderer.clearColor'),
    physicallyCorrectLights: getConfig('rendering.renderer.physicallyCorrectLights'),
    shadowsEnabled: getConfig('rendering.shadows.enabled'),
    shadowType: getConfig('rendering.shadows.type'),
  };
  const renderer = new THREE.WebGLRenderer({ antialias: config.antialias });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = config.shadowsEnabled;

  // Map shadow type string to THREE constant
  const shadowTypes = {
    'Basic': THREE.BasicShadowMap,
    'PCF': THREE.PCFShadowMap,
    'PCFSoft': THREE.PCFSoftShadowMap,
    'VSM': THREE.VSMShadowMap,
  };
  renderer.shadowMap.type = shadowTypes[config.shadowType] || THREE.PCFSoftShadowMap;

  renderer.setClearColor(config.clearColor);
  renderer.physicallyCorrectLights = config.physicallyCorrectLights;

  return renderer;
}

export { createRenderer };
