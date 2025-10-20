import { PRIMITIVES } from "../state_store.js";
import { createComponentCube, createCube, cubeSnapPointDefinitions } from "./cube.js";
import { createCone, createComponentCone, coneSnapPointDefinitions } from "./cone.js";
import { createCylinder, createComponentCylinder, cylinderSnapPointDefinitions } from "./cylinder.js";
import { createSphere, createComponentSphere, sphereSnapPointDefinitions } from "./sphere.js";
import { createTorus, createComponentTorus, torusSnapPointDefinitions } from "./torus.js";


const primitiveFactories = {
  [PRIMITIVES.CUBE]: {
    factories: { basic: createCube, component: createComponentCube },
    snapDefs: cubeSnapPointDefinitions
  },
  [PRIMITIVES.CONE]: {
    factories: { basic: createCone, component: createComponentCone },
    snapDefs: coneSnapPointDefinitions
  },
  [PRIMITIVES.CYLINDER]: {
    factories: { basic: createCylinder, component: createComponentCylinder },
    snapDefs: cylinderSnapPointDefinitions
  },
  [PRIMITIVES.SPHERE]: {
    factories: { basic: createSphere, component: createComponentSphere },
    snapDefs: sphereSnapPointDefinitions
  },
  [PRIMITIVES.TORUS]: {
    factories: { basic: createTorus, component: createComponentTorus },
    snapDefs: torusSnapPointDefinitions
  }
}

export { primitiveFactories };
