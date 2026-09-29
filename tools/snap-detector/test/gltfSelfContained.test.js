import { describe, it, expect } from 'vitest';
import { checkGltfSelfContained, describeExternalReferenceError } from '../viewer/gltfSelfContained.js';

function gltfWith({ buffers = [], images = [] }) {
  return JSON.stringify({ asset: { version: '2.0' }, buffers, images });
}

describe('checkGltfSelfContained', () => {
  it('accepts a gltf with no buffers or images at all', () => {
    expect(checkGltfSelfContained(gltfWith({}), 'part.gltf')).toEqual({ selfContained: true });
  });

  it('accepts embedded (data:) buffers and images', () => {
    const json = gltfWith({
      buffers: [{ uri: 'data:application/octet-stream;base64,AAAA' }],
      images: [{ uri: 'data:image/png;base64,AAAA' }],
    });
    expect(checkGltfSelfContained(json, 'part.gltf')).toEqual({ selfContained: true });
  });

  it('rejects an external buffer reference', () => {
    const json = gltfWith({ buffers: [{ uri: 'part.bin' }] });
    const result = checkGltfSelfContained(json, 'part.gltf');
    expect(result.selfContained).toBe(false);
    expect(result.externalUris).toEqual(['part.bin']);
  });

  it('rejects an external image reference', () => {
    const json = gltfWith({ images: [{ uri: 'textures/diffuse.png' }] });
    const result = checkGltfSelfContained(json, 'part.gltf');
    expect(result.selfContained).toBe(false);
    expect(result.externalUris).toEqual(['textures/diffuse.png']);
  });

  it('collects multiple external references', () => {
    const json = gltfWith({
      buffers: [{ uri: 'part.bin' }],
      images: [{ uri: 'a.png' }, { uri: 'b.png' }],
    });
    const result = checkGltfSelfContained(json, 'part.gltf');
    expect(result.externalUris).toEqual(['part.bin', 'a.png', 'b.png']);
  });

  it('tolerates a buffer/image entry with no uri (e.g. glb-embedded chunk)', () => {
    const json = gltfWith({ buffers: [{ byteLength: 1024 }] });
    expect(checkGltfSelfContained(json, 'part.gltf')).toEqual({ selfContained: true });
  });

  it('returns null for non-JSON input (binary .glb)', () => {
    expect(checkGltfSelfContained('not json at all', 'part.glb')).toBeNull();
  });
});

describe('describeExternalReferenceError', () => {
  it('names the file and lists every external reference', () => {
    const message = describeExternalReferenceError({
      fileName: 'hull_panel.gltf',
      externalUris: ['hull_panel.bin', 'diffuse.png'],
    });
    expect(message).toContain('hull_panel.gltf');
    expect(message).toContain('hull_panel.bin');
    expect(message).toContain('diffuse.png');
  });
});
