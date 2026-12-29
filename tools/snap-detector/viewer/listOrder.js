// What the sidebar lists, in what order, and what J/K step through.
//
// - Candidates passing the filters, best confidence first (id as tie-break
//   so the order is stable), split into `main` (pending + accepted) and
//   `rejected`.
// - Rejected candidates are only included when `showRejected` is on - except
//   the selected one, which always stays listed so rejecting something
//   doesn't make it vanish from under the cursor.
// - Navigation order is main followed by rejected, i.e. exactly what's on
//   screen top to bottom.

function byConfidence(a, b) {
  return b.confidence - a.confidence || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

function buildListOrder(candidates, { statusOf, passes, showRejected, selectedId = null }) {
  const main = [];
  const rejected = [];
  for (const candidate of candidates) {
    const isSelected = candidate.id === selectedId;
    if (!isSelected && !passes(candidate)) continue;
    if (statusOf(candidate.id) === 'rejected') {
      if (showRejected || isSelected) rejected.push(candidate);
    } else {
      main.push(candidate);
    }
  }
  main.sort(byConfidence);
  rejected.sort(byConfidence);

  // A rejected candidate that is only listed because it is selected (rejected
  // are hidden) has no real place in the list. Stepping from it uses where it
  // sits in confidence order instead - otherwise pressing R then J would do
  // nothing, because the item has just dropped to the bottom.
  const hiddenSelected = !showRejected && rejected.find((c) => c.id === selectedId) ? selectedId : null;

  return { main, rejected, navigation: [...main, ...rejected], hiddenSelected };
}

/**
 * @param {ReturnType<typeof buildListOrder>} order
 * @param {string|null} currentId
 * @param {1|-1} direction
 * @returns {string|null} next id, clamped at the ends (no wrap-around)
 */
function step(order, currentId, direction) {
  const { navigation, main, rejected, hiddenSelected } = order;
  if (navigation.length === 0) return null;

  if (hiddenSelected !== null && currentId === hiddenSelected) {
    const current = rejected.find((c) => c.id === hiddenSelected);
    const candidates = direction === 1
      ? main.filter((c) => byConfidence(c, current) > 0)
      : main.filter((c) => byConfidence(c, current) < 0).reverse();
    return candidates.length > 0 ? candidates[0].id : currentId;
  }

  const index = navigation.findIndex((c) => c.id === currentId);
  if (index === -1) return navigation[direction === 1 ? 0 : navigation.length - 1].id;
  const next = Math.min(navigation.length - 1, Math.max(0, index + direction));
  return navigation[next].id;
}

/**
 * Ids of the candidates a bulk action applies to: pending, and shown by the
 * current filters. Rejected and accepted ones, and anything the filters hide,
 * are never touched.
 */
function pendingShown(candidates, { statusOf, passes }) {
  return candidates.filter((c) => statusOf(c.id) === 'pending' && passes(c)).map((c) => c.id);
}

export { buildListOrder, step, pendingShown };
