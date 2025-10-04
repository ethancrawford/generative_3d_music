import { Mesh, ConeGeometry, MeshLambertMaterial } from "three";
import { ThreeMesh } from "../ecs/components/three_mesh.js";
import { Transform } from "../ecs/components/transform.js";

function createCone(args) {
  const { position: { x, y, z }, materialArgs = {} } = args;
  const geometry = new ConeGeometry(1, 2, 16);
  const material = createMaterial(materialArgs);
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y, z);
  return mesh;
}

function createComponentCone(entity, args) {
  const { position: { x, y, z } } = args;
  const mesh = new ThreeMesh();
  mesh.mesh = createCone(args);
  mesh.mesh.userData.entityId = entity.id;
  entity.addComponent(new Transform(x, y, z))
        .addComponent(mesh);
  return entity;
}

function createMaterial(materialArgs) {
  const randomColour = Math.floor(Math.random() * 0xFFFFFF);
  const { color = randomColour, ...otherArgs } = materialArgs;
  const material = new MeshLambertMaterial({ color, ...otherArgs })
  return material;
}

function coneSnapPointDefinitions() {
  return [];
}

export { createCone, createComponentCone, coneSnapPointDefinitions };
