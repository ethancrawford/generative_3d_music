// Click-to-select: choose the dot to select given the cursor position.
//
// Rule (agreed): among dots within `radiusPx` of the cursor, pick the one
// nearest the camera; if two are equally near the camera, the one closer to
// the cursor on screen. Dots hidden by the filters are simply not passed in.

/**
 * @param {{id:string, x:number, y:number, depth:number}[]} items
 *   screen position in px and distance from the camera
 * @param {{x:number, y:number}} cursor
 * @returns {string|null}
 */
function pickNearest(items, cursor, radiusPx = 14) {
  let best = null;
  let bestPixelDistance = Infinity;
  for (const item of items) {
    const pixelDistance = Math.hypot(item.x - cursor.x, item.y - cursor.y);
    if (pixelDistance > radiusPx) continue;
    if (
      best === null ||
      item.depth < best.depth ||
      (item.depth === best.depth && pixelDistance < bestPixelDistance)
    ) {
      best = item;
      bestPixelDistance = pixelDistance;
    }
  }
  return best ? best.id : null;
}

export { pickNearest };
