import { describe, it, expect } from 'vitest';
import { PlacementPreview } from "../placement_preview.js";

describe('PlacementPreview disposal', () => {
  it('is expected to remove preview object from all scenes', () => {
    const preview = new PlacementPreview();

    preview.updatePreviewObject(PRIMITIVES.CUBE);

    preview.dispose();

    // Verify preview removed from scenes
    for (const [_id, scene] of sceneCollection) {
      expect(scene.children).not.toContain(preview.previewObject);
    }
  });
});
