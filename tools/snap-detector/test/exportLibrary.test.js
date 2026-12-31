import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exportLibrary, LIBRARY_FILE } from '../src/exportLibrary.js';
import { decisionFor, serializeReview } from '../src/review.js';
import { ObjectLibrary } from '../../../src/domain/visual/ObjectLibrary.js';

const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');
let sandbox, libraryDir, appRoot, model, sidecarText, candidates;

const libraryFile = () => path.join(appRoot, LIBRARY_FILE);
const readLibrary = async () => JSON.parse(await fs.readFile(libraryFile(), 'utf8'));
const run = (options) => exportLibrary({ libraryDir, appRoot, ...options });
const exists = (file) => fs.access(file).then(() => true, () => false);

async function addPart(stem, { status = 'accepted', role = 'mount', review = true, sidecar = true, modelText = model } = {}) {
  const base = path.join(libraryDir, stem);
  await fs.mkdir(path.dirname(base), { recursive: true });
  await fs.writeFile(`${base}.gltf`, modelText);
  if (sidecar) await fs.writeFile(`${base}.detected.json`, sidecarText);
  if (review) {
    const doc = serializeReview({ source: stem, decisions: [decisionFor(candidates[0], { status, role })] });
    await fs.writeFile(`${base}.review.json`, JSON.stringify(doc));
  }
}

beforeEach(async () => {
  sandbox = await fs.mkdtemp(path.join(os.tmpdir(), 'snap-export-'));
  libraryDir = path.join(sandbox, 'library');
  appRoot = path.join(sandbox, 'app');
  await fs.mkdir(libraryDir);
  model = await fs.readFile(path.join(fixtures, 'test_part.gltf'), 'utf8');
  sidecarText = await fs.readFile(path.join(fixtures, 'test_part.detected.json'), 'utf8');
  candidates = JSON.parse(sidecarText).candidates;
});
afterEach(() => fs.rm(sandbox, { recursive: true, force: true }));

describe('exportLibrary', () => {
  it('writes an entry the app accepts, and copies the model', async () => {
    await addPart('set a/Part.001');
    const report = await run();

    expect(report.failed).toEqual([]);
    expect(report.exported).toMatchObject([{ id: 'kitbash_set_a_part_001', snapPoints: 1, withoutRole: 0, isNew: true }]);
    const [entry] = await readLibrary();
    expect(entry.model.path).toBe('/assets/models/kitbash/set%20a/Part.001.gltf');
    expect(entry.boundingSize.every((n) => n > 0)).toBe(true);
    expect(await fs.readFile(path.join(appRoot, 'public', decodeURIComponent(entry.model.path)), 'utf8')).toBe(model);

    const library = new ObjectLibrary();
    expect(library.loadObjects(await readLibrary())).toBe(1);
    expect(library.getObject(entry.id).snapPoints[0].role).toBe('mount');
  });

  it('keeps hand edits on re-export, and clears points whose approval was withdrawn', async () => {
    await addPart('part');
    await run();
    const [entry] = await readLibrary();
    await fs.writeFile(libraryFile(), JSON.stringify([{ ...entry, tags: ['reactor_core'] }]));

    await addPart('part', { status: 'rejected' });
    await run();
    expect(await readLibrary()).toEqual([{ ...entry, tags: ['reactor_core'], snapPoints: [] }]);
  });

  it('writes nothing on a dry run', async () => {
    await addPart('part');
    expect((await run({ dryRun: true })).exported).toHaveLength(1);
    expect(await exists(appRoot)).toBe(false);
  });

  it('skips parts that are unreviewed or have nothing accepted', async () => {
    await addPart('unreviewed', { review: false });
    await addPart('rejected', { status: 'rejected' });
    const report = await run();
    expect(report.skipped.map((s) => s.reason).sort()).toEqual(['not reviewed', 'nothing accepted']);
    expect(await exists(libraryFile())).toBe(false);
  });

  it('reports a bad part and still exports the good ones', async () => {
    await addPart('good');
    await addPart('undetected', { sidecar: false });
    await addPart('external', { modelText: JSON.stringify({ ...JSON.parse(model), buffers: [{ uri: 'x.bin' }] }) });
    await addPart('clash-1');
    await addPart('clash_1');
    const report = await run();
    expect(report.exported.map((p) => p.modelPath)).toEqual(['good.gltf']);
    const errors = Object.fromEntries(report.failed.map((f) => [f.modelPath, f.error]));
    expect(errors['undetected.gltf']).toMatch(/pnpm detect/);
    expect(errors['external.gltf']).toMatch(/x\.bin/);
    expect(errors['clash-1.gltf']).toMatch(/same id/);
    expect(errors['clash_1.gltf']).toMatch(/same id/);
  });

  it('refuses to wipe an exported part when all its approvals are orphaned', async () => {
    await addPart('part');
    await run();
    const before = await readLibrary();
    await fs.writeFile(path.join(libraryDir, 'part.detected.json'), JSON.stringify({ candidates: [] }));
    expect((await run()).failed[0].error).toMatch(/none of its accepted points/);
    expect(await readLibrary()).toEqual(before);
  });

  it('leaves entries it did not export, and names them', async () => {
    await addPart('part');
    await fs.mkdir(path.dirname(libraryFile()), { recursive: true });
    await fs.writeFile(libraryFile(), JSON.stringify([{ id: 'kitbash_gone' }]));
    expect((await run()).notExported).toEqual(['kitbash_gone']);
    expect((await readLibrary()).map((e) => e.id)).toEqual(['kitbash_gone', 'kitbash_part']);
  });

  it('stops before writing anything if the library file is broken', async () => {
    await addPart('part');
    await fs.mkdir(path.dirname(libraryFile()), { recursive: true });
    await fs.writeFile(libraryFile(), '[oops');
    await expect(run()).rejects.toThrow(/not valid JSON/);
    expect(await exists(path.join(appRoot, 'public'))).toBe(false);
  });
});
