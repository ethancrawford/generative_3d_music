import { System } from "../core/system.js";
import { PointLight } from "three";
import { ThreeLight } from "../components/three_light.js";
import { ThreePointLight } from "../components/three_point_light.js";

class ThreePointLightSystem extends System {
  constructor(world, sceneCollection) {
    super(world);
    this.sceneCollection = sceneCollection;
    this.lightObjects = new Map();
  }

  static get requiredComponents() {
    return [ ThreeLight, ThreePointLight ];
  }

  static get runOn() {
    return ['client'];
  }

  update(deltaTime) {
    for (const entity of this.entities) {
      this.updatePointLight(entity);
    }
  }

  addToActiveScenes(light) {
    for (const [_id, scene] of this.sceneCollection) {
      scene.add(light);
    };
  }

  updatePointLight(entity) {
    const lightComp = entity.getComponent(ThreeLight);
    const pointLightComp = entity.getComponent(ThreePointLight);

    let light = this.lightObjects.get(entity.id);
    if (!light) {
      light = new PointLight(lightComp.color, lightComp.intensity);
      this.lightObjects.set(entity.id, light);
      this.addToActiveScenes(light);
    }

    light.decay = pointLightComp.decay;
    light.distance = pointLightComp.distance;
  }

  dispose() {
    console.log('[ThreePointLightSystem] Disposing lights');

    // Clean up lights
    for (const [_id, light] of this.lightObjects) {
      for (const [_, scene] of this.sceneCollection) {
        scene.remove(light);
      }
    }
    this.lightObjects.clear();
    this.sceneCollection = null;

    super.dispose();
  }
}

export { ThreePointLightSystem };
