/* SideScroll — lights for a 3D object (window.SideScrollLights3D). Pure: no drawing, no storage access except load / save.
 *
 * Light Lab (light-lab.html) places lights round one 3D object so they can be baked into its second UV set later.
 * Saved in local key `sidescroll.light-lab.v1` (per project):
 *   { objects: { <asset name>: { ambient: {colour '#rrggbb', strength 0–2}, shadows (bool, default true),
 *                                lights: [{id, type 'sun'|'point', colour, strength 0–8, soft 0–1 (shadow edge softness),
 *                                          sun:   yaw° (compass round the object), elev° (above the horizon),
 *                                          point: x, y, z (m from the object's floor point, y up), radius (m)}] } } }
 * Distances are in metres in the object's own space (the game's object space: floor point at the origin, y up).
 */
(() => {
  'use strict';
  const root = typeof window !== 'undefined' ? window : globalThis;
  const KEY = 'sidescroll.light-lab.v1';
  const MAX_LIGHTS = 8; // the renderer's point-light limit; the sun is extra
  const num = (v, fallback, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback; };
  const hex = (v, fallback) => (/^#[0-9a-f]{6}$/i.test(String(v)) ? String(v).toLowerCase() : fallback);
  const rgb = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
  const newId = () => `lt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const ID_RE = /^lt-[a-z0-9-]{3,24}$/;

  const DEFAULT_AMBIENT = Object.freeze({ colour: '#8fa0b8', strength: 0.35 });

  function cleanLight(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const type = raw.type === 'sun' ? 'sun' : raw.type === 'point' ? 'point' : null;
    if (!type) return null;
    const out = { id: ID_RE.test(raw.id) ? raw.id : newId(), type, colour: hex(raw.colour, type === 'sun' ? '#fff1d6' : '#ffd9a0'),
      strength: num(raw.strength, type === 'sun' ? 1 : 2, 0, 8), soft: num(raw.soft, 0.35, 0, 1) };
    if (type === 'sun') {
      out.yaw = num(raw.yaw, 40, -360, 360);
      out.elev = num(raw.elev, 45, -90, 90);
    } else {
      out.x = num(raw.x, 0, -50, 50); out.y = num(raw.y, 1.5, -50, 50); out.z = num(raw.z, 1, -50, 50);
      out.radius = num(raw.radius, 4, 0.1, 50);
    }
    return out;
  }
  function cleanSetup(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const seen = new Set();
    const lights = (Array.isArray(src.lights) ? src.lights : []).map(cleanLight).filter(Boolean).filter(l => !seen.has(l.id) && seen.add(l.id)).slice(0, 12);
    const a = src.ambient && typeof src.ambient === 'object' ? src.ambient : {};
    const out = { ambient: { colour: hex(a.colour, DEFAULT_AMBIENT.colour), strength: num(a.strength, DEFAULT_AMBIENT.strength, 0, 2) }, shadows: src.shadows !== false, lights };
    // Added only when the author has set them, so older saves stay exactly as they were.
    if (Array.isArray(src.casters)) out.casters = src.casters.map(cleanCaster).filter(Boolean).slice(0, 6);
    if (src.bake && typeof src.bake === 'object') out.bake = cleanBake(src.bake);
    if (src.view && typeof src.view === 'object') out.view = { lit: src.view.lit !== false, baked: !!src.view.baked, casters: src.view.casters !== false };
    return out;
  }
  // Other objects that block light but are not baked: asset name + where they stand in this object's space (metres, turn in degrees).
  function cleanCaster(raw) {
    if (!raw || typeof raw !== 'object' || !/^asset-[a-z0-9]+-[a-z0-9]+$/.test(String(raw.asset))) return null;
    return { asset: String(raw.asset), x: num(raw.x, 0, -200, 200), y: num(raw.y, 0, -200, 200), z: num(raw.z, 0, -200, 200), yaw: num(raw.yaw, 0, -360, 360) };
  }
  // The bake panel's choices, so an object comes back as it was left: size (px), quality 0 draft / 1 good / 2 best, ambient occlusion, brightness, smoothing.
  function cleanBake(raw) {
    const size = [128, 256, 512, 1024].includes(Number(raw.size)) ? Number(raw.size) : 256;
    const out = { size, quality: Math.round(num(raw.quality, 1, 0, 2)), ao: num(raw.ao, 1, 0, 1), expo: num(raw.expo, 1, 0.25, 4), smooth: num(raw.smooth, 0.5, 0, 1) };
    // Which elements go into the bake (all on unless the author switched one off), bounce strength, and the colour occlusion turns towards.
    const on = raw.parts && typeof raw.parts === 'object' ? raw.parts : {};
    out.parts = { direct: on.direct !== false, ambient: on.ambient !== false, ao: on.ao !== false, gi: on.gi !== false };
    out.gi = num(raw.gi, 1, 0, 2);
    out.aoColour = /^#[0-9a-f]{6}$/i.test(String(raw.aoColour)) ? String(raw.aoColour).toLowerCase() : '#000000';
    return out;
  }
  const starter = () => cleanSetup({ lights: [{ type: 'sun' }] });
  function clean(raw) {
    const out = { objects: {} };
    const src = raw && typeof raw === 'object' && raw.objects && typeof raw.objects === 'object' ? raw.objects : {};
    for (const [name, v] of Object.entries(src).slice(0, 400)) if (/^asset-[a-z0-9]+-[a-z0-9]+$/.test(name)) out.objects[name] = cleanSetup(v);
    return out;
  }

  // Direction the sun's light comes FROM, as a unit vector: yaw 0 = towards the camera (+z), 90 = to the right (+x).
  function sunDirection(l) {
    const yaw = (l.yaw || 0) * Math.PI / 180, el = (l.elev || 0) * Math.PI / 180;
    return [Math.sin(yaw) * Math.cos(el), Math.sin(el), Math.cos(yaw) * Math.cos(el)];
  }
  const scaled = (colour, k) => rgb(colour).map(c => c * k);
  const lightColour = l => scaled(l.colour, l.strength);

  // What the shader needs: ambient colour, the sun (summed if several), and up to 8 point lights as vec4 position + radius / colour.
  function uniforms(setup) {
    const s = cleanSetup(setup);
    let sunDir = [0, 1, 0], sunCol = [0, 0, 0], best = -1;
    const suns = s.lights.filter(l => l.type === 'sun');
    const sunCols = [];
    for (const l of suns) {
      const c = scaled(l.colour, l.strength), w = c[0] + c[1] + c[2];
      sunCols.push(c);
      if (w > best) { best = w; sunDir = sunDirection(l); }
    }
    // Several suns: the shader has one, so the strongest gives the direction and the colours add (kept simple for this first lab).
    for (const c of sunCols) sunCol = sunCol.map((v, i) => v + c[i]);
    const points = s.lights.filter(l => l.type === 'point').slice(0, MAX_LIGHTS);
    const pointPos = new Float32Array(32), pointCol = new Float32Array(32);
    points.forEach((l, i) => {
      pointPos.set([l.x, l.y, l.z, l.radius], i * 4);
      pointCol.set([...scaled(l.colour, l.strength), 1], i * 4);
    });
    return { ambient: scaled(s.ambient.colour, s.ambient.strength), sunDir, sunCol, pointPos, pointCol, pointCount: points.length };
  }

  function load() {
    try { return clean(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch (_) { return { objects: {} }; }
  }
  function setupFor(name) { const all = load(); return all.objects[name] ? cleanSetup(all.objects[name]) : starter(); }
  // Written only when the author changes something (never at load).
  function save(name, setup) {
    const all = load();
    all.objects[name] = cleanSetup(setup);
    localStorage.setItem(KEY, JSON.stringify(all));
    return all.objects[name];
  }
  function forget(name) {
    const all = load();
    delete all.objects[name];
    if (Object.keys(all.objects).length) localStorage.setItem(KEY, JSON.stringify(all)); else localStorage.removeItem(KEY);
  }

  root.SideScrollLights3D = Object.freeze({ KEY, MAX_LIGHTS, DEFAULT_AMBIENT, newId, cleanLight, cleanCaster, cleanBake, cleanSetup, clean, starter, sunDirection, lightColour, uniforms, load, setupFor, save, forget });
})();
