import { Mesh, SphereGeometry, MeshLambertMaterial } from "three";
import { ThreeMesh } from "../ecs/components/three_mesh.js";
import { Transform } from "../ecs/components/transform.js";

function createSphere(args) {
  const { position: { x, y, z }, materialArgs = {} } = args;
  const geometry = new SphereGeometry(1, 16, 16);
  const material = createMaterial(materialArgs);
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y, z);
  return mesh;
}

function createComponentSphere(entity, args) {
  const { position: { x, y, z } } = args;
  const mesh = new ThreeMesh();
  mesh.mesh = createSphere(args);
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

function sphereSnapPointDefinitions() {
  return [];
}

export { createSphere, createComponentSphere, sphereSnapPointDefinitions };
