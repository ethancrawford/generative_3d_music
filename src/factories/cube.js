import { Mesh, BoxGeometry, MeshLambertMaterial, Vector3 } from "three";
import { ThreeObject } from "../ecs/components/three_object.js";
import { ThreeMesh } from "../ecs/components/three_mesh.js";
import { Transform } from "../ecs/components/transform.js";
import { getConfig } from "../../config/default.js";

function createCube(args) {
  const { position: { x, y, z }, materialArgs = {} } = args;
  const dimensions = getConfig('primitives.cube');
  const geometry = new BoxGeometry(dimensions.width, dimensions.height, dimensions.depth);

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

function cubeSnapPointDefinitions() {
  return [
    { position: new Vector3(0, 1, 0), normal: new Vector3(0, 1, 0), type: "face" },
    { position: new Vector3(0, -1, 0), normal: new Vector3(0, -1, 0), type: "face" },
    { position: new Vector3(1, 0, 0), normal: new Vector3(1, 0, 0), type: "face" },
    { position: new Vector3(-1, 0, 0), normal: new Vector3(-1, 0, 0), type: "face" },
    { position: new Vector3(0, 0, 1), normal: new Vector3(0, 0, 1), type: "face" },
    { position: new Vector3(0, 0, -1), normal: new Vector3(0, 0, -1), type: "face" },
  ];
}

export { createCube, createComponentCube, cubeSnapPointDefinitions };
