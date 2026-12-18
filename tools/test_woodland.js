#!/usr/bin/env node
// Woodland-unchanged check (docs/PROJECTS_PLAN.md stage 0).
//
// Loads every page with no project chosen (no ?project=) in headless Chromium, once with this
// checkout and once with a baseline (by default origin/main), in two situations — a fresh device and
// a device that already holds Woodland data — and compares everything left in browser storage:
// every localStorage and sessionStorage key and value, and every IndexedDB database, object store,
// record key and record value (images by type, size and SHA-256). They must be byte-identical.
// Also reports 404s and page errors that this checkout has and the baseline doesn't, and fails if
// anything project-related (sidescroll.projects.v1, a sidescroll-project-* database) appears.
//
// Usage:
//   node tools/test_woodland.js                      baseline = origin/main (git archive)
//   node tools/test_woodland.js --baseline main~1    any git ref
//   node tools/test_woodland.js --baseline-dir DIR   a folder holding the baseline files
//   node tools/test_woodland.js --names-only         compare names only (keys, databases, stores, record keys)
//   node tools/test_woodland.js --pages index,play   only these pages (names from PAGES below)
// Needs Playwright (preinstalled in Claude sessions; in CI: npm i playwright && npx playwright install chromium).
// Time is frozen (Date) and Math.random is seeded, so two runs of the same files store the same bytes.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

let chromium;
try { ({ chromium } = require('playwright')); } catch (_) {
  try { ({ chromium } = require(path.join(execFileSync('npm', ['root', '-g']).toString().trim(), 'playwright'))); } catch (error) {
    console.error('Playwright is not installed (npm i playwright && npx playwright install chromium).');
    process.exit(2);
  }
}

const root = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const flag = name => args.includes(name);
const option = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const NAMES_ONLY = flag('--names-only');

// Every page, in the order a person might visit them. wait = ms to let it settle (the game saves on load).
const PAGES = [
  // Woodland's splash (no ?project= is the project list, start-screen.js), then the list itself.
  { name: 'index', url: 'index.html?project=main', wait: 3000 },
  { name: 'start', url: 'index.html', wait: 1500 },
  { name: 'play', url: 'play.html', wait: 6000 },
  { name: 'player', url: 'play.html?mode=player', wait: 6000 },
  { name: 'walk-lab', url: 'walk-lab.html', wait: 5000 },
  { name: 'asset-lab', url: 'asset-lab.html', wait: 4000 },
  { name: 'light-lab', url: 'light-lab.html', wait: 2500 },
  { name: 'puzzle-lab', url: 'puzzle-lab.html', wait: 2500 },
  { name: 'world-lab', url: 'world-lab.html', wait: 3000 },
  { name: 'design-lab', url: 'design-lab.html', wait: 2500 },
  { name: 'concept-lab', url: 'concept-lab.html', wait: 2500 },
  { name: 'publish-lab', url: 'publish-lab.html', wait: 3000 },
  { name: 'project-snapshot', url: 'project-snapshot.html', wait: 2500 }
];
const only = (option('--pages') || '').split(',').filter(Boolean);
const pages = only.length ? PAGES.filter(p => only.includes(p.name)) : PAGES;

// ---- The baseline files --------------------------------------------------------------------------------
function baselineDir() {
  const dir = option('--baseline-dir');
  if (dir) return path.resolve(dir);
  const ref = option('--baseline') || 'origin/main';
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'woodland-baseline-'));
  try {
    const tar = execFileSync('git', ['-C', root, 'archive', '--format=tar', ref], { maxBuffer: 1 << 30 });
    execFileSync('tar', ['-x', '-C', out], { input: tar, maxBuffer: 1 << 30 });
  } catch (error) {
    console.error(`Could not read the baseline ${ref} from git (${error.message.split('\n')[0]}). Use --baseline-dir.`);
    process.exit(2);
  }
  return out;
}

