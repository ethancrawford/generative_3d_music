import { describe, it, expect, vi, afterEach } from "vitest"
import { Vector3 } from "three"
import { PartGeneratorRegistry } from "../PartGeneratorRegistry.js"
import { ObjectLibrary } from "../../ObjectLibrary.js"
import { PRIMITIVE_TYPE_MAP } from "../../../../state_store.js"
import objectDefinitions from "../../object-library.json"

const registry = new PartGeneratorRegistry()
const coil = registry.get("coil_pipe")
const box = registry.get("rounded_box")

/** Every parameter across its whole usable range, or a tamer one where the limits are silly. */
const COIL_RANGES = {
  turns: [0.25, 8],
  coilRadius: [0.01, 1],
  pitch: [0.01, 0.5],
  tubeRadius: [0.01, 0.2],
  inletLength: [0, 1],
  inletAngle: [0, 90],
  outletLength: [0, 1],
  outletAngle: [0, 90]
}
const SEEDS = Array.from({ length: 200 }, (_, i) => i)

const vertices = geometry => {
  const { position } = geometry.attributes
  return Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i))
}
/** How far a point is in front of (positive) or behind (negative) a snap point's surface. */
const inFrontOf = (snap, point) => point.clone().sub(snap.position).dot(snap.normal)

afterEach(() => vi.restoreAllMocks())

describe("PartGenerator", () => {
  it("resolves ranges from the seed, keeps fixed numbers, and uses defaults for the rest", () => {
    const ranges = { turns: [2, 5], coilRadius: 0.5 }
    const params = coil.resolve(ranges, 7)
    expect(coil.resolve(ranges, 7)).toEqual(params)
    expect(coil.resolve(ranges, 8).turns).not.toBe(params.turns)
    expect(params.turns).toBeGreaterThanOrEqual(2)
    expect(params.turns).toBeLessThanOrEqual(5)
    expect(params.coilRadius).toBe(0.5)
    expect(params.pitch).toBe(coil.parameters.pitch.default)
  })

  it("doesn't change one parameter because another was pinned", () => {
    expect(coil.resolve({ turns: [1, 9], pitch: 1 }, 7).turns).toBe(coil.resolve({ turns: [1, 9] }, 7).turns)
  })

  it("explains what's wrong with params", () => {
    const problems = coil.findProblems({ turns: [5, 2], pitch: "wide", coilRadius: [1], tubeRadius: 99, twists: 1 })
    expect(problems.turns).toMatch(/min above its max/)
    expect(problems.pitch).toMatch(/number or a \[min, max\]/)
    expect(problems.coilRadius).toMatch(/number or a \[min, max\]/)
    expect(problems.tubeRadius).toMatch(/between 0.001 and 2/)
    expect(problems.twists).toMatch(/unknown parameter/)
    expect(coil.findProblems({ turns: [2, 5], pitch: 1 })).toEqual({})
  })

  it("gives a library entry's roles to the points it names", () => {
    const { snapPoints } = box.generate({ snapPoints: [{ point: "left", role: "port" }, { role: "top" }] }, { seed: 1 })
    expect(snapPoints.map(({ role, normal }) => [role, ...normal.toArray()])).toEqual([
      ["port", -1, 0, 0],
      ["top", 0, 1, 0]
    ])
  })
})

describe("whole-number parameters", () => {
  const cone = registry.get("cone")

  it("use every number in a range, ends included", () => {
    const segments = new Set(SEEDS.map(seed => cone.resolve({ segments: [3, 6] }, seed).segments))
    expect([...segments].sort()).toEqual([3, 4, 5, 6])
  })

  it("reject anything else", () => {
    expect(cone.findProblems({ segments: 4.5 }).segments).toMatch(/whole number/)
    expect(cone.findProblems({ segments: [3, 6], radius: 1.5 })).toEqual({})
  })
})

