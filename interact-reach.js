/* SideScroll: where the player "reaches" for things, and how the thing she can interact with is shown.
 * window.SideScrollReach (play only, before sidescroll.js).
 *   Setting (content, Assets area): sidescroll.interaction.v1 = { ahead m (−3…3, + = the way she faces, − = behind),
 *     style 'outline' | 'dot', colour '#rrggbb' }. Nothing is written until the author changes something;
 *     with no saved value the reach is on her (ahead 0) and the highlight is the outline.
 *   get() / set(patch) / reachX(playerX, facing) — the x that Inspect, Pick up and Use measure from.
 *   outline(ctx, {asset, url (promise of the picture), bounds {left, top, width, height}, flip, now}) → true when drawn
 *     (a glowing ring round the picture's shape, a bobbing arrow above); false = draw something else.
 *   bind(panel, {onChange}) wires the Menu → Reach panel's controls.
 * No other module reads or writes the key.
 */
(() => {
  'use strict';
  const KEY = 'sidescroll.interaction.v1';
  const DEFAULTS = Object.freeze({ ahead: 0, style: 'outline', colour: '#ffd93b' });
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  const clean = raw => {
    const r = raw && typeof raw === 'object' ? raw : {};
    return {
      ahead: Number.isFinite(Number(r.ahead)) ? clamp(Math.round(Number(r.ahead) * 100) / 100, -3, 3) : DEFAULTS.ahead,
      style: r.style === 'dot' ? 'dot' : 'outline',
      colour: /^#[0-9a-f]{6}$/i.test(String(r.colour || '')) ? String(r.colour).toLowerCase() : DEFAULTS.colour
    };
  };
  let cacheText = null, cache = clean(null);
  function get() {
    let text = null;
    try { text = localStorage.getItem(KEY); } catch (_) {}
    if (text !== cacheText) {
      cacheText = text;
      let raw = null;
      try { raw = text ? JSON.parse(text) : null; } catch (_) {}
      cache = clean(raw);
    }
    return cache;
  }
  function set(patch) {
    const next = clean({ ...get(), ...patch });
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch (_) {}
    return get();
  }
  const reachX = (playerX, facing) => playerX + get().ahead * (facing < 0 ? -1 : 1);

  // ---- outline ----------------------------------------------------------------------
  const RING_HEIGHT = 256, RING_WIDTH = 7; // the ring is built once per picture at this size, then scaled
  const rings = new Map(); // asset|colour → {state 'loading'|'ready'|'none', canvas, w, h, m}
  function buildRing(entry, img, colour) {
    const k = Math.min(1, RING_HEIGHT / Math.max(1, img.naturalHeight), 512 / Math.max(1, img.naturalWidth));
    const w = Math.max(2, Math.round(img.naturalWidth * k)), h = Math.max(2, Math.round(img.naturalHeight * k)), m = RING_WIDTH;
    const sil = document.createElement('canvas');
    sil.width = w + m * 2; sil.height = h + m * 2;
    const s = sil.getContext('2d');
    s.drawImage(img, m, m, w, h);
    s.globalCompositeOperation = 'source-in';
    s.fillStyle = colour;
    s.fillRect(0, 0, sil.width, sil.height);
    const ring = document.createElement('canvas');
    ring.width = sil.width; ring.height = sil.height;
    const c = ring.getContext('2d');
    for (const r of [m, m * 0.5]) for (let i = 0; i < 24; i++) {
      const a = i / 24 * Math.PI * 2;
      c.drawImage(sil, Math.cos(a) * r, Math.sin(a) * r);
    }
    c.globalCompositeOperation = 'destination-out';
    c.drawImage(img, m, m, w, h); // the picture itself is cut out: only the ring is left
    Object.assign(entry, { state: 'ready', canvas: ring, w, h, m });
  }
  const pictures = new Map(); // asset → {state 'loading'|'ready'|'none', img}: loaded once, whatever the colour
  function pictureFor(asset, urlPromise) {
    let pic = pictures.get(asset);
    if (pic) return pic;
    pic = { state: 'loading', img: null };
    pictures.set(asset, pic);
    Promise.resolve(urlPromise).then(url => {
      if (!url) { pic.state = 'none'; return; }
      const img = new Image();
      img.onload = () => { pic.img = img; pic.state = 'ready'; };
      img.onerror = () => { pic.state = 'none'; };
      img.src = url;
    }).catch(() => { pic.state = 'none'; });
    return pic;
  }
  // The ring for this picture in this colour: built the moment the picture is there (a colour change rebuilds it at once).
  function ringFor(asset, urlPromise, colour) {
    const pic = pictureFor(asset, urlPromise);
    if (pic.state !== 'ready') return { state: pic.state };
    const key = `${asset}|${colour}`;
    let entry = rings.get(key);
    if (!entry) {
      entry = { state: 'none' };
      try { buildRing(entry, pic.img, colour); } catch (_) { entry.state = 'none'; }
      rings.set(key, entry);
    }
    return entry;
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function outline(ctx, spec) {
    const b = spec?.bounds;
    if (!ctx || !b || !(b.width > 2) || !(b.height > 2)) return false;
    const colour = get().colour;
    const t = (spec.now ?? performance.now()) / 1000;
    const pulse = 0.5 + 0.5 * Math.sin(t * 5.5);
    const ring = ringFor(spec.asset, spec.url, colour);
    ctx.save();
    ctx.shadowColor = colour;
    ctx.shadowBlur = 8 + 10 * pulse;
    ctx.globalAlpha = 0.7 + 0.3 * pulse;
    if (ring.state === 'ready') {
      const k = b.width / ring.w, m = ring.m * k;
      ctx.translate(b.left + b.width / 2, 0);
      if (spec.flip) ctx.scale(-1, 1);
      ctx.drawImage(ring.canvas, -b.width / 2 - m, b.top - m, ring.canvas.width * k, ring.canvas.height * k);
    } else if (ring.state === 'none') {
      // No picture to trace (e.g. an effect): a rounded box round it. (While the picture is still loading, nothing: no flash.)
      ctx.strokeStyle = colour;
      ctx.lineWidth = 4;
      ctx.setLineDash([10, 6]);
      ctx.lineDashOffset = -t * 30;
      roundRect(ctx, b.left - 5, b.top - 5, b.width + 10, b.height + 10, 12);
      ctx.stroke();
    }
    ctx.restore();
    // A little arrow bobbing above it.
    const bob = Math.sin(t * 6) * 4, ax = b.left + b.width / 2, ay = b.top - 14 + bob;
    ctx.save();
    ctx.fillStyle = colour;
    ctx.strokeStyle = 'rgba(38,52,54,.85)';
    ctx.lineWidth = 2.4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(ax - 9, ay - 10); ctx.lineTo(ax + 9, ay - 10); ctx.lineTo(ax, ay + 4);
    ctx.closePath();
    ctx.stroke(); ctx.fill();
    ctx.restore();
    return true;
  }

  // ---- the Menu → Reach panel ---------------------------------------------------------
  function bind(panel, opts = {}) {
    if (!panel) return { sync() {} };
    const q = sel => panel.querySelector(sel);
    const ahead = q('[data-reach-ahead]'), aheadValue = q('[data-reach-ahead-value]');
    const style = q('[data-reach-style]'), colour = q('[data-reach-colour]'), reset = q('[data-reach-reset]');
    const sync = () => {
      const s = get();
      if (ahead && ahead.value !== String(s.ahead)) ahead.value = String(s.ahead);
      if (aheadValue) aheadValue.textContent = s.ahead === 0 ? 'ON HER' : `${Math.abs(s.ahead).toFixed(2)} m ${s.ahead > 0 ? 'AHEAD' : 'BEHIND'}`;
      if (style && style.value !== s.style) style.value = s.style;
      if (colour && colour.value !== s.colour) colour.value = s.colour;
    };
    const changed = () => { sync(); opts.onChange?.(); };
    ahead?.addEventListener('input', () => { set({ ahead: Number(ahead.value) }); changed(); });
    style?.addEventListener('change', () => { set({ style: style.value }); changed(); });
    colour?.addEventListener('input', () => { set({ colour: colour.value }); changed(); });
    reset?.addEventListener('click', () => { try { localStorage.removeItem(KEY); } catch (_) {} changed(); });
    sync();
    return { sync };
  }

  window.SideScrollReach = { KEY, DEFAULTS, clean, get, set, reachX, outline, bind };
})();
