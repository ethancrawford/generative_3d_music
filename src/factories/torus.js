import { Mesh, TorusGeometry, MeshLambertMaterial, Vector3 } from "three";
import { ThreeObject } from "../ecs/components/three_object.js";
import { ThreeMesh } from "../ecs/components/three_mesh.js";
import { Transform } from "../ecs/components/transform.js";
import { getConfig } from "../../config/default.js";

function createTorus(args) {
  const { position: { x, y, z }, materialArgs = {} } = args;
  const dimensions = getConfig('primitives.torus');
  const geometry = new TorusGeometry(
    dimensions.radius, dimensions.tube, dimensions.radialSegments, dimensions.tubularSegments
  );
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

  const threeObj = new ThreeObject();
  threeObj.object = mesh.mesh;

  entity.addComponent(new Transform(x, y, z))
        .addComponent(mesh)
        .addComponent(threeObj);
  return entity;
}

function createMaterial(materialArgs) {
  const defaults = {
    color: getConfig('primitives.materials.defaultColor'),
    transparent: getConfig('primitives.materials.transparent'),
    opacity: getConfig('primitives.materials.opacity'),
  };

  const randomColour = Math.floor(Math.random() * 0xFFFFFF);
  const {
    color = defaults.color || randomColour,
    transparent = defaults.transparent,
    opacity = defaults.opacity,
    ...otherArgs
  } = materialArgs;

  const material = new MeshLambertMaterial({
    color,
    transparent,
    opacity,
    ...otherArgs
  });

  return material;
}

function torusSnapPointDefinitions(count = 8, radius = 1.5) {
  const snapPoints = []

  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;

    snapPoints.push({
      position: new Vector3(x, y, 0),
      normal:  new Vector3(Math.cos(angle), Math.sin(angle), 0),
      type: "radial"
    });
  }

  return snapPoints
}

export { createTorus, createComponentTorus, torusSnapPointDefinitions };
