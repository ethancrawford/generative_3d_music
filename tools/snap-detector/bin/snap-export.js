#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { exportLibrary } from '../src/exportLibrary.js';
import { ENV_VAR, resolveLibraryDir } from '../src/libraryConfig.js';

const toolRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appRoot = path.resolve(toolRoot, '..', '..');

const USAGE = 'Usage: pnpm export-library [library-folder] [--dry-run]';
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function printReport({ exported, skipped, failed, notExported, libraryFile }, dryRun) {
  for (const part of exported) {
    const notes = [
      part.withoutRole > 0 && `${part.withoutRole} without a role`,
      part.pending > 0 && `${part.pending} still pending`,
    ].filter(Boolean);
    console.log(
      `${part.isNew ? '+' : '~'} ${part.modelPath}: ${plural(part.snapPoints, 'snap point')}` +
      (notes.length > 0 ? ` (${notes.join(', ')})` : '')
    );
    if (part.orphanedAccepted > 0) {
      console.log(`  ⚠ ${plural(part.orphanedAccepted, 'accepted point')} no longer match the detection and were left out`);
    }
  }
  if (skipped.length > 0) {
    console.log(`\nSkipped ${plural(skipped.length, 'part')}:`);
    skipped.forEach(({ modelPath, reason }) => console.log(`  - ${modelPath}: ${reason}`));
  }
  if (notExported.length > 0) {
    console.log('\nIn the library file but not updated by this run (left as they are):');
    notExported.forEach((id) => console.log(`  - ${id}`));
  }
  if (failed.length > 0) {
    console.log(`\n✗ Failed ${plural(failed.length, 'part')}:`);
    failed.forEach(({ modelPath, error }) => console.log(`  - ${modelPath}: ${error}`));
  }

  const target = path.relative(process.cwd(), libraryFile);
  console.log(
    dryRun
      ? `\nDry run: ${plural(exported.length, 'part')} would be written to ${target}`
      : `\nExported ${plural(exported.length, 'part')} to ${target}`
  );
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { 'dry-run': { type: 'boolean', default: false }, help: { type: 'boolean', short: 'h', default: false } },
  });
  if (values.help) return console.log(USAGE);
  if (positionals.length > 1) throw new Error(USAGE);

  const libraryDir = positionals[0] ? path.resolve(positionals[0]) : resolveLibraryDir({ toolRoot }).libraryDir;
  if (!libraryDir) {
    throw new Error(`No library folder: set libraryDir in config/local.json or ${ENV_VAR}, or pass one.\n${USAGE}`);
  }

  const dryRun = values['dry-run'];
  const report = await exportLibrary({ libraryDir, appRoot, dryRun });
  printReport(report, dryRun);
  if (report.failed.length > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
