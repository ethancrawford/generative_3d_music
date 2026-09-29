/**
 * GLTFLoader.parse() has no way to fetch sibling resources (a separate
 * `.bin` buffer, external textures) - there's no server to fetch them from
 * in a drag-drop context, and correctly resolving them against blob: URLs
 * needs machinery (a LoadingManager URL-modifier keyed to each dropped
 * file) that hasn't been built yet. Rather than silently mis-load or fail
 * confusingly deep inside three.js, this checks up front and produces a
 * clear, actionable message.
 *
 * Self-contained files - a binary .glb, or a .gltf with embedded (data:
 * URI) buffers/images, which is what `pnpm detect`'s own fixtures and most
 * single-file kitbash exports look like - are unaffected.
 *
 * @param {string} jsonText
 * @param {string} fileName - used only for the error message
 * @returns {{ selfContained: true } | { selfContained: false, externalUris: string[] }}
 *   or `null` if jsonText isn't valid JSON at all (caller should assume
 *   binary .glb in that case, which this check doesn't apply to)
 */
function checkGltfSelfContained(jsonText, fileName) {
  let doc;
  try {
    doc = JSON.parse(jsonText);
  } catch {
    return null;
  }

  const externalUris = [...(doc.buffers ?? []), ...(doc.images ?? [])]
    .map((entry) => entry.uri)
    .filter((uri) => uri && !uri.startsWith('data:'));

  if (externalUris.length > 0) {
    return { selfContained: false, externalUris, fileName };
  }
  return { selfContained: true };
}

function describeExternalReferenceError({ fileName, externalUris }) {
  return (
    `"${fileName}" references external files not supported via drag-drop yet: ` +
    `${externalUris.join(', ')}. Re-export as binary .glb, or with embedded buffers, ` +
    `or point the viewer at it on disk via ?model=/&candidates=/ instead.`
  );
}

export { checkGltfSelfContained, describeExternalReferenceError };
