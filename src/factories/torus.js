import { Mesh, TorusGeometry, MeshLambertMaterial, Vector3 } from "three";
import { ThreeMesh } from "../ecs/components/three_mesh.js";
import { Transform } from "../ecs/components/transform.js";

function createTorus(args) {
  const { position: { x, y, z }, materialArgs = {} } = args;
  const geometry = new TorusGeometry(1, 0.4, 8, 16);
  const material = createMaterial(materialArgs);
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y, z);
  return mesh;
}

function createComponentTorus(entity, args) {
  const { position: { x, y, z } } = args;
  const mesh = new ThreeMesh();
  mesh.mesh = createTorus(args);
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

function torusSnapPointDefinitions(count = 8, radius = 1.5) {
  const snapPoints = []

  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;

    snapPoints.push({
      pos: new Vector3(x, y, 0),
      normal:  new Vector3(Math.cos(angle), Math.sin(angle), 0),
      type: "radial"
    });
  }

  return snapPoints
}

export { createTorus, createComponentTorus, torusSnapPointDefinitions };
