// Headless check of the Paths tab: serve the repo on :8765 first (python3 -m http.server 8765), then node tools/test_paths_editor.js. Needs Playwright.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader','--enable-unsafe-swiftshader'] });
  const c = await b.newContext({ serviceWorkers: 'block', viewport: { width: 844, height: 390 } });
  const p = await c.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(String(e))); p.on('response', r => { if (r.status() >= 400) errs.push(r.status() + ' ' + r.url()); });
  await p.goto('http://localhost:8765/play.html'); await p.waitForTimeout(4000);
  await p.evaluate(() => document.getElementById('sidescroll-edit').click()); await p.waitForTimeout(800);
  await p.evaluate(() => document.getElementById('sidescroll-scope-paths').click()); await p.waitForTimeout(500);
  const panel = () => p.evaluate(() => ({ hidden: document.getElementById('sidescroll-paths-panel').hidden, text: document.getElementById('sidescroll-paths-panel').innerText.slice(0, 200) }));
  console.log('open', JSON.stringify(await panel()));
  const click = t => p.evaluate(t => { const b = [...document.querySelectorAll('#sidescroll-paths-panel button')].find(x => x.textContent.includes(t)); if (!b) throw new Error('no ' + t); b.click(); }, t);
  await click('+ Line here'); await p.waitForTimeout(200);
  console.log('line page', (await panel()).text.slice(0, 80).replace(/\n/g, '|'));
  await click('Add a pad at its start'); await p.waitForTimeout(200);
  await click('‹ Back'); await p.waitForTimeout(200);
  const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('sidescroll.walking-lines.v1')));
  console.log('saved', saved.lines.length, saved.pads.length, JSON.stringify(saved.pads[0]));
  // set by tap
  await click('+ Pad here'); await p.waitForTimeout(100);
  await click('Set pad by tap'); await p.waitForTimeout(100);console.log('btns',await p.evaluate(()=>[...document.querySelectorAll('#sidescroll-paths-panel button')].map(b=>b.textContent).join('|')));
  await p.evaluate(()=>{window.__tap=null;window.addEventListener('sidescroll:paths-tap',e=>window.__tap=e.detail.x)});await p.mouse.move(600,250);await p.mouse.down();await p.waitForTimeout(80);await p.mouse.up();console.log('evt',await p.evaluate(()=>window.__tap)); await p.waitForTimeout(400);
  const after = await p.evaluate(() => JSON.parse(localStorage.getItem('sidescroll.walking-lines.v1')).pads.map(x => x.x));
  console.log('pad xs after tap', JSON.stringify(after));
  await click('‹ Back'); await p.waitForTimeout(200);
  // points, curve and the game's own transform pad
  await click('+ Line here'); await p.waitForTimeout(200);
  console.log('line on the ground', JSON.stringify(await p.evaluate(() => { const l = JSON.parse(localStorage.getItem('sidescroll.walking-lines.v1')).lines.at(-1); return [l.from.y, l.to.y]; })));
  await click('+ Add point'); await p.waitForTimeout(200);
  await click('Transform pad'); await p.waitForTimeout(300);
  console.log('own pad gone from panel', await p.evaluate(() => !document.querySelector('#sidescroll-paths-panel .sidescroll-move-pad-surface')), 'game pad shown', await p.evaluate(() => !document.getElementById('sidescroll-move-pad').hidden));
  await p.click('#sidescroll-move-pad [data-pad-mode="xz"]', { force: true }); await p.waitForTimeout(150);
  console.log('pad modes shown', await p.evaluate(() => [...document.querySelectorAll('#sidescroll-move-pad [data-pad-mode]')].filter(b => !b.hidden).map(b => b.dataset.padMode).join(',')), 'readout', await p.evaluate(() => document.getElementById('sidescroll-move-pad-readout').textContent));
  const pad = await p.evaluate(() => { const r = document.getElementById('sidescroll-move-pad-surface').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  const before = await p.evaluate(() => JSON.parse(localStorage.getItem('sidescroll.walking-lines.v1')).lines.at(-1).via[0]);
  await p.mouse.move(pad.x, pad.y); await p.mouse.down(); await p.mouse.move(pad.x + 40, pad.y - 40, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(300);
  const L = await p.evaluate(() => JSON.parse(localStorage.getItem('sidescroll.walking-lines.v1')).lines.at(-1));
  console.log('via before', JSON.stringify(before), 'after pad drag', JSON.stringify(L.via[0]), 'moved:', L.via[0].x > before.x, 'further:', L.via[0].z < before.z);
  await click('Move its handle'); await p.waitForTimeout(150); await p.mouse.move(pad.x, pad.y); await p.mouse.down(); await p.mouse.move(pad.x + 30, pad.y, { steps: 3 }); await p.mouse.up(); await p.waitForTimeout(300);
  const L2 = await p.evaluate(() => JSON.parse(localStorage.getItem('sidescroll.walking-lines.v1')).lines.at(-1));
  console.log('handle', JSON.stringify(L2.via[0]));
  await click('Reverse'); await p.waitForTimeout(200);
  console.log('reversed via', JSON.stringify(await p.evaluate(() => JSON.parse(localStorage.getItem('sidescroll.walking-lines.v1')).lines.at(-1).via)));
  await p.screenshot({ path: 'paths2.png' });
  await p.screenshot({ path: 'paths.png' });
  console.log('errors', JSON.stringify(errs.filter(e => !/serviceWorker|core\.js/i.test(e))));
  await b.close();
})();