// ---- A tiny static server (no python needed) -----------------------------------------------------------
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.wav': 'audio/wav' };
function serve(dir) {
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      const file = path.join(dir, decodeURIComponent(req.url.split(/[?#]/)[0]));
      if (!file.startsWith(dir)) { res.writeHead(403); res.end(); return; }
      fs.readFile(file, (error, body) => {
        if (error) { res.writeHead(404); res.end('not found'); return; }
        res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream' });
        res.end(body);
      });
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

// ---- In the page ---------------------------------------------------------------------------------------
const SEEDED_RANDOM = `(() => { let s = 0x2f6b1d3; Math.random = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; })();`;

// A device that already holds Woodland: its own copy of every published key, play progress, an
// imported image in the artwork database and a remembered view in sessionStorage.
async function seedDevice(page, base, dir) {
  global.window = {};
  delete require.cache[path.join(dir, 'project-defaults-data.js')];
  require(path.join(dir, 'project-defaults-data.js'));
  const storage = global.window.SIDESCROLL_PROJECT_DEFAULTS?.storage || {};
  delete global.window;
  await page.goto(`${base}/manifest.json`);
  await page.evaluate(async ({ storage }) => {
    for (const [key, value] of Object.entries(storage)) localStorage.setItem(key, value);
    localStorage.setItem('sidescroll.player.position.v1', JSON.stringify({ x: 12.5, facing: 1 }));
    localStorage.setItem('sidescroll.player.inventory.v1', JSON.stringify({ items: [] }));
    localStorage.setItem('sidescroll.editor.recent-colours', JSON.stringify(['#ff0000', '#00ff00']));
    sessionStorage.setItem('sidescroll.story.folded', JSON.stringify({ components: true }));
    const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg=='), c => c.charCodeAt(0));
    await new Promise((resolve, reject) => {
      const request = indexedDB.open('sidescroll-animlab-art-v1', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('atlas-images');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const tx = request.result.transaction('atlas-images', 'readwrite');
        tx.objectStore('atlas-images').put(new Blob([png], { type: 'image/png' }), 'image-woodland-check');
        tx.oncomplete = () => { request.result.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
    });
  }, { storage });
}

// Everything in storage, as plain data. Images are summarised by type, size and SHA-256.
async function dump(page, base) {
  await page.goto(`${base}/manifest.json`);
  return page.evaluate(async () => {
    const hex = async buffer => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buffer)), n => n.toString(16).padStart(2, '0')).join('');
    const plain = async value => {
      if (value instanceof Blob) return { blob: value.type, size: value.size, sha256: await hex(await value.arrayBuffer()) };
      if (value instanceof ArrayBuffer) return { buffer: value.byteLength, sha256: await hex(value) };
      if (Array.isArray(value)) return Promise.all(value.map(plain));
      if (value && typeof value === 'object') {
        const out = {};
        for (const key of Object.keys(value).sort()) out[key] = await plain(value[key]);
        return out;
      }
      return value;
    };
    const store = s => Object.fromEntries(Array.from({ length: s.length }, (_, i) => s.key(i)).sort().map(k => [k, s.getItem(k)]));
    const databases = {};
    for (const info of (await indexedDB.databases()).sort((a, b) => a.name.localeCompare(b.name))) {
      const db = await new Promise((resolve, reject) => { const r = indexedDB.open(info.name); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
      const stores = {};
      for (const name of Array.from(db.objectStoreNames).sort()) {
        const records = await new Promise((resolve, reject) => {
          const out = [];
          const cursor = db.transaction(name).objectStore(name).openCursor();
          cursor.onsuccess = () => { const c = cursor.result; if (!c) return resolve(out); out.push([c.key, c.value]); c.continue(); };
          cursor.onerror = () => reject(cursor.error);
        });
        stores[name] = {};
        for (const [key, value] of records) stores[name][JSON.stringify(key)] = await plain(value);
      }
      databases[info.name] = { version: db.version, stores };
      db.close();
    }
    return { localStorage: store(localStorage), sessionStorage: store(sessionStorage), indexedDB: databases };
  });
}

async function run(browser, dir, scenario) {
  const server = await serve(dir);
  const base = `http://127.0.0.1:${server.address().port}`;
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 844, height: 390 }, hasTouch: true });
  await context.clock.setFixedTime(new Date('2026-12-01T12:00:00Z'));
  await context.addInitScript(SEEDED_RANDOM);
  const page = await context.newPage();
  const problems = [];
  let current = '';
  page.on('pageerror', error => problems.push(`${current}: page error: ${error.message.split('\n')[0]}`));
  page.on('response', response => {
    if (response.status() >= 400) problems.push(`${current}: ${response.status()} ${response.url().replace(base, '')}`);
  });
  page.on('dialog', dialog => dialog.dismiss().catch(() => {}));
  if (scenario === 'device') await seedDevice(page, base, dir);
  for (const p of pages) {
    current = p.name;
    await page.goto(`${base}/${p.url}`, { waitUntil: 'load' });
    await page.waitForTimeout(p.wait);
  }
  current = 'dump';
  const state = await dump(page, base);
  await context.close();
  server.close();
  return { state, problems: [...new Set(problems)] };
}

// ---- Comparing -----------------------------------------------------------------------------------------
function names(state) {
  const out = { localStorage: Object.keys(state.localStorage), sessionStorage: Object.keys(state.sessionStorage), indexedDB: {} };
  for (const [db, info] of Object.entries(state.indexedDB)) {
    out.indexedDB[db] = { version: info.version, stores: Object.fromEntries(Object.entries(info.stores).map(([s, r]) => [s, Object.keys(r)])) };
  }
  return out;
}
const short = value => { const text = typeof value === 'string' ? value : JSON.stringify(value); return text === undefined ? '(none)' : text.length > 160 ? `${text.slice(0, 160)}… (${text.length} chars)` : text; };
function differences(a, b, at = '') {
  if (JSON.stringify(a) === JSON.stringify(b)) return [];
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
    const out = [];
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (!(key in a)) out.push(`${at}${key}: only in this checkout = ${short(b[key])}`);
      else if (!(key in b)) out.push(`${at}${key}: missing (baseline = ${short(a[key])})`);
      else out.push(...differences(a[key], b[key], `${at}${key} › `));
    }
    return out;
  }
  return [`${at.replace(/ › $/, '')}: baseline ${short(a)}\n      now      ${short(b)}`];
}

(async () => {
  const baseline = baselineDir();
  const browser = await chromium.launch();
  let failed = 0;
  console.log(`Woodland-unchanged check: ${pages.length} pages, no ?project=, ${NAMES_ONLY ? 'names only' : 'byte-identical'}.`);
  const LABEL = { fresh: 'fresh device', device: 'device holding Woodland data' };
  for (const scenario of ['fresh', 'device']) {
    const before = await run(browser, baseline, scenario);
    const after = await run(browser, root, scenario);
    const a = NAMES_ONLY ? names(before.state) : before.state;
    const b = NAMES_ONLY ? names(after.state) : after.state;
    const diff = differences(a, b);
    const newProblems = after.problems.filter(p => !before.problems.includes(p));
    const projectish = [
      ...Object.keys(after.state.localStorage).filter(k => k === 'sidescroll.projects.v1'),
      ...Object.keys(after.state.indexedDB).filter(n => n.startsWith('sidescroll-project-'))
    ];
    const keys = Object.keys(after.state.localStorage).length, dbs = Object.keys(after.state.indexedDB).length;
    if (!diff.length && !newProblems.length && !projectish.length) {
      console.log(`✓ ${LABEL[scenario]}: storage identical (${keys} localStorage keys, ${dbs} IndexedDB database${dbs === 1 ? '' : 's'}), no new 404s or page errors`);
      continue;
    }
    failed++;
    console.log(`✗ ${LABEL[scenario]}:`);
    for (const line of diff.slice(0, 60)) console.log(`    ${line}`);
    if (diff.length > 60) console.log(`    … and ${diff.length - 60} more differences`);
    for (const line of newProblems) console.log(`    new: ${line}`);
    for (const line of projectish) console.log(`    project storage written with no project chosen: ${line}`);
  }
  await browser.close();
  if (!option('--baseline-dir')) fs.rmSync(baseline, { recursive: true, force: true });
  console.log(failed ? `${failed} situation(s) changed Woodland.` : 'Woodland unchanged.');
  process.exit(failed ? 1 : 0);
})().catch(error => { console.error(error); process.exit(2); });
