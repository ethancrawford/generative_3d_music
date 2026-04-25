import { ThreeObject } from "../ecs/components/three_object";
import { ThreeLight } from "../ecs/components/three_light";
import { ThreeDirectionalLight } from "../ecs/components/three_directional_light";
import { ThreeLightShadow } from "../ecs/components/three_light_shadow";
import { ThreeDirectionalLightTarget } from "../ecs/components/three_directional_light_target";
import { Transform } from "../ecs/components/transform";

function createComponentDirectionalLight(entity, args) {
  const { color, intensity, position } = args;
  entity.addComponent(new ThreeObject())
    .addComponent(new ThreeLight({ color, intensity }))
    .addComponent(new ThreeDirectionalLight())
    .addComponent(new ThreeDirectionalLightTarget())
    .addComponent(new ThreeLightShadow())
    .addComponent(new Transform(position.x, position.y, position.z))
  return entity;
}

export { createComponentDirectionalLight };
