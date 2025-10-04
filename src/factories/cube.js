import { Mesh, BoxGeometry, MeshLambertMaterial, Vector3 } from "three";
import { ThreeMesh } from "../ecs/components/three_mesh.js";
import { Transform } from "../ecs/components/transform.js";

function createCube(args) {
  const { position: { x, y, z }, materialArgs = {} } = args;
  const geometry = new BoxGeometry(2, 2, 2);
  const material = createMaterial(materialArgs);
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y, z);
  return mesh;
}

function createComponentCube(entity, args) {
  const { position: { x, y, z } } = args;
  const mesh = new ThreeMesh();
  mesh.mesh = createCube(args);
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

function cubeSnapPointDefinitions() {
  return [
    { pos: new Vector3(0, 1, 0), normal: new Vector3(0, 1, 0), type: "face" },
    { pos: new Vector3(0, -1, 0), normal: new Vector3(0, -1, 0), type: "face" },
    { pos: new Vector3(1, 0, 0), normal: new Vector3(1, 0, 0), type: "face" },
    { pos: new Vector3(-1, 0, 0), normal: new Vector3(-1, 0, 0), type: "face" },
    { pos: new Vector3(0, 0, 1), normal: new Vector3(0, 0, 1), type: "face" },
    { pos: new Vector3(0, 0, -1), normal: new Vector3(0, 0, -1), type: "face" },
  ]
}

export { createCube, createComponentCube, cubeSnapPointDefinitions };
