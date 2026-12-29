import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {
  LibraryError,
  scanLibrary,
  resolveInside,
  readServedFile,
  writeReview,
  createLibraryMiddleware,
} from '../src/libraryApi.js';
import { serializeReview, decisionFor } from '../src/review.js';

let sandbox; // holds both the library and a file outside it
let library;

const validReview = () =>
  serializeReview({
    source: 'part_a',
    decisions: [
      decisionFor(
        { id: 'rim_000', type: { class: 'circular', size: 0.5, feature: 'hole' }, position: [0, 0, 0], normal: [0, 0, 1] },
        { status: 'accepted', role: 'hardpoint' }
      ),
    ],
  });

async function write(relative, contents = '') {
  const target = path.join(library, relative);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, contents);
}

beforeEach(async () => {
  sandbox = await fs.mkdtemp(path.join(os.tmpdir(), 'snap-library-'));
  library = path.join(sandbox, 'library');
  await fs.mkdir(library);
  await fs.writeFile(path.join(sandbox, 'outside.json'), '{"secret":true}');

  await write('kit/part_a.glb', 'GLB-BYTES');
  await write('kit/part_a.detected.json', '{"candidates":[]}');
  await write('kit/part_a.review.json', JSON.stringify(validReview()));
  await write('kit/part_b.gltf', '{}');
  await write('kit/part_b.detected.json', '{"candidates":[]}');
  await write('kit/no_sidecar.glb', 'GLB');
  await write('kit/deep/part_c.glb', 'GLB');
  await write('kit/deep/part_c.detected.json', '{"candidates":[]}');
  await write('node_modules/ignored.glb', 'GLB');
  await write('.hidden/secret.glb', 'GLB');
  await write('notes.txt', 'not a model');
});

afterEach(async () => {
  await fs.rm(sandbox, { recursive: true, force: true });
});

describe('scanLibrary', () => {
  it('lists every model, with the sidecar and review beside it when present', async () => {
    const parts = await scanLibrary(library);
    expect(parts.map((p) => p.modelPath)).toEqual([
      'kit/deep/part_c.glb',
      'kit/no_sidecar.glb',
      'kit/part_a.glb',
      'kit/part_b.gltf',
    ]);

    const partA = parts.find((p) => p.name === 'part_a');
    expect(partA).toEqual({
      id: 'kit/part_a.glb',
      name: 'part_a',
      modelPath: 'kit/part_a.glb',
      sidecarPath: 'kit/part_a.detected.json',
      reviewPath: 'kit/part_a.review.json',
      sidecarModified: expect.any(Number),
      reviewModified: expect.any(Number),
    });
  });

  it('reports modified times, null when absent, and a new time after a file is rewritten', async () => {
    const before = (await scanLibrary(library)).find((p) => p.name === 'part_a');
    const none = (await scanLibrary(library)).find((p) => p.name === 'no_sidecar');
    expect(none.sidecarModified).toBeNull();
    expect(none.reviewModified).toBeNull();

    const reviewFile = path.join(library, before.reviewPath);
    const later = new Date(before.reviewModified + 5000);
    await fs.utimes(reviewFile, later, later);
    const after = (await scanLibrary(library)).find((p) => p.name === 'part_a');
    expect(after.reviewModified).toBeGreaterThan(before.reviewModified);
    expect(after.sidecarModified).toBe(before.sidecarModified);
  });

  it('reports a model with no sidecar or review as null rather than omitting it', () => {
    return scanLibrary(library).then((parts) => {
      const part = parts.find((p) => p.name === 'no_sidecar');
      expect(part.sidecarPath).toBeNull();
      expect(part.reviewPath).toBeNull();
    });
  });

  it('skips node_modules, hidden folders and non-model files', async () => {
    const paths = (await scanLibrary(library)).map((p) => p.modelPath);
    expect(paths.some((p) => p.includes('node_modules') || p.includes('.hidden') || p.endsWith('.txt'))).toBe(false);
  });

  it('uses forward slashes in ids regardless of platform', async () => {
    expect((await scanLibrary(library)).every((p) => !p.id.includes('\\'))).toBe(true);
  });

  it('fails clearly when the library folder does not exist', async () => {
    await expect(scanLibrary(path.join(sandbox, 'nope'))).rejects.toMatchObject({ status: 500 });
  });
});

