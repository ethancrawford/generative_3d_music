// End-to-end check of the review viewer in a real browser.
//
//   pnpm browser-check
//
// Optional: needs Playwright and a Chromium it can launch (neither is a
// dependency of this package - install them yourself, e.g.
// `pnpm add -D playwright && pnpm exec playwright install chromium`).
// Unit tests cover the logic; this catches what only a browser shows (for
// example, the autosave timer bug that "Illegal invocation" produced only
// in real browsers).
//
// It builds a throwaway library from fixtures/, starts the viewer's dev
// server against it on a free port, and exercises: click-to-select,
// A/R/P/J/K/Esc, typing in the role field, autosave to <stem>.review.json,
// persistence across reload, a failing save and its retry, orphaned
// decisions, undetected parts, and read-only mode.

import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let playwright;
try {
  playwright = await import('playwright');
} catch {
  console.error('Playwright is not installed - see the comment at the top of scripts/browser-check.mjs.');
  process.exit(2);
}

const freePort = () => new Promise((resolve, reject) => {
  const server = net.createServer();
  server.listen(0, () => { const { port } = server.address(); server.close(() => resolve(port)); });
  server.on('error', reject);
});

// ---- throwaway library ---------------------------------------------------
const library = fs.mkdtempSync(path.join(os.tmpdir(), 'snap-browser-check-'));
const model = fs.readFileSync(path.join(root, 'fixtures', 'test_part.gltf'));
const sidecar = fs.readFileSync(path.join(root, 'fixtures', 'test_part.detected.json'));
for (const stem of ['alpha', 'beta']) {
  fs.writeFileSync(path.join(library, `${stem}.gltf`), model);
  fs.writeFileSync(path.join(library, `${stem}.detected.json`), sidecar);
}
fs.writeFileSync(path.join(library, 'undetected.gltf'), model); // no sidecar

// ---- dev server ----------------------------------------------------------
process.env.SNAP_LIBRARY_DIR = library;
const { createServer } = await import('vite');
const port = await freePort();
const server = await createServer({
  configFile: path.join(root, 'viewer', 'vite.config.js'),
  server: { port, strictPort: true },
  logLevel: 'warn',
});
await server.listen();
const base = `http://localhost:${port}`;

// ---- harness -------------------------------------------------------------
const outcomes = [];
const check = (name, ok, detail = '') => {
  outcomes.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};

const browser = await playwright.chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1400, height: 850 } });
const pageErrors = [];
page.on('pageerror', (error) => pageErrors.push(error.message));

const text = (selector) => page.textContent(selector);
const selected = () => page.evaluate(() => window.__snapViewer.selectedId);
const statuses = () => page.evaluate(() => window.__snapViewer.status);
const open = async (query) => {
  await page.goto(`${base}/?${query}`);
  await page.waitForSelector('.candidate-row');
};
const reviewPath = (stem) => path.join(library, `${stem}.review.json`);
const readReview = (stem) => JSON.parse(fs.readFileSync(reviewPath(stem), 'utf8'));

