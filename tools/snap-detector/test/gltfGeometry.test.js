import { describe, it, expect } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Scene } from 'three';
import { extractMeshGeometries } from '../src/gltfGeometry.js';

const material = new MeshBasicMaterial();
const box = (name, x = 0) => {
  const mesh = new Mesh(new BoxGeometry(1, 1, 1), material);
  mesh.name = name;
  mesh.position.x = x;
  return mesh;
};

/** Mirrors how GLTFLoader records provenance: wrapper {meshes}, primitives {meshes, primitives}. */
function multiPrimitiveScene() {
  const scene = new Scene();
  const wrapper = new Group();
  wrapper.name = 'Part';
  const first = box('Part_1', 0);
  const second = box('Part_2', 5);
  wrapper.add(first, second);
  scene.add(wrapper);

  const associations = new Map([
    [wrapper, { meshes: 0 }],
    [first, { meshes: 0, primitives: 0 }],
    [second, { meshes: 0, primitives: 1 }],
  ]);
  return { scene, associations };
}

describe('extractMeshGeometries', () => {
  it('merges the primitives of one glTF mesh into a single part', () => {
    const { scene, associations } = multiPrimitiveScene();
    const parts = extractMeshGeometries(scene, { associations });

    expect(parts).toHaveLength(1);
    expect(parts[0].name).toBe('Part'); // the node's name, not "Part_1"
    // two boxes, 12 triangles each
    expect(parts[0].indices.length / 3).toBe(24);
  });

  it('offsets merged indices so the second primitive points at its own vertices', () => {
    const { scene, associations } = multiPrimitiveScene();
    const [part] = extractMeshGeometries(scene, { associations });
    const vertexCount = part.positions.length / 3;

    expect(Math.max(...part.indices)).toBe(vertexCount - 1);
    // the second box sits 5 units along x; its vertices must still be there
    const xs = part.positions.filter((_, i) => i % 3 === 0);
    expect(Math.max(...xs)).toBeCloseTo(5.5, 5);
    expect(Math.min(...xs)).toBeCloseTo(-0.5, 5);
  });

  it('keeps unrelated meshes separate', () => {
    const scene = new Scene();
    const a = box('A', 0);
    const b = box('B', 5);
    scene.add(a, b);
    const associations = new Map([
      [a, { meshes: 0, primitives: 0 }],
      [b, { meshes: 1, primitives: 0 }],
    ]);

    expect(extractMeshGeometries(scene, { associations }).map((p) => p.name)).toEqual(['A', 'B']);
  });

  it('does not merge two instances of the same glTF mesh that sit side by side', () => {
    const scene = new Scene();
    const a = box('Bolt', 0);
    const b = box('Bolt.001', 5);
    scene.add(a, b);
    // same glTF mesh index, but their parent is the scene, which isn't a wrapper
    const associations = new Map([
      [a, { meshes: 3, primitives: 0 }],
      [b, { meshes: 3, primitives: 0 }],
    ]);

    expect(extractMeshGeometries(scene, { associations })).toHaveLength(2);
  });

  it('falls back to one part per Mesh when no associations are given', () => {
    const { scene } = multiPrimitiveScene();
    expect(extractMeshGeometries(scene)).toHaveLength(2);
  });

  it('applies world transforms', () => {
    const scene = new Scene();
    const mesh = box('Moved', 0);
    mesh.position.set(10, 0, 0);
    scene.add(mesh);

    const [part] = extractMeshGeometries(scene);
    const xs = part.positions.filter((_, i) => i % 3 === 0);
    expect(Math.min(...xs)).toBeCloseTo(9.5, 5);
  });
});
