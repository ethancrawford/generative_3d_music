import { System } from "../core/system.js";
import { ThreeObject } from "../components/three_object.js";
import { PointLight } from "three";
import { ThreeLight } from "../components/three_light.js";
import { ThreePointLight } from "../components/three_point_light.js";

class ThreePointLightSystem extends System {
  constructor(world, sceneCollection) {
    super(world);
    this.sceneCollection = sceneCollection;
  }

  static get requiredComponents() {
    return [ ThreeObject, ThreeLight, ThreePointLight ];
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
    const threeObjComp = entity.getComponent(ThreeObject);
    const pointLightComp = entity.getComponent(ThreePointLight);

    let light = threeObjComp.object;

    if (!light) {
      light = new PointLight(lightComp.color, lightComp.intensity);
      threeObjComp.object = light;
      this.addToActiveScenes(light);
    }

    light.decay = pointLightComp.decay;
    light.distance = pointLightComp.distance;
  }

  dispose() {
    console.log('[ThreePointLightSystem] Disposing lights');
    this.sceneCollection = null;
    super.dispose();
  }
}

export { ThreePointLightSystem };
