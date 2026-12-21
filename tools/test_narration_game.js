// A Narration step in the real game: the clip is imported, played when its line fires, control is held while it plays
// and comes back when it ends, and the event carries on after it.
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const { spawn } = require('child_process');
const path = require('path');
const root = path.resolve(__dirname, '..');
let passed = 0, failed = 0;
const ok = (name, cond, extra) => { if (cond) passed++; else { failed++; console.log('✗', name, extra || ''); } };
const SECONDS = 3;
(async () => {
  const srv = spawn('python3', ['-m', 'http.server', '8795'], { cwd: root, stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 1000));
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  try {
    const page = await (await b.newContext({ viewport: { width: 844, height: 390 }, serviceWorkers: 'block' })).newPage();
    const errs = [], bad = [];
    page.on('pageerror', e => errs.push(String(e).slice(0, 160)));
    page.on('response', r => { if (r.status() >= 400) bad.push(`${r.status()} ${r.url()}`); });
    // Count what the page asks the audio engine to start.
    await page.addInitScript(() => {
      window.__starts = [];
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (when, offset) { window.__starts.push({ offset, duration: this.buffer && this.buffer.duration }); return start.apply(this, arguments); };
    });
    await page.goto('http://localhost:8795/play.html?mode=player'); await page.waitForTimeout(6000);

    // A 3 s test tone, imported through the editor's own code.
    const clip = await page.evaluate(async seconds => {
      const rate = 8000, n = rate * seconds, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
      const str = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
      str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
      v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 2, true);
      for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(Math.sin(i / 8) * 3000), true);
      return window.SideScrollNarration.importFile(new File([buf], 'Test Tone.wav', { type: 'audio/wav' }));
    }, SECONDS);
    ok('imported: a clip in the artwork database', clip.kind === 'indexeddb' && /^asset-art-/.test(clip.id) && Math.abs(clip.seconds - SECONDS) < 0.1 && clip.name === 'Test Tone', JSON.stringify(clip));
    ok('the file is really stored', await page.evaluate(async id => { const blob = await window.SideScrollAssetLibrary.getArt(id); return !!blob && blob.type === 'audio/wav' && blob.size > 40000; }, clip.id));
    const refused = await page.evaluate(async () => { try { await window.SideScrollNarration.importFile(new File(['x'], 'a.png', { type: 'image/png' })); return null; } catch (e) { return String(e.message); } });
    ok('a picture is refused', /not an audio file/.test(refused || ''), refused);

    // The story: on load, narrate (holding control), then set a flag.
    await page.evaluate(clip => {
      localStorage.setItem('sidescroll.story.events.v1', JSON.stringify({ events: [{ id: 'ev-test0001', name: 'Narrate', timed: true, roles: [], steps: [
        { type: 'narrate', at: 0, clip, volume: 1, take: true, text: 'A voice in the woods' },
        { type: 'flag', at: clip.seconds, flag: 'narration-done', value: true }] }] }));
      localStorage.setItem('sidescroll.story.sequences.v1', JSON.stringify({ templates: [], placed: [{ id: 'sq-test0001', name: 'Narr', x: 0,
        body: { components: [], logic: [{ id: 'l-test0001', when: { type: 'load' }, event: 'ev-test0001', roles: {}, once: true }] } }] }));
      localStorage.removeItem('sidescroll.player.story-progress.v2');
    }, clip);
    await page.addInitScript(() => {
      window.__log = [];
      setInterval(() => {
        const N = window.SideScrollNarration;
        window.__log.push({ t: performance.now(), playing: N ? N.player().playing().length : -1, locked: document.body.classList.contains('sidescroll-seq-control') });
      }, 50);
    });
    await page.goto('http://localhost:8795/play.html?mode=player'); await page.waitForTimeout(SECONDS * 1000 + 9000);

    const log = await page.evaluate(() => window.__log);
    const first = log.find(s => s.playing > 0), last = [...log].reverse().find(s => s.playing > 0);
    ok('the clip played when the line fired', !!first);
    ok('control was held while it played', log.filter(s => s.playing > 0).every(s => s.locked), JSON.stringify(log.filter(s => s.playing > 0 && !s.locked).slice(0, 2)));
    const heldFor = last && first ? (last.t - first.t) / 1000 : 0;
    ok(`it ran for about its length (${heldFor.toFixed(1)} s)`, Math.abs(heldFor - SECONDS) < 0.8, String(heldFor));
    ok('control came back after it', log.at(-1).playing === 0 && !log.at(-1).locked, JSON.stringify(log.at(-1)));
    const flag = await page.evaluate(() => (JSON.parse(localStorage.getItem('sidescroll.player.story-progress.v2') || '{}').flags || {})['narration-done']);
    ok('the event carried on after the clip', flag === true, String(flag));
    const starts = await page.evaluate(() => window.__starts);
    ok('the audio engine was asked to play it from the start', starts.some(s => s.offset < 0.5 && Math.abs(s.duration - SECONDS) < 0.1), JSON.stringify(starts));
    ok('no 404s', bad.length === 0, bad.join(' '));
    ok('no page errors', errs.length === 0, errs.join(' '));
  } finally { await b.close(); srv.kill(); }
  console.log(`${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
})();
