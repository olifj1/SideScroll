/* SideScroll narration (window.SideScrollNarration): voice clips played by a story event's Narrate step.
 *
 * A clip is an audio file the author imported (kept in the artwork database like a picture, until it is published to
 * assets/ as narration-<hash>.<ext>). A step holds it as `clip {kind 'indexeddb' id | 'bundled' file, name, seconds}`; the
 * length is measured at import, so the timeline never has to decode anything.
 *
 *   importFile(file) → Promise<clip>                  keep a file, measure it
 *   player(deps?)    → the shared player (see createPlayer; deps are only for tests)
 *   createPlayer({context, load, duck}) →
 *     start(key, clip, {t0, volume, onEnd})           begin: t0 = the story-clock second the clip starts at
 *     sync(now, paused)                               once a frame: puts every clip at `now - t0` (restarts after a seek, stops
 *                                                     while paused, ends it at its length)
 *     stop(key) / stopWhere(test) / stopAll()         end clips without calling onEnd
 *     playing() → [key…]
 *   preview(clip, volume) / stopPreview()             the editor's ▶ (its own clock)
 *
 * The clip's place is always worked out from the story clock, so pause, resume, scrubbing and Skip need nothing special.
 * While a voice is heard the music sits at DUCK of its volume (audio.js setDuck). The Web Audio context is audio.js's, so the
 * first tap that unlocks the music unlocks narration too; before that a clip is silent but still takes its time.
 */