try {
  // --- selecting, keys, role, autosave, reload -----------------------------
  await open('part=alpha.gltf');
  const firstRow = await page.$eval('.candidate-row', (row) => row.dataset.candidateId);
  const point = await page.evaluate((id) => window.__snapViewer.screenPositionOf(id), firstRow);
  await page.mouse.click(point.x, point.y);
  const first = await selected();
  check('clicking a dot selects a candidate', first !== null);

  await page.keyboard.press('a');
  check('A accepts', (await statuses())[first] === 'accepted');
  await page.keyboard.press('j');
  const second = await selected();
  check('J steps to another candidate', second !== null && second !== first);
  await page.keyboard.press('r');
  check('R rejects without advancing', (await statuses())[second] === 'rejected' && (await selected()) === second);
  await page.keyboard.press('j');
  check('J after R moves on rather than sticking', (await selected()) !== second);
  await page.keyboard.press('k');
  check('K from a rejected (hidden) selection goes to the one above it', (await selected()) === first);

  await page.keyboard.press('p');
  check('P returns to pending', (await statuses())[first] === 'pending');
  await page.keyboard.press('a');

  await page.click('#role-input');
  await page.keyboard.type('arm rest');
  const afterTyping = await statuses();
  check('typing in the role field does not trigger shortcuts', afterTyping[first] === 'accepted' && afterTyping[second] === 'rejected');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  check('Enter then Esc leaves the field then deselects', (await selected()) === null);

  await page.waitForFunction(() => document.getElementById('save-text').textContent === 'saved');
  const saved = readReview('alpha');
  check('review file written beside the model with status and role',
    saved.decisions.some((d) => d.status === 'accepted' && d.role === 'arm rest') &&
    saved.decisions.some((d) => d.status === 'rejected'));

  await page.reload();
  await page.waitForSelector('.candidate-row');
  const reloaded = await statuses();
  check('decisions survive a reload', reloaded[first] === 'accepted' && reloaded[second] === 'rejected');
  check('picker shows progress', /— 2\/32/.test(await page.$eval('#part-select option:checked', (o) => o.textContent)));

  // --- switching parts, undetected parts -----------------------------------
  const options = await page.$$eval('#part-select option', (o) => o.map((x) => ({ text: x.textContent, disabled: x.disabled })));
  check('undetected part is listed, disabled, with a hint', options.some((o) => o.disabled && o.text.includes('undetected') && o.text.includes('snap-detect')));
  await page.selectOption('#part-select', 'beta.gltf');
  await page.waitForFunction(() => document.getElementById('source-label').textContent === 'beta.gltf');
  await page.keyboard.press('j');
  check('shortcuts work straight after using the picker', (await selected()) !== null);
  check('a role used in another part is offered for autocomplete',
    (await page.$$eval('#role-options option', (o) => o.map((x) => x.value))).includes('arm rest'));

  // --- failing save --------------------------------------------------------
  await page.route('**/api/review**', (route) =>
    route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"disk full"}' }));
  await page.keyboard.press('a');
  await page.waitForFunction(() => document.getElementById('save-text').textContent.startsWith('save failed'));
  check('failed save is reported, with the reason on hover', (await page.getAttribute('#save-indicator', 'title')).includes('disk full'));
  await page.selectOption('#part-select', 'alpha.gltf');
  await page.waitForTimeout(500);
  check('switching part is refused while a save has failed', (await text('#source-label')).includes('could not be saved'));
  await page.unroute('**/api/review**');
  await page.keyboard.press('j');
  await page.keyboard.press('r');
  await page.waitForFunction(() => document.getElementById('save-text').textContent === 'saved');
  check('the next change retries and both changes reach the file', readReview('beta').decisions.length === 2);

  // --- orphans -------------------------------------------------------------
  fs.writeFileSync(reviewPath('alpha'), JSON.stringify({
    version: 1, source: 'alpha', savedAt: new Date().toISOString(),
    decisions: [
      { signature: { class: 'face', position: [9, 9, 9], normal: [0, 1, 0], size: 1 }, status: 'accepted', role: 'lost', lastSeenId: 'old_1' },
    ],
  }));
  await open('part=alpha.gltf');
  check('unmatched decisions appear as orphans', (await text('#orphans-summary')).includes('(1)'));
  await page.click('#orphans-summary');
  await page.click('#orphans-list button');
  await page.waitForFunction(() => document.getElementById('save-text').textContent === 'saved');
  check('discarding an orphan removes it from the file', readReview('alpha').decisions.length === 0);

  // --- read-only mode ------------------------------------------------------
  await open('model=/sample.gltf&candidates=/sample.detected.json');
  await page.click('.candidate-row');
  await page.keyboard.press('a');
  check('read-only: nothing can be changed',
    (await page.$$eval('#detail .status-buttons button', (b) => b.every((x) => x.disabled))) &&
    Object.values(await statuses()).every((s) => s === 'pending') &&
    (await text('#save-text')).includes('read-only'));

  check('no uncaught page errors', pageErrors.length === 0, pageErrors.join(' | '));
} finally {
  await browser.close();
  await server.close();
  fs.rmSync(library, { recursive: true, force: true });
}

const failed = outcomes.filter((ok) => !ok).length;
console.log(failed === 0 ? `\nAll ${outcomes.length} checks passed.` : `\n${failed} of ${outcomes.length} checks FAILED.`);
process.exit(failed === 0 ? 0 : 1);
