/**
 * Spots on a triangular grid, nearest the middle first, each ring alternating
 * sides so that a few assemblies stay balanced about the middle.
 */
function * spotsAround (middle, spacing) {
  yield { ...middle }
  for (let ring = 1; ; ring++) {
    const spots = []
    for (let side = 0; side < 6; side++) {
      const from = (side * Math.PI) / 3
      const to = ((side + 1) * Math.PI) / 3
      for (let step = 0; step < ring; step++) {
        const along = step / ring
        spots.push({
          x: middle.x + spacing * ring * (Math.cos(from) * (1 - along) + Math.cos(to) * along),
          y: middle.y,
          z: middle.z + spacing * ring * (Math.sin(from) * (1 - along) + Math.sin(to) * along)
        })
      }
    }
    for (let i = 0; i < spots.length / 2; i++) yield * [spots[i], spots[i + spots.length / 2]]
  }
}

/**
 * The nearest place to `near` that's at least `spacing` from everything in
 * `taken`, ignoring height. The same arguments always give the same place.
 *
 * @param {{x:number,y:number,z:number}} near
 * @param {{x:number,z:number}[]} taken
 * @param {number} spacing - more than 0
 * @returns {{x:number,y:number,z:number}}
 */
export function findFreeSpot (near, taken, spacing) {
  const closest = spacing * 0.999 // neighbouring spots are exactly `spacing` apart, give or take rounding
  for (const spot of spotsAround(near, spacing)) {
    if (taken.every(({ x, z }) => Math.hypot(x - spot.x, z - spot.z) >= closest)) return spot
  }
}
