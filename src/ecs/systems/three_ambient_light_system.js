import { System } from "../core/system.js";
import { AmbientLight } from "three";
import { ThreeObject } from "../components/three_object.js";
import { ThreeAmbientLight } from "../components/three_ambient_light.js";
import { ThreeLight } from "../components/three_light.js";

class ThreeAmbientLightSystem extends System {
  constructor(world, sceneCollection) {
    super(world);
    this.sceneCollection = sceneCollection;
  }

  static get requiredComponents() {
    return [ ThreeObject, ThreeLight, ThreeAmbientLight ];
  }

  static get runOn() {
    return ['client'];
  }

  update(deltaTime) {
    for (const entity of this.entities) {
      this.updateAmbientLight(entity);
    }
  }

  addToActiveScenes(light) {
    for (const [_id, scene] of this.sceneCollection) {
      scene.add(light);
    };
  }

  updateAmbientLight(entity) {
    const lightComp = entity.getComponent(ThreeLight);
    const threeObjComp = entity.getComponent(ThreeObject);

    let light = threeObjComp.object;

    if (!light) {
      light = new AmbientLight(lightComp.color, lightComp.intensity);
      threeObjComp.object = light;
      this.addToActiveScenes(light);
    } else {
      // Update existing light properties if needed
      light.color.setHex(lightComp.color);
      light.intensity = lightComp.intensity;
    }
  }

  dispose() {
    console.log('[ThreeAmbientLightSystem] Disposing lights');
    this.sceneCollection = null;
    super.dispose();
  }
}

export { ThreeAmbientLightSystem };
