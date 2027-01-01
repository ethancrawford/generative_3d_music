import { PartGeneratorRegistry } from "../../../../domain/visual/procedural/PartGeneratorRegistry.js"
import { PRIMITIVE_TYPE_MAP } from "../../../../state_store.js"

// The shipped library and blueprints are there to be tweaked, so tests use these instead.

const METAL = { color: "#929393", metalness: 1, roughness: 0.22 }
const generators = new PartGeneratorRegistry()

const PRIMITIVES = Object.keys(PRIMITIVE_TYPE_MAP).map(name => ({
  id: `${name}_basic`,
  name,
  type: "procedural",
  category: "geometric",
  tags: [name],
  generator: name,
  snapPoints: generators.get(name).points.map(role => ({ role })),
  defaultBehaviour: { type: "slow_rotate", params: { axis: "y", speed: 0.5 } }
}))

/** One library entry for every generator: add one here when adding a generator. */
export const LIBRARY = [
  ...PRIMITIVES,
  {
    id: "coil_pipe",
    name: "coil",
    type: "procedural",
    category: "geometric",
    tags: ["pipe"],
    generator: "coil_pipe",
    params: {
      turns: [1.5, 6],
      coilRadius: [0.12, 0.3],
      pitch: [0.08, 0.16],
      tubeRadius: [0.025, 0.045],
      inletLength: [0.05, 0.3],
      inletAngle: [0, 90],
      outletLength: [0.05, 0.5],
      outletAngle: [0, 90]
    },
    snapPoints: [{ role: "inlet" }, { role: "outlet" }],
    material: METAL
  },
  {
    id: "rounded_housing",
    name: "housing",
    type: "procedural",
    category: "geometric",
    tags: ["housing"],
    generator: "rounded_box",
    params: { width: [0.5, 1], height: [0.5, 1], depth: [0.5, 1], cornerRadius: [0.02, 0.2] },
    snapPoints: [
      ...["left", "right", "front", "back"].map(point => ({ point, role: "port" })),
      { role: "top" },
      { role: "bottom" }
    ],
    material: METAL
  }
]

const attached = (id, tag, attachTo, attachSnapRole, ownSnapRole, params) => ({
  id, acceptsTags: [tag], dependsOn: [attachTo], attachTo, attachSnapRole, ownSnapRole, params
})

/** Five parts and four joints, two of the parts shaped by their slots. */
export const PLUMBING = {
  id: "plumbing",
  scale: 3,
  slots: [
    { id: "boiler", acceptsTags: ["housing"] },
    attached("coil_left", "pipe", "boiler", "port", "inlet"),
    attached("coil_right", "pipe", "boiler", "port", "inlet"),
    attached("valve", "housing", "coil_right", "outlet", "port", {
      width: [0.15, 0.3], height: [0.15, 0.3], depth: [0.15, 0.3], cornerRadius: [0.01, 0.1]
    }),
    attached("condenser", "pipe", "boiler", "top", "inlet", {
      turns: [6, 10], coilRadius: [0.06, 0.1], inletAngle: 90, outletAngle: 0
    })
  ]
}