describe("primitives", () => {
  const RANGES = {
    cube: { width: [0.1, 3], height: [0.1, 3], depth: [0.1, 3], cornerRadius: [0, 1] },
    sphere: { radius: [0.1, 3] },
    cylinder: { radiusTop: [0.1, 3], radiusBottom: [0.1, 3], height: [0.1, 3], segments: [3, 40] },
    cone: { radius: [0.1, 3], height: [0.1, 3], segments: [3, 40] },
    // Rim points only meet the surface if there's a vertex ring at each
    torus: { radius: [0.1, 3], tube: [0.01, 3], radialSegments: 16, tubularSegments: 96 }
  }

  it("have a generator for each, and each has ranges here", () => {
    expect(Object.keys(RANGES).sort()).toEqual(Object.keys(PRIMITIVE_TYPE_MAP).sort())
    for (const name of Object.keys(PRIMITIVE_TYPE_MAP)) expect(registry.get(name)).not.toBeNull()
  })

  it.each(Object.keys(RANGES))("%s: has every snap point on its surface, whatever its parameters", name => {
    const generator = registry.get(name)
    for (const seed of SEEDS.slice(0, 50)) {
      const { geometry, points } = generator.build(generator.resolve(RANGES[name], seed))
      expect(Object.keys(points)).toEqual(generator.points)
      for (const point of Object.values(points)) {
        const outermost = Math.max(...vertices(geometry).map(vertex => inFrontOf(point, vertex)))
        expect(outermost).toBeCloseTo(0, 4)
        expect(point.normal.length()).toBeCloseTo(1, 6)
        expect(point.up.dot(point.normal)).toBeCloseTo(0, 6)
      }
    }
  })

  it.each([
    ["cube", "BoxGeometry", [2, 2, 2]],
    ["sphere", "SphereGeometry", [2.4, 2.4, 2.4]],
    ["cylinder", "CylinderGeometry", [2, 2, 2]],
    ["cone", "ConeGeometry", [2, 2, 2]],
    ["torus", "TorusGeometry", [2.8, 2.8, 0.8]]
  ])("%s: is the size in the config unless told otherwise", (name, type, size) => {
    const generator = registry.get(name)
    const { geometry } = generator.build(generator.resolve({}))
    geometry.computeBoundingBox()
    geometry.boundingBox.getSize(new Vector3()).toArray().forEach((side, i) => expect(side).toBeCloseTo(size[i], 5))
    expect(geometry.type).toBe(type)
  })

  it("have flat sides with hard edges when they have few of them", () => {
    const sideNormals = segments => {
      const { geometry } = registry.get("cone").build({ radius: 1, height: 2, segments })
      const { normal } = geometry.attributes
      const all = Array.from({ length: normal.count }, (_, i) => new Vector3().fromBufferAttribute(normal, i))
      return new Set(all.filter(({ y }) => y > -0.5).map(n => n.toArray().map(v => v.toFixed(3)).join()))
    }
    expect(sideNormals(4).size).toBe(4)
    expect(sideNormals(32).size).toBeGreaterThan(30)
  })
})

describe("coil pipe", () => {
  const coils = () => SEEDS.map(seed => {
    const params = coil.resolve(COIL_RANGES, seed)
    return { params, ...coil.build(params) }
  })

  it("has snap points exactly at, and square to, the ends of the mesh", () => {
    for (const { geometry, params, points } of coils()) {
      const all = vertices(geometry)
      for (const [point, ring] of [[points.inlet, all.slice(0, 13)], [points.outlet, all.slice(-13)]]) {
        for (const vertex of ring) {
          expect(vertex.distanceTo(point.position)).toBeCloseTo(params.tubeRadius, 5)
          expect(inFrontOf(point, vertex)).toBeCloseTo(0, 5)
        }
        expect(point.normal.length()).toBeCloseTo(1, 6)
        expect(point.up.dot(point.normal)).toBeCloseTo(0, 6)
        expect(point.size).toBe(params.tubeRadius)
      }
    }
  })

  it("keeps its coil clear of a flat surface attached to either end", () => {
    for (const { geometry, params, points } of coils()) {
      // Leads have at most 6 segments, so this leaves out both of them
      const coilOnly = vertices(geometry).slice(7 * 13, -7 * 13)
      for (const vertex of coilOnly) {
        expect(inFrontOf(points.inlet, vertex)).toBeLessThan(params.tubeRadius * 1e-3)
        expect(inFrontOf(points.outlet, vertex)).toBeLessThan(params.tubeRadius * 1e-3)
      }
    }
  })

  it("keeps its turns apart", () => {
    for (const { params } of coils()) {
      expect(params.pitch).toBeGreaterThan(params.tubeRadius * 2)
      expect(params.coilRadius).toBeGreaterThan(params.tubeRadius)
    }
  })

  it("points its ends along the coil at 0 degrees, and away from its axis at 90", () => {
    const build = angle => coil.build(coil.resolve({ turns: 2, inletAngle: angle }, 1)).points.inlet.normal
    expect(build(0).x).toBeCloseTo(0, 6)
    expect(build(90).x).toBeCloseTo(1, 6)
  })
})

describe("rounded box", () => {
  it("has a snap point on the surface of each face, with flat space around it", () => {
    const ranges = { width: [0.1, 2], height: [0.1, 2], depth: [0.1, 2], cornerRadius: [0.001, 3] }
    for (const seed of SEEDS) {
      const { geometry, points } = box.build(box.resolve(ranges, seed))
      const all = vertices(geometry)
      for (const name of box.points) {
        const outermost = Math.max(...all.map(vertex => inFrontOf(points[name], vertex)))
        expect(outermost).toBeCloseTo(0, 5)
        expect(points[name].size.w).toBeGreaterThan(0)
        expect(points[name].size.h).toBeGreaterThan(0)
      }
    }
  })
})

describe("procedural library entries", () => {
  const entry = { id: "p", name: "p", type: "procedural", category: "geometric", tags: [], generator: "coil_pipe" }

  it("are all valid in object-library.json", () => {
    vi.spyOn(console, "log").mockImplementation(() => {})
    expect(new ObjectLibrary().loadObjects(objectDefinitions)).toBe(objectDefinitions.length)
  })

  it.each([
    [{ generator: "spaghetti" }, /Unknown generator "spaghetti"/],
    [{ params: { turns: 900 } }, /"turns" must be between/],
    [{ snapPoints: [{ role: "spout" }] }, /unknown snap point "spout"/]
  ])("are rejected with a reason: %j", (extra, reason) => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    expect(new ObjectLibrary().addObject({ ...entry, ...extra })).toBe(false)
    expect(error.mock.calls[0][1].join()).toMatch(reason)
  })
})
