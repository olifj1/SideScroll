// Narration player (narration.js) against a fake Web Audio context, and the Narrate step's cleaning (sequence-data.js).
const N = require('../narration.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('✗', m); } };
const tick = () => new Promise(r => setTimeout(r, 0));

function fakeContext() {
  const ctx = { currentTime: 0, state: 'running', sources: [], destination: {} };
  ctx.createGain = () => ({ gain: { value: 1, cancelScheduledValues() {}, setTargetAtTime() {} }, connect() {}, disconnect() {} });
  ctx.createBufferSource = () => {
    const s = { buffer: null, started: null, stopped: false, onended: null, connect() {}, disconnect() {},
      start(when, offset) { s.started = { when, offset }; }, stop() { s.stopped = true; } };
    ctx.sources.push(s); return s;
  };
  return ctx;
}
const live = ctx => ctx.sources.filter(s => s.started && !s.stopped);

(async () => {
  const ctx = fakeContext(), ducks = [];
  let loads = 0;
  const p = N.createPlayer({ context: () => ctx, load: async clip => { loads++; return clip.file === 'missing.m4a' ? null : { duration: clip.seconds }; }, duck: f => ducks.push(f) });
  const clip = { kind: 'bundled', file: 'a.m4a', name: 'A', seconds: 10 };
  let ended = 0;
  p.start('k1', clip, { t0: 100, volume: 0.8, onEnd: () => { ended++; } });
  p.sync(100, false);
  ok(live(ctx).length === 0, 'nothing plays until the clip has loaded');
  await tick(); p.sync(100.1, false);
  ok(live(ctx).length === 1 && Math.abs(live(ctx)[0].started.offset - 0.1) < 1e-9, 'starts at its place on the story clock');
  ok(ducks.at(-1) === N.DUCK, 'music ducked while it is heard');

  ctx.currentTime += 1; p.sync(101.1, false);
  ok(live(ctx).length === 1 && ctx.sources.length === 1, 'in step: no restart');
  ctx.currentTime += 0.1; p.sync(101.4, false);
  ok(ctx.sources.length === 1, 'a small drift is left alone');

  p.sync(101.4, true);
  ok(live(ctx).length === 0 && ducks.at(-1) === 1, 'paused: silent, music back');
  ctx.currentTime += 5; p.sync(101.4, false);
  ok(live(ctx).length === 1 && Math.abs(live(ctx)[0].started.offset - 1.4) < 1e-9, 'resumes where the story clock stands, not where wall time went');

  p.sync(106, false);
  ok(live(ctx).length === 1 && Math.abs(live(ctx)[0].started.offset - 6) < 1e-9, 'a seek forward restarts at the new place');
  p.sync(102, false);
  ok(Math.abs(live(ctx)[0].started.offset - 2) < 1e-9, 'and back');
  p.sync(95, false);
  ok(live(ctx).length === 0, 'before its start: silent');
  p.sync(100, false);
  ok(live(ctx).length === 1, 'back at the start: plays');

  p.sync(109.9, false);
  ok(ended === 0 && p.has('k1'), 'not ended before its length');
  p.sync(110, false);
  ok(ended === 1 && !p.has('k1') && live(ctx).length === 0 && ducks.at(-1) === 1, 'ends at its length: onEnd once, silent, music back');
  p.sync(111, false);
  ok(ended === 1, 'onEnd only once');

  // A suspended context (before the first tap): silent, but it still takes its time.
  const quiet = fakeContext(); quiet.state = 'suspended';
  const q = N.createPlayer({ context: () => quiet, load: async c => ({ duration: c.seconds }) });
  let qEnded = 0; q.start('q', clip, { t0: 0, onEnd: () => qEnded++ });
  await tick(); q.sync(1, false);
  ok(live(quiet).length === 0 && !qEnded, 'suspended: nothing plays');
  q.sync(10, false);
  ok(qEnded === 1, 'suspended: still ends on time (control comes back)');

  // A clip that cannot be loaded ends on time without a sound.
  const m = N.createPlayer({ context: () => ctx, load: async () => null });
  let mEnded = 0; m.start('m', { kind: 'bundled', file: 'missing.m4a', seconds: 3 }, { t0: 0, onEnd: () => mEnded++ });
  await tick(); m.sync(1, false);
  ok(live(ctx).length === 0 && mEnded === 0, 'missing clip: silent');
  m.sync(3, false);
  ok(mEnded === 1, 'missing clip: still ends on time');

  // The step's length may be a touch over the audio: no restart loop at the very end.
  const e = N.createPlayer({ context: () => ctx, load: async c => ({ duration: c.seconds - 0.1 }) });
  e.start('e', clip, { t0: 0 });
  await tick(); e.sync(1, false);
  const before = ctx.sources.length;
  ctx.currentTime += 8.95; e.sync(9.95, false); e.sync(9.97, false);
  ok(ctx.sources.length <= before + 1 && live(ctx).length <= 1, 'end of the audio: no restart loop');

  // stop / stopWhere / stopAll never call onEnd; one clip is loaded once.
  let stoppedEnds = 0;
  const s = N.createPlayer({ context: () => ctx, load: async c => { loads++; return { duration: c.seconds }; } });
  const l0 = loads;
  s.start('a', clip, { t0: 0, onEnd: () => stoppedEnds++ }); s.start('b', clip, { t0: 0, onEnd: () => stoppedEnds++ }); s.start('c', { ...clip, file: 'c.m4a' }, { t0: 0, onEnd: () => stoppedEnds++ });
  await tick(); s.sync(1, false);
  ok(loads - l0 === 2, 'the same clip is decoded once');
  s.stop('a'); ok(!s.has('a') && s.has('b'), 'stop one');
  s.stopWhere(i => i.key === 'b'); ok(!s.has('b'), 'stop where');
  s.stopAll(); ok(s.playing().length === 0 && stoppedEnds === 0, 'stop all, onEnd not called');

  // Preload: decoded ahead (so a voice starts at its first word), within a budget; others are let go when finished.
  let decoded = 0;
  const pre = N.createPlayer({ context: () => ctx, load: async c => { decoded++; return { duration: c.seconds }; } });
  const long = { kind: 'bundled', file: 'long.m4a', seconds: 200 }, more = { kind: 'bundled', file: 'more.m4a', seconds: 100 };
  await pre.preload([clip, long, more]);
  ok(decoded === 2, 'preload stops at its budget (240 s): ' + decoded);
  pre.start('p', clip, { t0: 0 }); await Promise.resolve(); await Promise.resolve();
  ok(pre.loaded('p'), 'a preloaded clip is ready at once');
  pre.stop('p'); pre.start('p2', clip, { t0: 0 }); await tick();
  ok(decoded === 2, 'and stays decoded for the next time');
  pre.start('o', more, { t0: 0 }); await tick(); pre.sync(0.1, false); pre.sync(100, false);
  const d1 = decoded; pre.start('o2', more, { t0: 0 }); await tick();
  ok(d1 === 3 && decoded === 4, 'a clip that was not preloaded is let go when done, decoded again if needed');

  // Files: which are audio.
  ok(N.typeOf({ name: 'Intro.M4A', type: '' }) === 'audio/mp4' && N.typeOf({ name: 'x.mp3', type: 'audio/mpeg' }) === 'audio/mpeg', 'types by name and by type');
  ok(N.typeOf({ name: 'x.m4a', type: 'audio/x-m4a' }) === 'audio/mp4', 'x-m4a is stored as audio/mp4');
  ok(!N.typeOf({ name: 'x.png', type: 'image/png' }) && !N.typeOf({ name: 'x', type: '' }), 'pictures are not audio');
  ok(N.clipKey({ kind: 'indexeddb', id: 'asset-art-1' }) === 'indexeddb:asset-art-1' && N.clipKey({ kind: 'bundled', file: 'narration-ab.m4a' }) === 'bundled:narration-ab.m4a', 'clip keys');

  // The step, as sequence-data cleans it.
  global.window = global;
  global.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  require('../logic-core.js'); require('../sequence-data.js');
  const Seq = global.window.SideScrollSequences;
  const clean = raw => Seq.normaliseEvents({ events: [{ id: 'ev-test0001', name: 'T', timed: true, roles: [], steps: [raw] }] })[0].steps[0];
  const step = clean({ type: 'narrate', at: 2.04, clip: { kind: 'indexeddb', id: 'asset-art-abc-123', name: ' Intro ', seconds: 12.3456, extra: 1 }, volume: 3, take: 1, text: 'Once upon a time' });
  ok(step && step.type === 'narrate' && step.at === 2.05, 'narrate step kept, timed');
  ok(step.clip.kind === 'indexeddb' && step.clip.id === 'asset-art-abc-123' && step.clip.name === 'Intro' && step.clip.seconds === 12.35 && !('extra' in step.clip), 'clip cleaned');
  ok(step.volume === 1 && step.take === true && step.text === 'Once upon a time', 'volume clamped, take, subtitle');
  const bundled = clean({ type: 'narrate', clip: { kind: 'bundled', file: 'narration-0123456789.m4a', name: 'B', seconds: 4 } });
  ok(bundled.clip.kind === 'bundled' && bundled.clip.file === 'narration-0123456789.m4a' && bundled.volume === 1 && !bundled.take && !('text' in bundled), 'bundled clip; defaults');
  const bad = clean({ type: 'narrate', clip: { kind: 'bundled', file: '../evil.m4a', seconds: 4 } });
  ok(bad && !bad.clip, 'a clip pointing outside assets/ is dropped');
  const none = clean({ type: 'narrate' });
  ok(none && !none.clip && none.volume === 1, 'a step with no clip yet is kept (the author is still choosing)');
  const again = clean(JSON.parse(JSON.stringify(step)));
  ok(JSON.stringify(again) === JSON.stringify(step), 'cleaning twice changes nothing');

  { // a clip that fails to load once is tried again, not lost for the session
    const ctx2 = fakeContext(); let tries = 0; const timers = [];
    const p2 = N.createPlayer({ context: () => ctx2, load: async () => (++tries < 2 ? null : { duration: 10 }), duck() {}, later: fn => timers.push(fn) });
    p2.start('r', { kind: 'indexeddb', id: 'x', seconds: 10 }, { t0: 0 });
    await tick(); await tick(); p2.sync(1, false);
    ok(live(ctx2).length === 0 && timers.length === 1, 'a failed load waits to retry');
    timers.shift()(); await tick(); await tick(); p2.sync(2, false);
    ok(tries === 2 && live(ctx2).length === 1, 'the retry loads the clip and it plays from where the clock is');
  }
  { // the audio engine is not running when the voice is due: it is asked to resume (once a second) and the game can show a hint
    const ctx3 = fakeContext(); ctx3.state = 'suspended'; let resumes = 0, t = 0;
    const p3 = N.createPlayer({ context: () => ctx3, load: async () => ({ duration: 10 }), duck() {}, resume: () => { resumes++; }, clock: () => t });
    p3.start('r', { kind: 'indexeddb', id: 'x', seconds: 10 }, { t0: 0 });
    await tick(); await tick();
    p3.sync(0.1, false);
    ok(resumes === 1 && live(ctx3).length === 0 && !p3.waitingForSound(), 'a blocked voice asks the engine to resume, and is not yet a hint');
    t = 500; p3.sync(0.6, false);
    ok(resumes === 1, 'asks at most once a second');
    t = 1600; p3.sync(1.7, false);
    ok(resumes === 2 && p3.waitingForSound(), 'after 1.5 s blocked it asks the game to show "tap for sound"');
    ctx3.state = 'running'; t = 1700; p3.sync(1.8, false);
    ok(live(ctx3).length === 1 && !p3.waitingForSound(), 'once the engine runs the voice plays from where the clock is and the hint clears');
  }
  console.log(`${fail ? '✗' : '✓'} narration: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
