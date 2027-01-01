import { describe, it, expect } from "vitest"
import { findFreeSpot } from "../freeSpot.js"

const near = { x: 3, y: 2, z: -1 }

describe("findFreeSpot", () => {
  it("is the place asked for if that's free", () => {
    expect(findFreeSpot(near, [], 5)).toEqual(near)
    expect(findFreeSpot(near, [{ x: 30, y: 0, z: 0 }], 5)).toEqual(near)
  })

  it("fills outwards, always keeping the distance and height", () => {
    const taken = []
    for (let i = 0; i < 19; i++) taken.push(findFreeSpot(near, taken, 5)) // the middle and two full rings
    const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
    taken.forEach((a, i) => taken.slice(i + 1).forEach(b => expect(distance(a, b)).toBeGreaterThan(4.99)))
    expect(Math.max(...taken.map(spot => distance(spot, near)))).toBeCloseTo(10)
    expect(taken.every(({ y }) => y === 2)).toBe(true)
  })

  it("puts the second and third on opposite sides", () => {
    const second = findFreeSpot(near, [near], 5)
    const third = findFreeSpot(near, [near, second], 5)
    expect(second.x + third.x).toBeCloseTo(near.x * 2)
    expect(second.z + third.z).toBeCloseTo(near.z * 2)
  })

  it("avoids things that aren't on its own grid", () => {
    const obstacle = { x: near.x + 1, y: 0, z: near.z }
    const spot = findFreeSpot(near, [obstacle], 5)
    expect(Math.hypot(spot.x - obstacle.x, spot.z - obstacle.z)).toBeGreaterThan(4.99)
  })
})