describe('resolveInside', () => {
  it('resolves a nested relative path', async () => {
    expect(await resolveInside(library, 'kit/part_a.glb')).toBe(path.join(library, 'kit', 'part_a.glb'));
  });

  it.each([
    ['empty', ''],
    ['undefined', undefined],
    ['a null byte', 'kit/part_a.glb\0.txt'],
  ])('rejects %s as a bad request', async (_label, value) => {
    await expect(resolveInside(library, value)).rejects.toMatchObject({ status: 400 });
  });

  it.each([
    ['parent traversal', '../outside.json'],
    ['deep traversal', 'kit/../../outside.json'],
    // a function, because the sandbox directory doesn't exist until beforeEach runs
    ['an absolute path', () => path.join(sandbox, 'outside.json')],
    ['the library root itself', '.'],
  ])('refuses %s', async (_label, value) => {
    const requested = typeof value === 'function' ? value() : value;
    await expect(resolveInside(library, requested)).rejects.toMatchObject({ status: 403 });
  });

  it('allows a filename that merely starts with two dots', async () => {
    await expect(resolveInside(library, '..notes.json')).resolves.toBeTruthy();
  });

  it('refuses a symlink that points out of the library', async () => {
    try {
      await fs.symlink(path.join(sandbox, 'outside.json'), path.join(library, 'kit', 'escape.json'));
    } catch {
      return; // symlinks unavailable here (e.g. Windows without privileges) - nothing to test
    }
    await expect(resolveInside(library, 'kit/escape.json')).rejects.toMatchObject({ status: 403 });
  });
});

describe('readServedFile', () => {
  it('serves a model and a json file with the right content types', async () => {
    const model = await readServedFile(library, 'kit/part_a.glb');
    expect(model.bytes.toString()).toBe('GLB-BYTES');
    expect(model.contentType).toBe('model/gltf-binary');

    const sidecar = await readServedFile(library, 'kit/part_a.detected.json');
    expect(sidecar.contentType).toBe('application/json');
  });

  it('will not serve other file types', async () => {
    await expect(readServedFile(library, 'notes.txt')).rejects.toMatchObject({ status: 403 });
  });

  it('reports a missing file as 404', async () => {
    await expect(readServedFile(library, 'kit/missing.glb')).rejects.toMatchObject({ status: 404 });
  });

  it('reports a directory as 404 rather than crashing', async () => {
    await expect(readServedFile(library, 'kit/deep.json')).rejects.toMatchObject({ status: 404 });
  });
});

describe('writeReview', () => {
  it('writes <stem>.review.json beside the model', async () => {
    const reviewPath = await writeReview(library, 'kit/deep/part_c.glb', validReview());
    expect(reviewPath).toBe('kit/deep/part_c.review.json');

    const written = await fs.readFile(path.join(library, reviewPath), 'utf8');
    expect(JSON.parse(written).decisions).toHaveLength(1);
    expect(written.endsWith('\n')).toBe(true);
  });

  it('works for a .gltf model too', async () => {
    expect(await writeReview(library, 'kit/part_b.gltf', validReview())).toBe('kit/part_b.review.json');
  });

  it('replaces an existing review', async () => {
    const empty = serializeReview({ source: 'part_a', decisions: [] });
    await writeReview(library, 'kit/part_a.glb', empty);
    const written = JSON.parse(await fs.readFile(path.join(library, 'kit/part_a.review.json'), 'utf8'));
    expect(written.decisions).toEqual([]);
  });

  it('leaves no temporary files behind', async () => {
    await writeReview(library, 'kit/part_a.glb', validReview());
    const leftovers = (await fs.readdir(path.join(library, 'kit'))).filter((f) => f.endsWith('.tmp'));
    expect(leftovers).toEqual([]);
  });

  it('rejects an invalid review and writes nothing', async () => {
    const before = await fs.readFile(path.join(library, 'kit/part_a.review.json'), 'utf8');
    const bad = validReview();
    bad.decisions[0].status = 'maybe';

    await expect(writeReview(library, 'kit/part_a.glb', bad)).rejects.toMatchObject({ status: 400 });
    expect(await fs.readFile(path.join(library, 'kit/part_a.review.json'), 'utf8')).toBe(before);
  });

  it('carries the validation errors in the rejection', async () => {
    const bad = validReview();
    bad.decisions[0].signature.position = [1];
    const error = await writeReview(library, 'kit/part_a.glb', bad).catch((e) => e);
    expect(error).toBeInstanceOf(LibraryError);
    expect(error.details[0]).toMatch(/position/);
  });

  it('only writes beside models: a json path is refused', async () => {
    await expect(writeReview(library, 'kit/part_a.detected.json', validReview())).rejects.toMatchObject({ status: 400 });
  });

  it('refuses a model that does not exist', async () => {
    await expect(writeReview(library, 'kit/ghost.glb', validReview())).rejects.toMatchObject({ status: 404 });
  });

  it('refuses to write outside the library', async () => {
    await expect(writeReview(library, '../evil.glb', validReview())).rejects.toMatchObject({ status: 403 });
  });
});

