import { Scene, Color, AmbientLight, DirectionalLight } from 'three';

function createScene() {
  const scene = new Scene();
  scene.background = new Color(0x1a1a1a);

  scene.add(new AmbientLight(0xffffff, 0.6));

  const keyLight = new DirectionalLight(0xffffff, 0.9);
  keyLight.position.set(5, 10, 7);
  scene.add(keyLight);

  return scene;
}

export { createScene };
