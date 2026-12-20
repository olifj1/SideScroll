// Select several: "Same X / height / depth" moves every selected copy to the average on that axis.
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const { spawn } = require('child_process');
const path = require('path');
const root = path.resolve(__dirname, '..');
let passed = 0, failed = 0;
const ok = (name, cond, extra) => { if (cond) passed++; else { failed++; console.log('✗', name, extra || ''); } };
(async () => {
  const srv = spawn('python3', ['-m', 'http.server', '8793'], { cwd: root, stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 1000));
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const page = await (await b.newContext({ viewport: { width: 900, height: 600 }, serviceWorkers: 'block' })).newPage();
    const errs = []; page.on('pageerror', e => errs.push(String(e).slice(0, 160)));
    await page.addInitScript(() => localStorage.setItem('sidescroll.player.position.v1', JSON.stringify({ x: -48, facing: 1 })));
    await page.goto('http://localhost:8793/play.html'); await page.waitForTimeout(8000);
    const pure = await page.evaluate(() => [window.SideScrollMultiSelect.average([1, 2, 6]), window.SideScrollMultiSelect.average([]), window.SideScrollMultiSelect.average([4, NaN])]);
    ok('average of 1, 2, 6 is 3', pure[0] === 3, pure[0]);
    ok('average of nothing is not a number', Number.isNaN(pure[1]));
    ok('average ignores non-numbers', pure[2] === 4);
    await page.evaluate(() => document.getElementById('sidescroll-editor-multi').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
    await page.evaluate(() => document.getElementById('sidescroll-editor-multi').dispatchEvent(new PointerEvent('pointerup', { bubbles: true })));
    await page.evaluate(() => window.SideScrollMultiHook.pick(3));
    const before = await page.evaluate(() => window.SideScrollMultiHook.state());
    ok('three picked', before.length === 3, before.length);
    for (const [axis, key] of [['x', 'x'], ['z', 'z'], ['y', 'y']]) {
      const vals = (await page.evaluate(() => window.SideScrollMultiHook.state())).map(o => o[key]);
      const mean = vals.reduce((a, c) => a + c, 0) / vals.length;
      await page.evaluate(a => document.querySelector(`[data-multi-avg="${a}"]`).click(), axis);
      await page.waitForTimeout(300);
      const after = (await page.evaluate(() => window.SideScrollMultiHook.state())).map(o => o[key]);
      ok(`same ${axis}: all equal the old average`, after.every(v => Math.abs(v - mean) < 0.011), JSON.stringify({ vals, after, mean }));
    }
    ok('no page errors', errs.length === 0, errs.join(' '));
  } finally { await b.close(); srv.kill(); }
  console.log(`${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
})();
