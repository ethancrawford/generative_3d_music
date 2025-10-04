import { Mesh, CylinderGeometry, MeshLambertMaterial, Vector3 } from "three";
import { ThreeMesh } from "../ecs/components/three_mesh.js";
import { Transform } from "../ecs/components/transform.js";

function createCylinder(args) {
  const { position: { x, y, z }, materialArgs = {} } = args;
  const geometry = new CylinderGeometry(1, 1, 2, 16);
  const material = createMaterial(materialArgs);
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y, z);
  return mesh;
}

function createComponentCylinder(entity, args) {
  const { position: { x, y, z } } = args;
  const mesh = new ThreeMesh();
  mesh.mesh = createCylinder(args);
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

function cylinderSnapPointDefinitions() {
  return [
    { pos: new Vector3(0, 1, 0), normal: new Vector3(0, 1, 0), type: "circular" },
    { pos: new Vector3(0, -1, 0), normal: new Vector3(0, -1, 0), type: "circular" },
  ]
}

export { createCylinder, createComponentCylinder, cylinderSnapPointDefinitions };