describe('HTTP middleware', () => {
  let server;
  let base;

  beforeEach(async () => {
    const middleware = createLibraryMiddleware({ libraryDir: library });
    server = http.createServer((req, res) => {
      // Mimic Connect mounting the handler at /api, which strips the prefix.
      req.url = req.url.replace(/^\/api/, '') || '/';
      middleware(req, res, () => {
        res.statusCode = 404;
        res.end('fell through');
      });
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${server.address().port}/api`;
  });

  afterEach(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  const put = (query, body, raw = false) =>
    fetch(`${base}/review?path=${encodeURIComponent(query)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: raw ? body : JSON.stringify(body),
    });

  it('GET /parts lists the library', async () => {
    const response = await fetch(`${base}/parts`);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect((await response.json()).parts).toHaveLength(4);
  });

  it('GET /file serves a sidecar', async () => {
    const response = await fetch(`${base}/file?path=${encodeURIComponent('kit/part_a.detected.json')}`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ candidates: [] });
  });

  it('GET /file serves model bytes', async () => {
    const response = await fetch(`${base}/file?path=${encodeURIComponent('kit/part_a.glb')}`);
    expect(response.headers.get('content-type')).toBe('model/gltf-binary');
    expect(await response.text()).toBe('GLB-BYTES');
  });

  it('GET /file refuses traversal', async () => {
    const response = await fetch(`${base}/file?path=${encodeURIComponent('../outside.json')}`);
    expect(response.status).toBe(403);
    expect(JSON.stringify(await response.json())).not.toContain('secret');
  });

  it('GET /file needs a path', async () => {
    expect((await fetch(`${base}/file`)).status).toBe(400);
  });

  it('PUT /review saves a valid review', async () => {
    const response = await put('kit/part_b.gltf', validReview());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ reviewPath: 'kit/part_b.review.json' });
    expect(JSON.parse(await fs.readFile(path.join(library, 'kit/part_b.review.json'), 'utf8')).version).toBe(1);
  });

  it('PUT /review rejects an invalid review with the reasons', async () => {
    const bad = validReview();
    bad.decisions[0].status = 'maybe';
    const response = await put('kit/part_b.gltf', bad);
    expect(response.status).toBe(400);
    expect((await response.json()).details[0]).toMatch(/status/);
  });

  it('PUT /review rejects a body that is not JSON', async () => {
    expect((await put('kit/part_b.gltf', 'not json {', true)).status).toBe(400);
  });

  it('PUT /review rejects an oversized body with a clean 413', async () => {
    const huge = JSON.stringify({ padding: 'x'.repeat(1_200_000) });
    expect((await put('kit/part_b.gltf', huge, true)).status).toBe(413);
    await expect(fs.access(path.join(library, 'kit/part_b.review.json'))).rejects.toThrow();
  });

  it('PUT /review refuses traversal', async () => {
    expect((await put('../evil.glb', validReview())).status).toBe(403);
  });

  it('rejects the wrong method on a known route', async () => {
    expect((await fetch(`${base}/parts`, { method: 'POST' })).status).toBe(405);
    expect((await fetch(`${base}/review?path=x`, { method: 'GET' })).status).toBe(405);
  });

  it('passes unknown routes on to the next handler', async () => {
    const response = await fetch(`${base}/something-else`);
    expect(response.status).toBe(404);
    expect(await response.text()).toBe('fell through');
  });
});
