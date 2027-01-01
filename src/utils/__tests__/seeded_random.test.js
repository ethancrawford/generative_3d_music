import { describe, it, expect } from "vitest"
import { deriveSeed, seededPick, seededRandom } from "../seeded_random.js"

describe("seeded random", () => {
  it("gives the same result for the same keys, and a different one otherwise", () => {
    expect(seededRandom(42, "turns")).toBe(seededRandom(42, "turns"))
    const others = [[43, "turns"], [42, "pitch"], ["turns", 42], [42, "tur", "ns"], [42]]
    expect(new Set([[42, "turns"], ...others].map(keys => deriveSeed(...keys))).size).toBe(6)
  })

  it("is spread evenly from 0 to 1, even for neighbouring seeds", () => {
    const buckets = Array(10).fill(0)
    for (let seed = 0; seed < 10000; seed++) buckets[Math.floor(seededRandom(seed, "turns") * 10)]++
    for (const count of buckets) expect(Math.abs(count - 1000)).toBeLessThan(150)
  })

  it("picks every item sooner or later", () => {
    const picks = new Set(Array.from({ length: 100 }, (_, seed) => seededPick(["a", "b", "c"], seed)))
    expect([...picks].sort()).toEqual(["a", "b", "c"])
  })
})
