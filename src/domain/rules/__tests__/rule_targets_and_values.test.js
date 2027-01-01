import { describe, it, expect } from "vitest"
import { RuleEvaluator } from "../RuleEvaluator.js"
import { validateRule } from "../RuleSchema.js"

const ruleWith = (params, extra = {}) => ({
  id: "r",
  name: "R",
  enabled: true,
  trigger: { level: "macro", type: "narrative_change" },
  actions: [{ type: "modify_object", params }],
  ...extra
})
const errorsFor = (params, extra) => validateRule(ruleWith(params, extra)).errors
const valueFrom = (value, data) => new RuleEvaluator()
  .evaluate(ruleWith({ value }), { level: "MACRO", type: "narrative_change", data })[0].params.value

describe("values taken from the music", () => {
  it("are filled in at any depth, leaving the rest alone", () => {
    expect(valueFrom({ a: ["{metadata.energy}", 1], b: { c: "{metadata.id}", d: null } }, { energy: 0.5, id: "x" }))
      .toEqual({ a: [0.5, 1], b: { c: "x", d: null } })
  })

  it("can be rescaled, in either direction, without leaving the range", () => {
    const speedFor = (energy, to) => valueFrom({ speed: { from: "energy", to } }, { energy }).speed
    expect(speedFor(0.5, [0, 4])).toBe(2)
    expect(speedFor(0.25, [1, 0])).toBe(0.75)
    expect(speedFor(7, [0, 4])).toBe(4)
    expect(speedFor(-1, [0, 4])).toBe(0)
  })
})

describe("rule validation", () => {
  it("accepts targets for assemblies", () => {
    expect(errorsFor({ target: { type: "assembly" } })).toEqual([])
    expect(errorsFor({ target: { type: "assembly", blueprint: "pipework" } })).toEqual([])
  })

  it("rejects targets it doesn't understand", () => {
    expect(errorsFor({ target: { type: "asembly" } })).toHaveLength(1)
    expect(errorsFor({ target: { type: "assembly", bluprint: "x" } })[0]).toMatch(/unknown setting "bluprint"/)
    expect(errorsFor({ target: "assembly" })).toHaveLength(1)
  })

  it("needs archetypes to be a list of names", () => {
    expect(errorsFor({}, { archetypes: ["machine"] })).toEqual([])
    expect(errorsFor({}, { archetypes: "machine" })).toHaveLength(1)
  })
})
