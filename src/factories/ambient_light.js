import { ThreeObject } from "../ecs/components/three_object";
import { ThreeLight } from "../ecs/components/three_light";
import { ThreeAmbientLight } from "../ecs/components/three_ambient_light";

function createComponentAmbientLight(entity, args) {
  const { color, intensity } = args;
  entity.addComponent(new ThreeObject())
    .addComponent(new ThreeLight({ color, intensity }))
    .addComponent(new ThreeAmbientLight());
  return entity;
}

export { createComponentAmbientLight };
