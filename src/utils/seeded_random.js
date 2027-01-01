/**
 * Repeatable random numbers, looked up by name rather than drawn in sequence.
 *
 * The same keys always give the same result, so one decision never affects
 * another: adding a parameter, or growing parts in a different order, leaves
 * everything else as it was.
 */

/**
 * Combine any strings and numbers into a 53-bit integer, usable as a seed.
 * (cyrb53 hash)
 * @param {...(string|number)} keys
 * @returns {number}
 */
export function deriveSeed (...keys) {
  const text = JSON.stringify(keys)
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ code, 2654435761)
    h2 = Math.imul(h2 ^ code, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return 4294967296 * (2097151 & h2) + (h1 >>> 0)
}

/**
 * @param {...(string|number)} keys
 * @returns {number} from 0 up to, but not including, 1
 */
export function seededRandom (...keys) {
  return deriveSeed(...keys) / 2 ** 53
}

/**
 * @param {Array} items
 * @param {...(string|number)} keys
 * @returns {*} one of the items
 */
export function seededPick (items, ...keys) {
  return items[Math.floor(seededRandom(...keys) * items.length)]
}
