#!/usr/bin/env node
// Projects check (docs/PROJECTS_PLAN.md stages 1–3).
//
// 1. project-store.js's SHARED list (editor settings every project shares) is exactly the catalogue's
//    `local` keys, less the ones that name a character (PER_PROJECT_LOCAL).
// 2. In headless Chromium, on a device holding Woodland data: Start screen → Menu → Projects → New project
//    (a copy of the Default player); then every page in that project. Checks: no 404s or page errors; the
//    project's storage is in IndexedDB (`sidescroll-project-<id>`, artwork in `…-art`), with the white
//    ground, the copied character as Default player and its artwork as the project's own image; a save in
//    the project lands there and not in localStorage; the game draws that character from the project's
//    image (no request for Woodland's character file); and Woodland's localStorage and artwork database
//    are byte-identical afterwards (only the project list `sidescroll.projects.v1` is new).
//
// Usage: node tools/test_projects.js   (exits 1 on any failure; ≈ 1½ min)
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const { execFileSync } = require('child_process');

let chromium;
try { ({ chromium } = require('playwright')); } catch (_) {
  ({ chromium } = require(path.join(execFileSync('npm', ['root', '-g']).toString().trim(), 'playwright')));
}
const root = path.resolve(__dirname, '..');
let failed = 0, passed = 0;
const ok = (name, cond, detail = '') => { if (cond) passed++; else { failed++; console.log(`✗ ${name}${detail ? `\n    ${detail}` : ''}`); } };

// ---- 1. The shared keys match the catalogue ---------------------------------------------------------
{
  const catalogue = JSON.parse(fs.readFileSync(path.join(root, 'storage-catalogue.json'), 'utf8')).keys;
  global.window = { SideScrollProject: { MAIN: 'main', id: 'main', isMain: true, find: () => null } };
  require(path.join(root, 'project-store.js'));
  const S = global.window.SideScrollProjectStore;
  delete global.window;
  const local = Object.entries(catalogue).filter(([, v]) => v.scope === 'local').map(([k]) => k);
  const want = local.filter(k => !S.PER_PROJECT_LOCAL.includes(k)).sort();
  const have = [...S.SHARED].sort();
  ok('SHARED = catalogue local keys − PER_PROJECT_LOCAL', JSON.stringify(want) === JSON.stringify(have),
    `missing ${JSON.stringify(want.filter(k => !have.includes(k)))}, extra ${JSON.stringify(have.filter(k => !want.includes(k)))}`);
  for (const k of S.PER_PROJECT_LOCAL) ok(`${k} is a project key`, S.isProjectKey(k));
  for (const [k, v] of Object.entries(catalogue)) if (v.scope !== 'local' && /^(sidescroll|gamehub)/i.test(k)) ok(`${k} (${v.scope}) is a project key`, S.isProjectKey(k));
}

