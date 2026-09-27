#!/usr/bin/env node
import '../src/nodeShims.js'; // must run before any three/examples/jsm import below
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// See src/gltfGeometry.js for why this is a direct submodule import rather
// than the `Addons.js` barrel.
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

import { detectCandidates } from '../src/detect.js';
import { extractMeshGeometries } from '../src/gltfGeometry.js';
import { validateSidecar } from '../src/schema.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MODEL_EXTENSIONS = new Set(['.glb', '.gltf']);

// ---------------------------------------------------------------------------
// Argument parsing
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const args = { input: null, config: null, out: null };
  const rest = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--config') {
      args.config = argv[++i];
    } else if (arg === '--out') {
      args.out = argv[++i];
    } else {
      rest.push(arg);
    }
  }

  args.input = rest[0] ?? null;
  return args;
}

function loadConfig(configPath) {
  const defaultPath = path.join(__dirname, '..', 'config', 'default.json');
  const defaults = JSON.parse(fs.readFileSync(defaultPath, 'utf8'));
  if (!configPath) return defaults;

  const overrides = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  return {
    ...defaults,
    ...overrides,
    flatFace: { ...defaults.flatFace, ...overrides.flatFace },
    circular: { ...defaults.circular, ...overrides.circular },
  };
}

// ---------------------------------------------------------------------------
// Model loading (GLTFLoader.parse against a buffer - no DOM/fetch needed)
// ---------------------------------------------------------------------------

function loadModel(filePath) {
  const loader = new GLTFLoader();
  const buffer = fs.readFileSync(filePath);
  const isBinary = path.extname(filePath).toLowerCase() === '.glb';

  return new Promise((resolve, reject) => {
    const data = isBinary
      ? buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength)
      : buffer.toString('utf8');

    loader.parse(
      data,
      path.dirname(filePath) + path.sep,
      (gltf) => resolve(gltf.scene),
      (error) => reject(error)
    );
  });
}

// ---------------------------------------------------------------------------
// Per-file processing
// ---------------------------------------------------------------------------

async function processFile(filePath, config, outDir) {
  const scene = await loadModel(filePath);
  const meshGeometries = extractMeshGeometries(scene);

  if (meshGeometries.length === 0) {
    return { filePath, error: 'no meshes found in file', candidates: [] };
  }

  const allCandidates = [];
  const perMeshSummaries = [];

  for (const mesh of meshGeometries) {
    const { candidates, skippedBoundaryVertexIds, faceCount } = detectCandidates(mesh, config);
    // Namespace candidate ids by mesh so multi-mesh files don't collide.
    const namespaced = candidates.map((c) => ({ ...c, id: `${mesh.name}__${c.id}` }));
    allCandidates.push(...namespaced);
    perMeshSummaries.push({
      mesh: mesh.name,
      faceCount,
      candidateCount: candidates.length,
      skippedBoundaryVertices: skippedBoundaryVertexIds.length,
    });
  }

  const sidecar = {
    source: path.basename(filePath),
    generatedAt: new Date().toISOString(),
    config,
    candidates: allCandidates,
  };

  const validation = validateSidecar(sidecar);
  if (!validation.valid) {
    // A schema failure here means a bug in detect.js, not bad input - worth
    // surfacing loudly rather than writing a malformed sidecar silently.
    throw new Error(`Internal error: generated candidates failed schema validation for ${filePath}:\n` +
      validation.errors.join('\n'));
  }

  const outputDir = outDir ?? path.dirname(filePath);
  fs.mkdirSync(outputDir, { recursive: true });
  const outPath = path.join(outputDir, `${path.basename(filePath, path.extname(filePath))}.detected.json`);
  fs.writeFileSync(outPath, JSON.stringify(sidecar, null, 2));

  return { filePath, outPath, candidates: allCandidates, perMeshSummaries };
}

function findModelFiles(inputPath) {
  const stat = fs.statSync(inputPath);
  if (stat.isFile()) return [inputPath];

  const found = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (MODEL_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
        found.push(fullPath);
      }
    }
  };
  walk(inputPath);
  return found;
}

// ---------------------------------------------------------------------------
// Summary report
// ---------------------------------------------------------------------------

function printSummary(results) {
  console.log('\n--- Snap-point detection summary ---\n');

  let totalCandidates = 0;
  const allConfidences = [];
  const zeroCandidateFiles = [];
  const failedFiles = [];

  for (const result of results) {
    if (result.error) {
      failedFiles.push({ file: result.filePath, error: result.error });
      continue;
    }

    const count = result.candidates.length;
    totalCandidates += count;
    for (const c of result.candidates) allConfidences.push(c.confidence);

    if (count === 0) zeroCandidateFiles.push(result.filePath);

    console.log(`${result.filePath}`);
    console.log(`  -> ${result.outPath}`);
    for (const meshSummary of result.perMeshSummaries) {
      console.log(
        `     mesh "${meshSummary.mesh}": ${meshSummary.candidateCount} candidate(s)` +
        (meshSummary.skippedBoundaryVertices > 0
          ? ` (${meshSummary.skippedBoundaryVertices} boundary vertices skipped - check for non-manifold geometry)`
          : '')
      );
    }
  }

  console.log(`\nTotal candidates: ${totalCandidates} across ${results.length} file(s)`);

  if (allConfidences.length > 0) {
    const min = Math.min(...allConfidences).toFixed(2);
    const max = Math.max(...allConfidences).toFixed(2);
    const avg = (allConfidences.reduce((a, b) => a + b, 0) / allConfidences.length).toFixed(2);
    console.log(`Confidence range: ${min} - ${max} (avg ${avg})`);
  }

  if (zeroCandidateFiles.length > 0) {
    console.log(`\n⚠ Files with zero candidates (check these first):`);
    zeroCandidateFiles.forEach((f) => console.log(`  - ${f}`));
  }

  if (failedFiles.length > 0) {
    console.log(`\n✗ Files that failed to process:`);
    failedFiles.forEach(({ file, error }) => console.log(`  - ${file}: ${error}`));
  }

  console.log('');
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

async function main() {
  const { input, config: configPath, out } = parseArgs(process.argv.slice(2));

  if (!input) {
    console.error('Usage: snap-detect <model-path-or-directory> [--config <path>] [--out <dir>]');
    process.exit(1);
  }

  const config = loadConfig(configPath);
  const files = findModelFiles(input);

  if (files.length === 0) {
    console.error(`No .glb/.gltf files found at: ${input}`);
    process.exit(1);
  }

  const results = [];
  for (const file of files) {
    try {
      results.push(await processFile(file, config, out));
    } catch (error) {
      results.push({ filePath: file, error: error.message, candidates: [] });
    }
  }

  printSummary(results);

  if (results.some((r) => r.error)) process.exitCode = 1;
}

main();
