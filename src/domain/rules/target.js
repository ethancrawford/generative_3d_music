/**
 * A target says which things already in the scene a rule's action applies to.
 * It's the way to reach them when the music doesn't name an owner: beats and
 * energy don't belong to any one loop.
 *
 *   { "type": "assembly" }                            every assembly
 *   { "type": "assembly", "blueprint": "pipework" }   every one built from that blueprint
 *   { "type": "assembly", "owner": "{metadata.id}" }  every one that loop owns
 *
 * Assemblies are the only type so far. Everything given has to match, so a new
 * way of narrowing it down only needs adding here and where it's looked up.
 */
const TARGET_TYPES = {
  assembly: ["blueprint", "owner"]
}

/**
 * @param {*} target
 * @returns {string[]} what's wrong with it, if anything
 */
export function findTargetProblems (target) {
  if (target === null || typeof target !== "object" || Array.isArray(target)) return ["target must be an object"]

  const { type, ...filters } = target
  const known = TARGET_TYPES[type]
  if (!known) return [`target type must be one of: ${Object.keys(TARGET_TYPES).join(", ")}`]

  return Object.keys(filters)
    .filter(filter => !known.includes(filter))
    .map(filter => `target has unknown setting "${filter}"`)
}
