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
  await p.screenshot({ path: 'paths.png' });
  console.log('errors', JSON.stringify(errs.filter(e => !/serviceWorker|core\.js/i.test(e))));
  await b.close();
})();