(function (root) {
  'use strict';
  const DUCK = 0.35;
  const PRELOAD_SECONDS = 240;
  const MAX_BYTES = 40 * 1024 * 1024;
  const TYPES = { m4a: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', webm: 'audio/webm', caf: 'audio/x-caf' };
  const EXTENSIONS = { 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/m4a': 'm4a', 'audio/aac': 'aac', 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav', 'audio/ogg': 'ogg', 'audio/webm': 'webm' };

  const clipKey = clip => (clip ? `${clip.kind}:${clip.id || clip.file || ''}` : '');
  const typeOf = file => {
    const named = String(file?.name || '').toLowerCase().match(/\.([a-z0-9]+)$/);
    const fromName = named && TYPES[named[1]];
    const given = String(file?.type || '').toLowerCase();
    if (EXTENSIONS[given]) return given === 'audio/x-m4a' || given === 'audio/m4a' ? 'audio/mp4' : given;
    return fromName || (given.startsWith('audio/') ? given : '');
  };

  // ---- The player: pure apart from what it is given -------------------------------------------------------
  function createPlayer(deps) {
    const items = new Map();
    const buffers = new Map(); // clip key → Promise<AudioBuffer | null>
    const kept = new Set();    // clip keys decoded ahead of time (preload): they stay decoded
    let ducked = false;
    const bufferFor = clip => {
      const k = clipKey(clip);
      if (!buffers.has(k)) buffers.set(k, Promise.resolve().then(() => deps.load(clip)).catch(() => null));
      return buffers.get(k);
    };
    const stopSource = item => {
      const src = item.source, gain = item.gain, ctx = deps.context();
      item.source = null; item.gain = null; item.token = (item.token || 0) + 1;
      if (!src) return;
      try {
        if (gain && ctx) { gain.gain.cancelScheduledValues?.(ctx.currentTime); gain.gain.setTargetAtTime?.(0, ctx.currentTime, 0.008); }
        src.onended = null;
        src.stop(ctx ? ctx.currentTime + 0.04 : 0);
      } catch (_) {}
    };
    const startSource = (item, ctx, offset) => {
      stopSource(item);
      const src = ctx.createBufferSource(), gain = ctx.createGain();
      src.buffer = item.buffer;
      gain.gain.value = item.volume;
      src.connect(gain); gain.connect(ctx.destination);
      const token = item.token = (item.token || 0) + 1;
      src.onended = () => { if (item.token === token) { item.source = null; item.gain = null; } };
      try { src.start(0, offset); } catch (_) { return; }
      item.source = src; item.gain = gain; item.srcStart = ctx.currentTime; item.srcOffset = offset;
    };
    const finish = (item, callEnd) => {
      stopSource(item);
      items.delete(item.key);
      // A clip that was not decoded ahead is let go once nothing is playing it (decoded audio is big).
      const k = clipKey(item.clip);
      if (!kept.has(k) && ![...items.values()].some(i => clipKey(i.clip) === k)) buffers.delete(k);
      if (callEnd) { try { item.onEnd?.(item); } catch (_) {} }
    };
    function start(key, clip, opts = {}) {
      if (items.has(key)) finish(items.get(key), false);
      const item = { key, clip, t0: Number(opts.t0) || 0, volume: Math.max(0, Math.min(1, opts.volume ?? 1)), onEnd: opts.onEnd,
        seconds: Math.max(0.05, Number(clip?.seconds) || 0.05), buffer: null, loading: false, failed: false, source: null, gain: null, token: 0 };
      items.set(key, item);
      if (clip) load(item);
      return item;
    }
    // A clip that could not be read is tried again (up to 4 times, a second apart) instead of staying silent for the session:
    // the failed attempt is forgotten, so a store that was not ready yet or a dropped fetch costs a second, not the clip.
    function load(item) {
      item.loading = true;
      const k = clipKey(item.clip);
      bufferFor(item.clip).then(b => {
        item.loading = false; item.buffer = b; item.failed = !b;
        if (!b) {
          buffers.delete(k);
          item.tries = (item.tries || 0) + 1;
          if (item.tries < 4 && deps.later) deps.later(() => { if (items.get(item.key) === item) load(item); }, 1000);
        }
      });
    }
    const clock = deps.clock || (() => Date.now());
    let blockedSince = null, lastResume = -1e9, stillBlocked = false;
    function sync(now, paused) {
      const ctx = deps.context();
      stillBlocked = false;
      try { return syncItems(now, paused, ctx); } finally { if (!stillBlocked) blockedSince = null; }
    }
    function syncItems(now, paused, ctx) {
      for (const item of [...items.values()]) {
        const want = now - item.t0;
        if (want >= item.seconds - 1e-6) { finish(item, true); continue; }
        if (want < 0 || paused || !item.buffer || !ctx || ctx.state !== 'running') {
          if (item.source) stopSource(item);
          // The voice is due and loaded but the audio engine is not running (iPhone: suspended or interrupted): ask it to resume,
          // once a second, and remember how long it has been blocked (waitingForSound).
          if (want >= 0 && !paused && item.buffer && ctx && ctx.state !== 'running') {
            const t = clock();
            blockedSince ??= t;
            if (t - lastResume >= 1000) { lastResume = t; try { deps.resume?.(); } catch (_) {} }
            stillBlocked = true;
          }
          continue;
        }
        // Close to the end of the audio there is nothing left to play (the step may be a touch longer than the file).
        if (want >= item.buffer.duration - 0.2) continue;
        const at = item.source ? item.srcOffset + (ctx.currentTime - item.srcStart) : null;
        if (at === null || Math.abs(at - want) > 0.3) startSource(item, ctx, Math.max(0, want));
      }
      const audible = [...items.values()].some(i => i.source);
      if (audible !== ducked) { ducked = audible; deps.duck?.(audible ? DUCK : 1); }
    }
    // Decode clips before they are needed, so a voice starts at its first word. Up to PRELOAD_SECONDS of audio in all
    // (the rest load when they start); returns once they are ready.
    function preload(clips) {
      let total = 0;
      const jobs = [];
      for (const clip of clips || []) {
        const k = clipKey(clip);
        if (!clip || kept.has(k)) continue;
        total += Number(clip.seconds) || 0;
        if (total > PRELOAD_SECONDS) break;
        kept.add(k);
        jobs.push(bufferFor(clip));
      }
      return Promise.all(jobs);
    }
    return {
      start, sync, preload,
      stop: key => { const i = items.get(key); if (i) finish(i, false); },
      stopWhere: test => { for (const i of [...items.values()]) if (test(i)) finish(i, false); },
      stopAll: () => { for (const i of [...items.values()]) finish(i, false); },
      playing: () => [...items.keys()],
      has: key => items.has(key),
      loaded: key => !!items.get(key)?.buffer,
      // True once a voice has been due, and loaded, for 1.5 s while the audio engine would not start (the game shows "tap for sound").
      waitingForSound: () => blockedSince !== null && clock() - blockedSince >= 1500
    };
  }

  // ---- In the browser -------------------------------------------------------------------------------------
  const assetPath = root.SideScrollAssetPath || (url => url);
  const audioApi = () => root.SideScrollAudio;
  const ctxNow = () => audioApi()?.context?.() || null;
  async function decode(ctx, bytes) {
    return new Promise((resolve, reject) => {
      try {
        const out = ctx.decodeAudioData(bytes, resolve, reject);
        if (out && typeof out.then === 'function') out.then(resolve, reject);
      } catch (error) { reject(error); }
    });
  }
  async function loadClip(clip) {
    const ctx = ctxNow();
    if (!ctx || !clip) return null;
    let bytes;
    if (clip.kind === 'bundled') {
      const response = await fetch(assetPath(clip.file));
      if (!response.ok) return null;
      bytes = await response.arrayBuffer();
    } else {
      const blob = await root.SideScrollAssetLibrary?.getArt?.(clip.id);
      if (!blob) return null;
      bytes = await blob.arrayBuffer();
    }
    return decode(ctx, bytes);
  }
  let shared = null;
  const player = deps => {
    if (deps) return createPlayer(deps);
    return (shared ||= createPlayer({ context: ctxNow, load: loadClip, duck: f => audioApi()?.setDuck?.(f), later: (fn, ms) => setTimeout(fn, ms), resume: () => audioApi()?.unlock?.() }));
  };

  // The length of an audio file in seconds: the browser's own reading, else a full decode.
  function measure(blob) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob), audio = document.createElement('audio');
      const done = (value, error) => { URL.revokeObjectURL(url); audio.removeAttribute('src'); error ? reject(error) : resolve(value); };
      audio.preload = 'metadata';
      audio.onloadedmetadata = () => {
        if (Number.isFinite(audio.duration) && audio.duration > 0) return done(audio.duration);
        blob.arrayBuffer().then(async bytes => { const ctx = ctxNow(); if (!ctx) throw Error('no audio'); return (await decode(ctx, bytes)).duration; })
          .then(v => done(v), () => done(0, Error('That audio file could not be read.')));
      };
      audio.onerror = () => done(0, Error('That audio file could not be read.'));
      audio.src = url;
    });
  }
  async function importFile(file) {
    const type = typeOf(file);
    if (!type) throw Error('That is not an audio file (m4a, mp3 or wav work best).');
    if (file.size > MAX_BYTES) throw Error('That file is over 40 MB. Trim it or lower its quality first.');
    const blob = file.slice(0, file.size, type);
    const seconds = await measure(blob);
    if (!(seconds > 0)) throw Error('That audio file seems to be empty.');
    const id = await root.SideScrollAssetLibrary.putArt(blob);
    const name = String(file.name || 'Narration').replace(/\.[A-Za-z0-9]+$/, '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 60) || 'Narration';
    return { kind: 'indexeddb', id, name, seconds: Math.round(Math.min(900, seconds) * 100) / 100 };
  }

  // The editor's ▶: plays a clip from its start on its own clock, with its own player (the game's follows the story clock).
  let previewTimer = null, previewPlayer = null;
  const previewKey = 'preview';
  function stopPreview() {
    if (previewTimer) { clearInterval(previewTimer); previewTimer = null; }
    if (previewPlayer) { previewPlayer.stopAll(); previewPlayer.sync(0, true); }
  }
  async function preview(clip, volume = 1) {
    stopPreview();
    if (!clip) return false;
    try { await audioApi()?.unlock?.(); } catch (_) {}
    previewPlayer ||= createPlayer({ context: ctxNow, load: loadClip, duck: f => audioApi()?.setDuck?.(f) });
    const t0 = performance.now() / 1000;
    previewPlayer.start(previewKey, clip, { t0, volume, onEnd: () => stopPreview() });
    previewTimer = setInterval(() => previewPlayer.sync(performance.now() / 1000, false), 80);
    return true;
  }
  const previewing = () => !!previewTimer;

  const exported = Object.freeze({ DUCK, MAX_BYTES, EXTENSIONS, clipKey, typeOf, createPlayer, player, importFile, preview, stopPreview, previewing });
  root.SideScrollNarration = exported;
  if (typeof module !== 'undefined' && module.exports) module.exports = exported;
})(typeof window !== 'undefined' ? window : globalThis);
