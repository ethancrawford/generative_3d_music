// Moving between parts in the library. Pure - the picker, the [ ] keys and
// the "next undecided" button all go through here.
//
// A part is `{ id, sidecarPath }` (as listed by the server); `progressOf(id)`
// gives `{ decided, total }` or null while unknown. Parts come in path order.

const isDetected = (part) => Boolean(part.sidecarPath);

/** A part with nothing left pending (and at least one candidate). */
function isCompleted(progress) {
  return Boolean(progress) && progress.total > 0 && progress.decided >= progress.total;
}

/**
 * The parts the picker lists. "Hide completed" only hides parts that are
 * finished; undetected parts stay (they are work still to do), and the open
 * part always stays so it can't vanish from under you as you finish it.
 */
function visibleParts(parts, { hideCompleted, progressOf, openId }) {
  if (!hideCompleted) return parts;
  return parts.filter((part) => part.id === openId || !isDetected(part) || !isCompleted(progressOf(part.id)));
}

/**
 * Next (+1) or previous (-1) detected part in the given list - no wrap-around.
 * @returns {string|null} null when there is nowhere to go
 */
function stepPart(listed, currentId, direction) {
  const detected = listed.filter(isDetected);
  if (detected.length === 0) return null;
  const index = detected.findIndex((part) => part.id === currentId);
  if (index === -1) return detected[direction === 1 ? 0 : detected.length - 1].id;
  const next = index + direction;
  return next >= 0 && next < detected.length ? detected[next].id : null;
}

/**
 * The next detected part, after the current one in path order and wrapping
 * round to the start, that still has candidates pending. Parts whose progress
 * isn't known yet are skipped.
 * @returns {string|null}
 */
function nextUndecided(parts, { progressOf, currentId }) {
  const start = parts.findIndex((part) => part.id === currentId);
  for (let offset = 1; offset <= parts.length; offset++) {
    const part = parts[(start + offset + parts.length) % parts.length];
    if (part.id === currentId || !isDetected(part)) continue;
    const progress = progressOf(part.id);
    if (progress && progress.total > progress.decided) return part.id;
  }
  return null;
}

export { visibleParts, stepPart, nextUndecided, isCompleted };
