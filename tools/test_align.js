// Transform → Align to…: select a copy, press Align to…, tap another: the first moves onto the second's floor point.
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const { spawn } = require('child_process');
const path = require('path');
const root = path.resolve(__dirname, '..');
let passed = 0, failed = 0;
const ok = (name, cond, extra) => { if (cond) passed++; else { failed++; console.log('✗', name, extra || ''); } };
(async () => {
  const srv = spawn('python3', ['-m', 'http.server', '8794'], { cwd: root, stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 1000));
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const page = await (await b.newContext({ viewport: { width: 900, height: 600 }, serviceWorkers: 'block' })).newPage();
    const errs = []; page.on('pageerror', e => errs.push(String(e).slice(0, 160)));
    await page.addInitScript(() => localStorage.setItem('sidescroll.player.position.v1', JSON.stringify({ x: -48, facing: 1 })));
    await page.goto('http://localhost:8794/play.html'); await page.waitForTimeout(8000);
    const press = id => page.evaluate(i => { const e = document.getElementById(i); e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); e.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); }, id);
    await press('sidescroll-editor-toggle').catch(() => {});
    const ids = await page.evaluate(() => window.SideScrollAlignHook.list(2));
    ok('two objects found', ids.length === 2, ids.length);
    const [a, bb] = ids;
    await page.evaluate(([a]) => window.SideScrollAlignHook.select(a), [a]);
    await page.evaluate(([a]) => window.SideScrollAlignHook.move(a, 0.7, 0.3), [a]);
    const before = await page.evaluate(([a]) => window.SideScrollAlignHook.at(a), [a]);
    const target = await page.evaluate(([b]) => window.SideScrollAlignHook.at(b), [bb]);
    ok('they start apart', Math.abs(before.x - target.x) > 0.01 || Math.abs(before.z - target.z) > 0.01, JSON.stringify({ before, target }));
    await press('sidescroll-transform-align-to');
    ok('waiting for the target', (await page.evaluate(([a]) => window.SideScrollAlignHook.at(a), [a])).picking);
    await page.evaluate(([a]) => window.SideScrollAlignHook.select(a), [a]);
    ok('tapping itself keeps waiting', (await page.evaluate(([a]) => window.SideScrollAlignHook.at(a), [a])).picking);
    await page.evaluate(([b]) => window.SideScrollAlignHook.select(b), [bb]);
    const after = await page.evaluate(([a]) => window.SideScrollAlignHook.at(a), [a]);
    ok('x matches', Math.abs(after.x - target.x) < 0.001, JSON.stringify({ after, target }));
    ok('depth matches', Math.abs(after.z - target.z) < 0.001, JSON.stringify({ after, target }));
    ok('floor height matches', Math.abs(after.y - target.y) < 0.001, JSON.stringify({ after, target }));
    ok('the moved copy stays selected, no longer waiting', after.selected && !after.picking, JSON.stringify(after));
    const tAfter = await page.evaluate(([b]) => window.SideScrollAlignHook.at(b), [bb]);
    ok('target did not move', Math.abs(tAfter.x - target.x) < 1e-6 && Math.abs(tAfter.z - target.z) < 1e-6);
    ok('no page errors', errs.length === 0, errs.join(' '));
  } finally { await b.close(); srv.kill(); }
  console.log(`${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
})();