// ---- 2. A project in the browser ------------------------------------------------------------------------
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4' };
let serveRoot = root;
const server = http.createServer((req, res) => {
  const file = path.join(serveRoot, decodeURIComponent(req.url.split(/[?#]/)[0]));
  fs.readFile(file, (error, body) => {
    if (error) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(body);
  });
});
const PAGES = ['index.html', 'play.html?mode=player', 'play.html', 'walk-lab.html', 'asset-lab.html', 'puzzle-lab.html', 'world-lab.html',
  'design-lab.html', 'concept-lab.html', 'publish-lab.html', 'project-snapshot.html', 'light-lab.html'];

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 844, height: 390 }, hasTouch: true });
  const page = await context.newPage();
  const problems = [], requests = [];
  let current = '';
  page.on('pageerror', e => problems.push(`${current}: page error: ${e.message.split('\n')[0]}`));
  page.on('response', r => { if (r.status() >= 400) problems.push(`${current}: ${r.status()} ${r.url().replace(base, '')}`); });
  page.on('request', r => requests.push({ page: current, url: r.url().replace(base, '') }));
  page.on('dialog', d => d.accept(d.type() === 'prompt' ? 'Test project' : undefined));

  // A device holding Woodland: every published key as its own copy, plus an image in the artwork database.
  global.window = {};
  require(path.join(root, 'project-defaults-data.js'));
  const woodland = global.window.SIDESCROLL_PROJECT_DEFAULTS.storage;
  delete global.window;
  await page.goto(`${base}/manifest.json`);
  const snapshot = () => page.evaluate(async () => {
    const art = await new Promise(resolve => {
      const r = indexedDB.open('sidescroll-animlab-art-v1', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('atlas-images');
      r.onsuccess = () => { const tx = r.result.transaction('atlas-images'); const q = tx.objectStore('atlas-images').getAllKeys(); q.onsuccess = () => { r.result.close(); resolve(q.result); }; };
    });
    return { local: Object.fromEntries(Object.keys(localStorage).sort().map(k => [k, localStorage.getItem(k)])), art };
  });
  await page.evaluate(storage => { for (const [k, v] of Object.entries(storage)) localStorage.setItem(k, v); }, woodland);
  await page.evaluate(() => new Promise(resolve => {
    const r = indexedDB.open('sidescroll-animlab-art-v1', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('atlas-images');
    r.onsuccess = () => { const tx = r.result.transaction('atlas-images', 'readwrite'); tx.objectStore('atlas-images').put(new Blob(['x'], { type: 'image/png' }), 'image-woodland-check'); tx.oncomplete = () => { r.result.close(); resolve(); }; };
  }));
  const before = await snapshot();

  current = 'start screen';
  await page.goto(`${base}/index.html?choose=1`);
  await page.waitForTimeout(800);
  await page.click('.ss-start-manage');
  await page.click('text=New project');
  await page.waitForSelector('text=Make project', { timeout: 15000 });
  await page.click('text=Make project');
  await page.waitForURL(/project=p-/, { timeout: 20000 });
  const id = new URL(page.url()).searchParams.get('project');
  ok('new project opened', /^p-[a-z0-9-]+$/.test(id || ''), page.url());

  for (const p of PAGES) {
    current = p;
    requests.length = 0;
    await page.goto(`${base}/${p}${p.includes('?') ? '&' : '?'}project=${id}`);
    await page.waitForTimeout(p.startsWith('play') ? 6000 : 3000);
    ok(`${p}: badge`, await page.evaluate(() => !!document.querySelector('.ss-project-badge')));
    ok(`${p}: page ran`, await page.evaluate(() => !document.getElementById('ss-project-hold') && !document.querySelector('.ss-project-notice')));
    if (p === 'play.html') {
      await page.evaluate(() => document.getElementById('sidescroll-edit')?.click());
      await page.waitForTimeout(1200);
      const groups = await page.evaluate(() => [...document.querySelectorAll('.sidescroll-editor-asset-group')].map(e => e.textContent));
      ok('editor library offers no Woodland art', groups.length === 1 && groups[0] === 'WORLD OBJECTS', groups.join(', '));
    }
    if (p === 'asset-lab.html') ok('Asset Lab: no assets yet', await page.evaluate(() => document.body.classList.contains('assetlab-none') && !document.querySelector('.assetlab-asset-row')));
    if (p.startsWith('play')) {
      const woodlandArt = requests.filter(r => /assets\/char-user-/.test(r.url));
      ok(`${p}: no Woodland character file loaded`, !woodlandArt.length, woodlandArt.map(r => r.url).join(', '));
      // (The browser may fetch Woodland's built-in content file ahead while the page is held; it never applies.)
      ok(`${p}: no Woodland built-in content`, await page.evaluate(id => window.SIDESCROLL_PROJECT_DEFAULTS?.project === id && !Object.keys(window.SIDESCROLL_PROJECT_DEFAULTS.storage).length, id));
    }
  }

  // The project's own storage.
  current = 'check';
  const store = await page.evaluate(async id => {
    const read = (name, os) => new Promise(resolve => {
      const r = indexedDB.open(name);
      r.onsuccess = () => {
        if (!r.result.objectStoreNames.contains(os)) { r.result.close(); resolve(null); return; }
        const tx = r.result.transaction(os), s = tx.objectStore(os);
        const k = s.getAllKeys(), v = s.getAll();
        tx.oncomplete = () => { r.result.close(); resolve(Object.fromEntries(k.result.map((key, i) => [key, v.result[i]]))); };
      };
    });
    const keys = await read(`sidescroll-project-${id}`, 'keys');
    const art = await read(`sidescroll-project-${id}-art`, 'atlas-images');
    return { keys: Object.fromEntries(Object.entries(keys || {}).map(([k, v]) => [k, v])), art: Object.keys(art || {}) };
  }, id);
  const J = key => { try { return JSON.parse(store.keys[key] || 'null'); } catch (_) { return null; } };
  ok('white plain ground', J('sidescroll.terrain-surfaces.v1')?.defs?.plain?.plain === true && J('sidescroll.terrain-surfaces.v1')?.defaultSurface === 'plain');
  ok('no woodland biome', J('sidescroll.biomes.v1')?.defaultBiome === 'plain');
  ok('style: no Woodland art', J('sidescroll.project-style.v1')?.woodlandArt === false);
  const registry = J('sidescroll.characters.registry.v1');
  const player = registry?.roles?.find(r => r.id === 'default-player')?.character;
  ok('copied character is Default player', /^user-/.test(player || ''), JSON.stringify(registry));
  ok('original characters hidden', ['char-1', 'char-2', 'char-3'].every(c => registry?.characters?.[c]?.hidden));
  ok('one library character', J('sidescroll.animlab.character-library.v1')?.entries?.length === 1);
  const atlas = J('sidescroll.animlab.atlas-docs.v1')?.characters?.[player]?.atlas;
  ok('its artwork is the project’s own image', atlas?.kind === 'indexeddb' && store.art.includes(atlas.id), JSON.stringify(atlas));
  ok('no Woodland scene or puzzles', !store.keys['sidescroll.scene.v1'] || !J('sidescroll.scene.v1')?.added?.length);

  // A save in the project goes to the project, not to localStorage.
  await page.goto(`${base}/index.html?project=${id}`);
  await page.waitForTimeout(800);
  await page.evaluate(() => localStorage.setItem('sidescroll.world.player-start.v1', JSON.stringify({ x: 7, facing: 1 })));
  await page.evaluate(() => window.SideScrollProjectStore.flush());
  await page.goto(`${base}/index.html?project=${id}`);
  await page.waitForTimeout(800);
  ok('a save stays in the project', await page.evaluate(() => JSON.parse(localStorage.getItem('sidescroll.world.player-start.v1') || 'null')?.x === 7));
  ok('project keys listed', await page.evaluate(() => { const keys = []; for (let i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i)); return keys.includes('sidescroll.world.player-start.v1') && !keys.includes('sidescroll.scene.v1'); }));

  // Woodland untouched.
  await page.goto(`${base}/manifest.json`);
  const after = await snapshot();
  const list = after.local['sidescroll.projects.v1'];
  delete after.local['sidescroll.projects.v1'];
  ok('project list written', !!list);
  const changed = Object.keys({ ...before.local, ...after.local }).filter(k => before.local[k] !== after.local[k]);
  ok('Woodland localStorage byte-identical', !changed.length, changed.join(', '));
  ok('Woodland artwork database unchanged', JSON.stringify(before.art) === JSON.stringify(after.art), `${before.art} → ${after.art}`);

  // ---- 3. Publishing it: a package made inside the project bakes into projects/<id>/ only ------------------
  current = 'publish';
  // A splash picture of the project's own, then Publish Lab's own package for the Start screen row.
  await page.goto(`${base}/index.html?project=${id}`);
  await page.waitForTimeout(800);
  await page.evaluate(async id => {
    const blob = await (await fetch('icon-512.png')).blob();
    await new Promise((resolve, reject) => {
      const r = indexedDB.open(`sidescroll-project-${id}-art`, 1);
      r.onupgradeneeded = () => r.result.createObjectStore('atlas-images');
      r.onsuccess = () => { const tx = r.result.transaction('atlas-images', 'readwrite'); tx.objectStore('atlas-images').put(blob, 'image-splash'); tx.oncomplete = () => { r.result.close(); resolve(); }; };
      r.onerror = () => reject(r.error);
    });
  }, id);
  await page.goto(`${base}/publish-lab.html?project=${id}`);
  await page.waitForTimeout(2500);
  ok('Publish Lab: Start screen row is new and ticked', await page.evaluate(() =>
    window.SideScrollPublishLab.areas().find(a => a.id === 'Listing')?.status === 'new' && document.querySelector('input[data-id="Listing"]')?.checked));
  await page.click('#prepare');
  await page.waitForSelector('#share:not([disabled])', { timeout: 20000 });
  const download = page.waitForEvent('download');
  await page.click('#share');
  const made = JSON.parse(fs.readFileSync(await (await download).path(), 'utf8'));
  ok('package carries the splash picture', made.listing?.splash?.startsWith('data:image/') && made.areas.includes('Listing'));
  const pkg = await page.evaluate(async () => {
    const keys = ['sidescroll.world.player-start.v1', 'sidescroll.biomes.v1', 'sidescroll.terrain-surfaces.v1', 'sidescroll.project-style.v1', 'sidescroll.characters.registry.v1'];
    const storage = Object.fromEntries(keys.map(k => [k, localStorage.getItem(k)]).filter(([, v]) => v !== null));
    return { schema: 'sidescroll.publish-package.v1', app: 'SideScroll', exportedAt: new Date().toISOString(),
      project: { id: window.SideScrollProject.id, name: window.SideScrollProject.name }, areas: ['World', 'CharacterRoles', 'Listing'], storage,
      characters: [await window.SideScrollCharacterPackages.exportCharacter(window.SideScrollCharacters.defaultPlayer())] };
  });
  ok('package records the project', pkg.project?.id === id);
  pkg.listing = made.listing;
  const os = require('os');
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'projects-bake-'));
  const files = execFileSync('git', ['-C', root, 'ls-files', '-z', '--cached', '--others', '--exclude-standard']).toString().split('\0').filter(Boolean);
  for (const f of files) { fs.mkdirSync(path.join(copy, path.dirname(f)), { recursive: true }); fs.copyFileSync(path.join(root, f), path.join(copy, f)); }
  fs.writeFileSync(path.join(copy, 'pkg.json'), JSON.stringify(pkg));
  const hashOf = f => require('crypto').createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  const woodlandFiles = ['project-defaults-data.js', 'design-doc.json'].map(f => [f, hashOf(path.join(copy, f))]);
  const woodlandArt = fs.readdirSync(path.join(copy, 'assets')).sort().join(',');
  const bakeOut = execFileSync('python3', [path.join(copy, 'tools', 'bake_project.py'), path.join(copy, 'pkg.json')], { cwd: copy, env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } }).toString();
  ok('bake wrote the project folder', fs.existsSync(path.join(copy, 'projects', id, 'defaults-data.js')), bakeOut);
  ok('bake published the art there', fs.readdirSync(path.join(copy, 'projects', id, 'assets')).some(f => /^char-user-.*\.png$/.test(f)));
  ok('published.json lists it', !!JSON.parse(fs.readFileSync(path.join(copy, 'projects', 'published.json'), 'utf8'))[id]);
  ok('Woodland files untouched by the bake', woodlandFiles.every(([f, h]) => hashOf(path.join(copy, f)) === h)
    && fs.readdirSync(path.join(copy, 'assets')).sort().join(',') === woodlandArt);
  // A device that has the project but none of its data gets the published content and art.
  serveRoot = copy;
  const startContext = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 844, height: 390 } });
  const p2 = await startContext.newPage();
  const seen = [];
  p2.on('request', r => seen.push(r.url().replace(base, '')));
  p2.on('pageerror', e => problems.push(`published: page error: ${e.message.split('\n')[0]}`));
  p2.on('response', r => { if (r.status() >= 400) problems.push(`published: ${r.status()} ${r.url().replace(base, '')}`); });
  const listed = JSON.parse(fs.readFileSync(path.join(copy, 'projects', 'list.json'), 'utf8'))[id];
  ok('list.json names it, with its splash', !!listed?.name && new RegExp(`^projects/${id}/assets/splash-[0-9a-f]{10}\\.(jpg|png)$`).test(listed.splash), JSON.stringify(listed));
  // A device that has never had it sees it on the start screen; choosing it opens it.
  await p2.goto(`${base}/index.html`);
  await p2.waitForSelector(`.ss-start-card[data-project="${id}"]`, { timeout: 10000 });
  ok('a new device lists the published project', await p2.evaluate(() => !localStorage.getItem('sidescroll.projects.v1')));
  await p2.click(`.ss-start-card[data-project="${id}"]`);
  await p2.waitForURL(new RegExp(`project=${id}`));
  await p2.waitForTimeout(2500);
  ok('its published splash shows', await p2.evaluate(() => /splash-[0-9a-f]{10}/.test(document.querySelector('.ss-splash-art').src)));
  ok('no Woodland art preloaded', !seen.some(u => /^\/assets\/sidescroll-(tree|ground)-/.test(u)), seen.filter(u => /^\/assets\//.test(u)).slice(0, 5).join(', '));
  // A link to it works on a device that has never had it either.
  const linkContext = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 844, height: 390 } });
  const p3 = await linkContext.newPage();
  await p3.goto(`${base}/index.html?project=${id}`);
  await p3.waitForFunction(() => window.SideScrollProject && !window.SideScrollProject.missing && document.querySelector('.ss-splash-shell'), null, { timeout: 15000 });
  ok('a link to it opens it', await p3.evaluate(() => !document.querySelector('.ss-project-notice')));
  await linkContext.close();
  await p2.goto(`${base}/play.html?mode=player&project=${id}`);
  await p2.waitForTimeout(6000);
  ok('published content used', await p2.evaluate(() => JSON.parse(localStorage.getItem('sidescroll.world.player-start.v1') || 'null')?.x === 7));
  ok('published art loaded from the project folder', seen.some(u => new RegExp(`^/projects/${id}/assets/char-user-`).test(u)), seen.filter(u => /char-|projects/.test(u)).join(', '));
  await startContext.close();
  serveRoot = root;
  fs.rmSync(copy, { recursive: true, force: true });

  // Copy it: the copy has the same data.
  current = 'copy';
  await page.goto(`${base}/index.html?choose=1`);
  await page.waitForTimeout(800);
  await page.click('.ss-start-manage');
  await page.click('.ss-projects-row >> nth=1 >> text=Copy');
  await page.waitForTimeout(1500);
  const copyId = await page.evaluate(() => window.SideScrollProject.list()[2]?.id);
  ok('copy listed', !!copyId);
  await page.goto(`${base}/index.html?project=${copyId}`);
  await page.waitForTimeout(800);
  ok('copy has the project’s data', await page.evaluate(() => JSON.parse(localStorage.getItem('sidescroll.world.player-start.v1') || 'null')?.x === 7));
  await page.goto(`${base}/index.html?project=main`);
  await page.waitForTimeout(500);
  await page.evaluate(async id => { await new Promise(r => { const s = document.createElement('script'); s.src = 'project-store.js'; s.onload = r; document.head.appendChild(s); }); await window.SideScrollProjectStore.forget(id); window.SideScrollProject.remove(id); }, copyId);

  // Delete it again.
  current = 'delete';
  await page.goto(`${base}/index.html?choose=1`);
  await page.waitForTimeout(800);
  await page.click('.ss-start-manage');
  await page.click('.ss-projects-row >> nth=1 >> text=Delete');
  await page.waitForTimeout(1200);
  const dbs = await page.evaluate(async () => (await indexedDB.databases()).map(d => d.name));
  ok('deleting removes both databases', !dbs.some(n => n.includes(id)), dbs.join(', '));

  // ---- The start screen: the project list, remembering, splash pictures --------------------------------
  current = 'start screen list';
  const listContext = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 844, height: 390 }, hasTouch: true });
  const s = await listContext.newPage();
  s.on('pageerror', e => problems.push(`start: page error: ${e.message.split('\n')[0]}`));
  s.on('response', r => { if (r.status() >= 400) problems.push(`start: ${r.status()} ${r.url().replace(base, '')}`); });
  const listShown = () => s.evaluate(() => !!document.querySelector('.ss-start'));
  const cards = () => s.$$eval('.ss-start-card strong', els => els.map(e => e.textContent));
  await s.goto(`${base}/index.html`);
  await s.waitForTimeout(800);
  ok('no ?project= shows the list', await listShown() && (await cards()).join() === 'Woodland', (await cards()).join());
  ok('the list writes nothing', await s.evaluate(async () => !localStorage.getItem('sidescroll.start.remember.v1')
    && !sessionStorage.length && !(await indexedDB.databases()).length));
  await s.evaluate(() => localStorage.setItem('sidescroll.projects.v1', JSON.stringify({ schema: 'sidescroll.projects.v1', projects: [{ id: 'p-second', name: 'Second', created: 1 }] })));
  await s.reload();
  await s.waitForTimeout(800);
  ok('every project listed', (await cards()).join() === 'Woodland,Second', (await cards()).join());
  await s.click('.ss-start-card[data-project="main"]');
  await s.waitForURL(/project=main/);
  ok('Woodland opens its splash', !(await listShown()) && await s.evaluate(() => getComputedStyle(document.querySelector('.ss-splash-art')).display !== 'none'));
  await s.goto(`${base}/index.html`);
  await s.waitForTimeout(500);
  ok('Home returns to Woodland in the same session', !(await listShown()));
  await s.click('.ss-start-back');
  await s.waitForURL(/choose=1/);
  await s.check('.ss-start-remember input');
  await s.click('.ss-start-card[data-project="p-second"]');
  await s.waitForURL(/project=p-second/);
  await s.waitForTimeout(1500);
  ok('a project without a picture shows its name', await s.evaluate(() => document.querySelector('.ss-splash-title')?.textContent === 'Second'
    && getComputedStyle(document.querySelector('.ss-splash-art')).display === 'none'));
  const next = await listContext.newPage(); // a new session: no sessionStorage
  await next.goto(`${base}/index.html`);
  await next.waitForURL(/project=p-second/, { timeout: 10000 });
  ok('the remembered project opens', /project=p-second/.test(next.url()));
  await next.goto(`${base}/index.html?choose=1`);
  await next.waitForTimeout(800);
  await next.click('.ss-start-manage');
  const picker = next.waitForEvent('filechooser');
  await next.click('.ss-projects-row >> nth=1 >> text=Splash image');
  await (await picker).setFiles(path.join(root, 'icon-512.png'));
  await next.waitForTimeout(1500);
  ok('splash picture saved in the project', await next.evaluate(async () => (await window.SideScrollStartScreen.splash('p-second'))?.type === 'image/jpeg'
    && !(await window.SideScrollStartScreen.splash('main'))));
  await next.goto(`${base}/index.html?project=p-second`);
  await next.waitForTimeout(1500);
  ok('splash picture shown', await next.evaluate(() => document.querySelector('.ss-splash-art').src.startsWith('blob:') && !document.querySelector('.ss-splash-title')));
  await listContext.close();

  const real = problems.filter(p => !/Service worker registration failed/.test(p));
  ok('no 404s or page errors', !real.length, real.join('\n    '));
  await browser.close();
  server.close();
  console.log(`${failed ? '✗' : '✓'} projects: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(error => { console.error(error); process.exit(2); });
