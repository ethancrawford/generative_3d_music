import fs from 'node:fs';
import path from 'node:path';
import { BoxGeometry, MeshStandardMaterial, Mesh, Scene, CylinderGeometry } from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

// GLTFExporter's binary-buffer path uses the browser FileReader API, which
// Node doesn't provide globally. This fixture generator is a one-off dev
// tool (the shipped CLI only ever *loads* glTF, via GLTFLoader.parse(),
// which has no such dependency) - a minimal shim built on Node's global
// Blob is enough to get an export out for testing.
globalThis.FileReader = class FileReader {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((buf) => {
      this.result = buf;
      this.onloadend?.();
    });
  }
  readAsDataURL(blob) {
    blob.arrayBuffer().then((buf) => {
      const base64 = Buffer.from(buf).toString('base64');
      this.result = `data:${blob.type || 'application/octet-stream'};base64,${base64}`;
      this.onloadend?.();
    });
  }
};

const scene = new Scene();

const box = new Mesh(new BoxGeometry(2, 2, 2), new MeshStandardMaterial());
box.name = 'hull_panel';
scene.add(box);

const tube = new Mesh(new CylinderGeometry(0.5, 0.5, 1.5, 24, 1, true), new MeshStandardMaterial());
tube.name = 'conduit';
tube.position.set(3, 0, 0);
scene.add(tube);

const exporter = new GLTFExporter();
exporter.parse(
  scene,
  (result) => {
    // Binary (.glb) export goes through FileReader internally, which is a
    // browser API not available in plain Node - fine for this one-off
    // fixture generator (the shipped CLI only needs to *load*, not export,
    // and GLTFLoader.parse() has no such dependency). JSON .gltf output
    // exercises the exact same loader code path.
    fs.writeFileSync(
      path.join(process.cwd(), 'fixtures', 'test_part.gltf'),
      JSON.stringify(result, null, 2)
    );
    console.log('wrote fixtures/test_part.gltf');
  },
  (err) => { console.error('export failed', err); process.exit(1); },
  { binary: false }
);
