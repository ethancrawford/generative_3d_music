import { PRIMITIVES } from "../state_store";
import { createCube, cubeSnapPointDefinitions } from "./cube";
import { createCone, coneSnapPointDefinitions } from "./cone";
import { createCylinder, cylinderSnapPointDefinitions } from "./cylinder";
import { createSphere, sphereSnapPointDefinitions } from "./sphere";
import { createTorus, torusSnapPointDefinitions } from "./torus";


const primitiveFactories = {
  [PRIMITIVES.CUBE]: { factory: createCube, snapDefs: cubeSnapPointDefinitions },
  [PRIMITIVES.CONE]: { factory: createCone, snapDefs: coneSnapPointDefinitions },
  [PRIMITIVES.CYLINDER]: { factory: createCylinder, snapDefs: cylinderSnapPointDefinitions },
  [PRIMITIVES.SPHERE]: { factory: createSphere, snapDefs: sphereSnapPointDefinitions },
  [PRIMITIVES.TORUS]: { factory: createTorus, snapDefs: torusSnapPointDefinitions },
}

export { primitiveFactories };
