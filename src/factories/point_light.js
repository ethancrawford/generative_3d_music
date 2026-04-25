import { ThreeObject } from "../ecs/components/three_object";
import { ThreeLight } from "../ecs/components/three_light";
import { ThreePointLight } from "../ecs/components/three_point_light";
import { Transform } from "../ecs/components/transform";

function createComponentPointLight(entity, args) {
  const { color, intensity, position, distance } = args;
  entity.addComponent(new ThreeObject())
    .addComponent(new ThreeLight({ color, intensity }))
    .addComponent(new ThreePointLight({ distance }))
    .addComponent(new Transform(position.x, position.y, position.z))
  return entity;
}

export { createComponentPointLight };
