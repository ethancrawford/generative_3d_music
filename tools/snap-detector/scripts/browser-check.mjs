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
// decisions, undetected parts, read-only mode, and editing: adding a
// candidate on the surface, moving/resizing, class switch, delete, reset to
// detected, and undo/redo. (The gizmo handles themselves are not dragged;
// a hook commits a transform exactly as releasing a handle does.)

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


  // --- editing: adding, moving, resizing, undo ----------------------------
  await open('part=alpha.gltf');
  const count = () => page.evaluate(() => window.__snapViewer.candidates.length);
  const candidateById = (id) => page.evaluate((x) => window.__snapViewer.candidates.find((c) => c.id === x) ?? null, id);
  const waitSaved = () => page.waitForFunction(() => document.getElementById('save-text').textContent === 'saved');
  const before = await count();

  await page.keyboard.press('n');
  check('N turns add mode on and shows a banner',
    (await page.evaluate(() => window.__snapViewer.addMode)) && (await page.isVisible('#mode-banner')));
  await page.keyboard.press('Escape');
  check('Esc cancels add mode', !(await page.evaluate(() => window.__snapViewer.addMode)) && !(await page.isVisible('#mode-banner')));

  await page.keyboard.press('n');
  const canvas = await page.$eval('#viewport canvas', (c) => { const r = c.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  let placed = false;
  for (const fy of [0.5, 0.45, 0.55, 0.4, 0.6, 0.35, 0.65]) {
    for (const fx of [0.5, 0.45, 0.55, 0.4, 0.6, 0.35, 0.65]) {
      if (placed) break;
      await page.mouse.click(canvas.x + canvas.w * fx, canvas.y + canvas.h * fy);
      placed = !(await page.evaluate(() => window.__snapViewer.addMode));
    }
  }
  check('a click on the model places a candidate and ends add mode', placed && (await count()) === before + 1);
  check('the new candidate is selected, accepted, and has the move gizmo ready',
    (await selected()) === 'manual_001' && (await statuses()).manual_001 === 'accepted' &&
    (await page.evaluate(() => window.__snapViewer.editMode)) === 'translate');
  const placedAt = await candidateById('manual_001');
  check('it is a face with a unit normal and a part-relative size',
    placedAt.type.class === 'face' && Math.abs(Math.hypot(...placedAt.normal) - 1) < 1e-9 && placedAt.type.size.w > 0);
  await waitSaved();
  check('it is saved in the review file\'s manual list', readReview('alpha').manual.length === 1 && readReview('alpha').manual[0].id === 'manual_001');

  // stand-in for dragging the move and size handles
  await page.evaluate(({ id, p }) => window.__snapViewer.applyTransform(id, { position: [p[0] + 0.05, p[1], p[2]] }), { id: 'manual_001', p: placedAt.position });
  const moved = await candidateById('manual_001');
  check('moving changes the position', Math.abs(moved.position[0] - placedAt.position[0] - 0.05) < 1e-9);
  await page.evaluate(() => window.__snapViewer.applyTransform('manual_001', { scale: [2, 0.5, 1] }));
  const resized = await candidateById('manual_001');
  check('resizing scales width and height independently',
    Math.abs(resized.type.size.w - 2 * placedAt.type.size.w) < 1e-9 && Math.abs(resized.type.size.h - 0.5 * placedAt.type.size.h) < 1e-9);
  await waitSaved();
  check('edits to a manual candidate are saved', Math.abs(readReview('alpha').manual[0].size.w - resized.type.size.w) < 1e-9);

  await page.keyboard.press('Control+z');
  check('Ctrl+Z undoes the resize', Math.abs((await candidateById('manual_001')).type.size.w - placedAt.type.size.w) < 1e-9);
  await page.keyboard.press('Control+Shift+Z');
  check('Ctrl+Shift+Z redoes it', Math.abs((await candidateById('manual_001')).type.size.w - resized.type.size.w) < 1e-9);

  await page.click('#manual-row [data-class="circular"]');
  check('the class switch turns a manual face into a circle', (await candidateById('manual_001')).type.class === 'circular');
  await page.keyboard.press('Control+z');
  check('and undo turns it back', (await candidateById('manual_001')).type.class === 'face');

  await page.click('#delete-manual');
  check('Delete removes a manual candidate and clears the selection', (await count()) === before && (await selected()) === null);
  await page.keyboard.press('Control+z');
  check('undo brings it back', (await count()) === before + 1 && (await candidateById('manual_001')) !== null);
  await waitSaved();

  // editing a detected candidate
  await page.click('#candidate-list .candidate-row:not([data-candidate-id^="manual_"])');
  const detectedId = await selected();
  const original = await candidateById(detectedId);
  await page.keyboard.press('m');
  check('M toggles the move gizmo on the selection', (await page.evaluate(() => window.__snapViewer.editMode)) === 'translate');
  await page.keyboard.press('t');
  await page.keyboard.press('s');
  check('T then S switch the mode', (await page.evaluate(() => window.__snapViewer.editMode)) === 'scale');
  await page.keyboard.press('s');
  check('pressing the same key again turns it off', (await page.evaluate(() => window.__snapViewer.editMode)) === null);

  await page.evaluate(({ id, p }) => window.__snapViewer.applyTransform(id, { position: [p[0], p[1] + 0.1, p[2]] }), { id: detectedId, p: original.position });
  check('a moved detected candidate is marked edited', await page.isVisible(`.candidate-row[data-candidate-id="${detectedId}"]`) &&
    (await page.textContent(`.candidate-row[data-candidate-id="${detectedId}"] .label`)).includes('✎'));
  check('"Reset to detected" appears', await page.isVisible('#reset-override'));
  await waitSaved();
  const withOverride = readReview('alpha').decisions.find((d) => d.override);
  check('the file keeps the detected signature and stores the override separately',
    withOverride && Math.abs(withOverride.signature.position[1] - original.position[1]) < 1e-9 &&
    Math.abs(withOverride.override.position[1] - original.position[1] - 0.1) < 1e-9);

  await page.click('#reset-override');
  check('Reset returns it to the detected geometry', Math.abs((await candidateById(detectedId)).position[1] - original.position[1]) < 1e-9 && !(await page.isVisible('#reset-override')));
  await page.keyboard.press('Control+z');
  check('and is itself undoable', Math.abs((await candidateById(detectedId)).position[1] - original.position[1] - 0.1) < 1e-9);
  await waitSaved();

  await page.reload();
  await page.waitForSelector('.candidate-row');
  check('manual candidates and edits survive a reload',
    (await count()) === before + 1 && Math.abs((await candidateById(detectedId)).position[1] - original.position[1] - 0.1) < 1e-9);
  check('the picker counts the manual candidate', /\/33/.test(await page.$eval('#part-select option:checked', (o) => o.textContent)));

  // typing must not trigger the edit keys
  await page.click('#candidate-list .candidate-row:not([data-candidate-id^="manual_"])');
  await page.click('#role-input');
  await page.keyboard.type('mstn');
  check('typing m, s, t, n in the role field does not switch modes',
    (await page.evaluate(() => window.__snapViewer.editMode)) === null && !(await page.evaluate(() => window.__snapViewer.addMode)));
  await page.keyboard.press('Escape');

  // --- library workflow: refresh, part keys, bulk, hide completed -----------
  await open('part=alpha.gltf');
  const optionIds = () => page.$$eval('#part-select option', (os) => os.map((o) => o.value));
  const openLabel = () => text('#source-label');
  const waitLabel = (name) => page.waitForFunction((n) => document.getElementById('source-label').textContent === n, name);

  fs.writeFileSync(path.join(library, 'gamma.gltf'), model);
  fs.writeFileSync(path.join(library, 'gamma.detected.json'), sidecar);
  check('a file copied in is not listed until a re-scan', !(await optionIds()).includes('gamma.gltf'));
  await page.click('#refresh-parts');
  await page.waitForFunction(() => [...document.querySelectorAll('#part-select option')].some((o) => o.value === 'gamma.gltf'));
  check('Refresh lists it, enabled, and the open part is untouched',
    (await page.$eval('#part-select option[value="gamma.gltf"]', (o) => !o.disabled)) && (await openLabel()) === 'alpha.gltf');

  await page.keyboard.press(']');
  await waitLabel('beta.gltf');
  check('] opens the next detected part', true);
  await page.keyboard.press('[');
  await waitLabel('alpha.gltf');
  check('[ goes back', true);
  await page.keyboard.press(']'); await waitLabel('beta.gltf');
  await page.keyboard.press(']'); await waitLabel('gamma.gltf');
  await page.keyboard.press(']'); // nowhere further: the undetected part is skipped, no wrap
  await page.waitForTimeout(300);
  check('] skips undetected parts and stops at the end', (await openLabel()) === 'gamma.gltf');

  const pendingCount = async () => Object.values(await statuses()).filter((s) => s === 'pending').length;
  const pendingBefore = await pendingCount();
  const bulkLabel = await text('#bulk-accept');
  check('the bulk button counts the pending candidates shown', bulkLabel === `Accept ${pendingBefore} shown`, bulkLabel);
  await page.click('#bulk-accept');
  check('it asks for confirmation first, without changing anything',
    (await page.isVisible('#bulk-confirm')) && (await text('#bulk-confirm-text')).includes(`${pendingBefore} pending`) && (await pendingCount()) === pendingBefore);
  await page.click('#bulk-confirm-no');
  check('Cancel changes nothing', !(await page.isVisible('#bulk-confirm')) && (await pendingCount()) === pendingBefore);
  await page.click('#bulk-accept');
  await page.click('#bulk-confirm-yes');
  check('Confirm accepts them all', (await pendingCount()) === 0 && Object.values(await statuses()).every((s) => s === 'accepted'));
  check('and the buttons are now disabled', await page.$eval('#bulk-accept', (b) => b.disabled));
  await page.keyboard.press('Control+z');
  check('one undo step restores them all', (await pendingCount()) === pendingBefore);
  await page.keyboard.press('Control+Shift+z');
  check('and redo re-applies', (await pendingCount()) === 0);

  await page.waitForTimeout(900); // autosave
  check('the bulk change is saved', readReview('gamma').decisions.every((d) => d.status === 'accepted'));

  // A confidence filter limits what a bulk action touches.
  await page.keyboard.press('Control+z');
  await page.$eval('#confidence-filter', (el) => { el.value = el.max; el.dispatchEvent(new Event('input', { bubbles: true })); });
  const shownCount = Number((await text('#bulk-reject')).match(/\d+/)[0]);
  check('filters narrow the bulk count', shownCount < pendingBefore, `${shownCount} of ${pendingBefore}`);
  await page.$eval('#confidence-filter', (el) => { el.value = el.min; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.keyboard.press('Control+Shift+z');

  // Hide completed / next undecided
  const gammaText = () => page.$eval('#part-select option[value="gamma.gltf"]', (o) => o.textContent);
  check('gamma now reads as fully decided', /(\d+)\/\1$/.test(await gammaText()), await gammaText());
  await page.check('#hide-completed');
  check('hide completed keeps the open part listed', (await optionIds()).includes('gamma.gltf'));
  await page.click('#next-undecided');
  await page.waitForFunction(() => ['alpha.gltf', 'beta.gltf'].includes(document.getElementById('source-label').textContent));
  check('Next undecided opens a part with candidates left', ['alpha.gltf', 'beta.gltf'].includes(await openLabel()));
  check('hide completed now hides the finished part', !(await optionIds()).includes('gamma.gltf'));
  await page.uncheck('#hide-completed');
  check('and unticking brings it back', (await optionIds()).includes('gamma.gltf'));

  // Window focus re-scan
  fs.writeFileSync(path.join(library, 'delta.gltf'), model);
  fs.writeFileSync(path.join(library, 'delta.detected.json'), sidecar);
  await page.waitForTimeout(2100);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.waitForFunction(() => [...document.querySelectorAll('#part-select option')].some((o) => o.value === 'delta.gltf'));
  check('coming back to the window re-scans the library', true);

  // --- read-only mode ------------------------------------------------------
  await open('model=/sample.gltf&candidates=/sample.detected.json');
  await page.click('.candidate-row');
  await page.keyboard.press('a');
  await page.keyboard.press('n');
  await page.keyboard.press('m');
  check('read-only: nothing can be changed',
    (await page.$$eval('#detail .status-buttons button', (b) => b.every((x) => x.disabled))) &&
    Object.values(await statuses()).every((s) => s === 'pending') &&
    (await page.$eval('#add-button', (b) => b.disabled)) &&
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
