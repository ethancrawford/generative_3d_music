import { PRIMITIVES } from "../state_store";
import { createComponentCube, createCube, cubeSnapPointDefinitions } from "./cube";
import { createCone, createComponentCone, coneSnapPointDefinitions } from "./cone";
import { createCylinder, createComponentCylinder, cylinderSnapPointDefinitions } from "./cylinder";
import { createSphere, createComponentSphere, sphereSnapPointDefinitions } from "./sphere";
import { createTorus, createComponentTorus, torusSnapPointDefinitions } from "./torus";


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
