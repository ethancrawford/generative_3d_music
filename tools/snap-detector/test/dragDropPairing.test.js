import { describe, it, expect } from 'vitest';
import { pairModelsAndSidecars, stemOf, isModelFile, isSidecarFile } from '../viewer/dragDropLoader.js';

function entry(path) {
  return { path, file: { name: path.split('/').pop() } };
}

describe('stemOf', () => {
  it('strips a simple model extension', () => {
    expect(stemOf('hull_panel.glb')).toBe('hull_panel');
  });

  it('strips the sidecar suffix rather than just the last extension', () => {
    expect(stemOf('hull_panel.detected.json')).toBe('hull_panel');
  });

  it('uses only the final path segment', () => {
    expect(stemOf('kitbash/parts/hull_panel.glb')).toBe('hull_panel');
  });
});

describe('isModelFile / isSidecarFile', () => {
  it('recognises .glb and .gltf as models, case-insensitively', () => {
    expect(isModelFile('part.glb')).toBe(true);
    expect(isModelFile('part.GLTF')).toBe(true);
    expect(isModelFile('part.detected.json')).toBe(false);
    expect(isModelFile('part.fbx')).toBe(false);
  });

  it('recognises the sidecar suffix specifically, not just .json', () => {
    expect(isSidecarFile('part.detected.json')).toBe(true);
    expect(isSidecarFile('config.json')).toBe(false);
  });
});

describe('pairModelsAndSidecars', () => {
  it('pairs a single model with its sidecar', () => {
    const { pairs, unmatchedModels, unmatchedSidecars } = pairModelsAndSidecars([
      entry('hull_panel.glb'),
      entry('hull_panel.detected.json'),
    ]);

    expect(pairs).toHaveLength(1);
    expect(pairs[0].stem).toBe('hull_panel');
    expect(unmatchedModels).toHaveLength(0);
    expect(unmatchedSidecars).toHaveLength(0);
  });

  it('pairs files nested under different folder depths, by stem only', () => {
    const { pairs } = pairModelsAndSidecars([
      entry('kitbash-pack/models/hull_panel.glb'),
      entry('kitbash-pack/output/hull_panel.detected.json'),
    ]);
    expect(pairs).toHaveLength(1);
  });

  it('sorts multiple pairs alphabetically by stem', () => {
    const { pairs } = pairModelsAndSidecars([
      entry('zeta.glb'), entry('zeta.detected.json'),
      entry('alpha.glb'), entry('alpha.detected.json'),
      entry('mid.glb'), entry('mid.detected.json'),
    ]);
    expect(pairs.map((p) => p.stem)).toEqual(['alpha', 'mid', 'zeta']);
  });

  it('reports a model with no matching sidecar as unmatched', () => {
    const { pairs, unmatchedModels } = pairModelsAndSidecars([entry('orphan.glb')]);
    expect(pairs).toHaveLength(0);
    expect(unmatchedModels).toHaveLength(1);
  });

  it('reports a sidecar with no matching model as unmatched', () => {
    const { pairs, unmatchedSidecars } = pairModelsAndSidecars([entry('orphan.detected.json')]);
    expect(pairs).toHaveLength(0);
    expect(unmatchedSidecars).toHaveLength(1);
  });

  it('ignores unrelated files (textures, readmes, etc.)', () => {
    const { pairs, unmatchedModels, unmatchedSidecars } = pairModelsAndSidecars([
      entry('hull_panel.glb'),
      entry('hull_panel.detected.json'),
      entry('README.md'),
      entry('textures/diffuse.png'),
    ]);
    expect(pairs).toHaveLength(1);
    expect(unmatchedModels).toHaveLength(0);
    expect(unmatchedSidecars).toHaveLength(0);
  });

  it('handles a realistic batch folder with several parts', () => {
    const { pairs } = pairModelsAndSidecars([
      entry('hull_panel.glb'), entry('hull_panel.detected.json'),
      entry('conduit.glb'), entry('conduit.detected.json'),
      entry('greeble_04.glb'), entry('greeble_04.detected.json'),
    ]);
    expect(pairs).toHaveLength(3);
    expect(pairs[0].stem).toBe('conduit'); // alphabetical, so this loads first
  });
});
