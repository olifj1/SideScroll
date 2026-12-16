/* walking-lines-game.js — walking lines in the game (collision stage 5, play only; needs walking-lines.js).
 * window.SideScrollWalkingLinesGame.create(api) → the one object sidescroll.js talks to.
 * Data (content key sidescroll.walking-lines.v1, World area): {lines:[{id, name?, label?, from:{x,y,z}, to:{x,y,z}, camera 'follow'|'fixed',
 *   auto?, exitFrom?, exitTo?}], pads:[{id, label, x, half, line, end 'from'|'to'}]}
 *   x = world x, y = metres above the walking path at that x (the support offset the game already uses), z = depth.
 * A pad is a place on the path: standing in it, Action reads its label and puts her on its line at that end.
 * On a line: Left / Right walk along it in its on-screen direction (the game's own movement; x decides where she is, the line
 * decides her depth, height and camera). A line that `auto`-walks, or runs straight at the camera (no screen direction), walks her
 * from end to end by itself with the walking animation. At an end: one way on = taken at once; several = an Action menu;
 * none = `exitFrom` / `exitTo` lets her off onto the free path, otherwise she stops at the end.
 * api: {placed() (placed copies [{id, asset, x, z}] for object lines), flags() (story flags, for a pad's condition), x() (her world x), screenOffsetX... not needed, setX(x) (move her), speed() (m/s), active() (false while editing / locked), onHeight}.
 * Nothing runs unless a line or pad exists, so a project without any is untouched. */
(function (root) {
  'use strict';
  const W = root.SideScrollWalkingLines || (typeof require === 'function' ? require('./walking-lines.js') : null);
  const L = root.SideScrollLogic || (typeof require === 'function' ? (() => { try { return require('./logic-core.js'); } catch (_) { return null; } })() : null);
  const KEY = 'sidescroll.walking-lines.v1';
  const num = (v, d = 0) => Number.isFinite(Number(v)) ? Number(v) : d;
  const r3 = v => Math.round(v * 1000) / 1000;
  // A point; an anchor of a curve may also carry a smooth Bezier handle (hx, hy, hz: the offset to its next control point).
  const pt = p => { const o = { x: num(p?.x), y: num(p?.y), z: num(p?.z) }; for (const k of ['hx', 'hy', 'hz']) if (num(p?.[k])) o[k] = r3(num(p[k])); return o; };
  function clean(raw) {
    const lines = [], pads = [], seen = new Set();
    for (const l of Array.isArray(raw?.lines) ? raw.lines : []) {
      if (!l || typeof l.id !== 'string' || seen.has(l.id) || !l.from || !l.to) continue;
      seen.add(l.id);
      lines.push({ id: l.id, name: String(l.name || '').slice(0, 40), label: String(l.label || '').slice(0, 40), from: pt(l.from), to: pt(l.to), ...(Array.isArray(l.via) && l.via.length ? { via: l.via.slice(0, 12).map(pt) } : {}),
        camera: l.camera === 'follow' ? 'follow' : 'fixed', auto: !!l.auto, exitFrom: !!l.exitFrom, exitTo: !!l.exitTo, ...(l.exitStay ? { exitStay: true } : {}) });
    }
    for (const p of Array.isArray(raw?.pads) ? raw.pads : []) {
      if (!p || typeof p.id !== 'string' || !seen.has(p.line)) continue;
      const condition = L?.normaliseCondition ? L.normaliseCondition(p.condition) : null; // only if (story flags)
      pads.push({ id: p.id, label: String(p.label || 'Go').slice(0, 24), x: num(p.x), half: Math.max(0.2, num(p.half, 0.8)), line: p.line, end: p.end === 'to' ? 'to' : 'from', ...(condition ? { condition } : {}) });
    }
    const objects = {};
    for (const [name, o] of Object.entries(raw?.objects && typeof raw.objects === 'object' ? raw.objects : {})) {
      const c = o && (o.lines || o.pads) ? clean({ lines: o.lines, pads: o.pads }) : null; // object-owned: coordinates from the copy's floor point
      if (c && (c.lines.length || c.pads.length)) objects[name] = c;
    }
    return Object.keys(objects).length ? { lines, pads, objects } : { lines, pads };
  }
  function create(api) {
    let data = { lines: [], pads: [] }, readStamp = null;
    // The lines and pads in force: the world's own, plus each placed copy's object lines moved to where that copy stands.
    let all = { lines: [], pads: [] }, allSig = null, ver = 0;
    function refresh() {
      if (!data.objects) { if (allSig !== 'n' + ver) { allSig = 'n' + ver; all = { lines: data.lines, pads: data.pads }; } return; }
      const objs = data.objects, placed = objs && api.placed ? api.placed().filter(o => objs[o.asset]) : [];
      const sig = placed.map(o => `${o.asset}@${o.id}:${o.x.toFixed(2)},${o.z.toFixed(2)}`).join('|') + '#' + ver;
      if (sig === allSig) return;
      allSig = sig;
      const lines = data.lines.slice(), pads = data.pads.slice();
      const mv = (p, o) => ({ ...p, x: p.x + o.x, z: p.z + o.z });
      for (const o of placed) {
        const def = objs[o.asset];
        for (const l of def.lines) lines.push({ ...l, id: `${o.id}:${l.id}`, from: mv(l.from, o), to: mv(l.to, o), ...(l.via ? { via: l.via.map(v => mv(v, o)) } : {}) });
        for (const p of def.pads) pads.push({ ...p, id: `${o.id}:${p.id}`, line: `${o.id}:${p.line}`, x: p.x + o.x });
      }
      all = { lines, pads };
    }
    const by = id => all.lines.find(l => l.id === id) || null;
    function load() {
      let text = null;
      try { text = localStorage.getItem(KEY); } catch (_) { /* none */ }
      if (text === readStamp) return;
      readStamp = text; allSig = null; ver++;
      try { data = clean(text ? JSON.parse(text) : null); } catch (_) { data = { lines: [], pads: [] }; }
    }
    load();
    root.addEventListener?.('storage', e => { if (!e.key || e.key === KEY) load(); });
    let line = null, t = 0, t0 = 0, heading = 1, ready = false, menu = null, menuFor = null, walkT = false; // walkT: a straight-at-the-camera line, walked by time
    const view = { z: 0, y: 0, cam: null };
    // Smooth hand-overs: stepping onto a line eases her depth and height in from where she was (`blend`), she walks to the line's start
    // from where she pressed (`approach`), and stepping off eases them back to the path over FADE_M of walking (`fade`), or she keeps the
    // end's depth (`stayZ`) when the line says so.
    const BLEND_S = 0.45, FADE_M = 1.6;
    let blend = null, approach = false, fade = null, fadeF = 1, stayZ = null, blendDy = 0;
    function autoOf(l) { return l.auto || W.screenDir(l) === 0; }
    function put(l, end, smooth) {
      const from = { z: view.z, y: view.y };
      line = l; t = t0 = end === 'from' ? 0 : 1; heading = end === 'from' ? 1 : -1; ready = false; walkT = W.screenDir(l) === 0; closeMenu();
      fade = null; stayZ = null; blend = null; approach = false;
      const ex = l[end].x;
      if (smooth && !walkT) { // she walks onto the line from where she stands
        const x = api.x();
        approach = end === 'from' ? x < ex - 0.02 : x > ex + 0.02;
        blend = { t: 0, z: from.z, y: from.y, x0: x };
      } else if (!walkT && Math.abs(api.x() - ex) > 0.02) api.setX?.(ex); // a junction: she is put on the next line's end
    }
    function leave(endName) {
      if (line && endName) { // stepping off an end: keep its level for a moment (or its depth, if the line says so)
        fade = { x0: api.x(), z: view.z, y: view.y, cam: line.camera === 'follow' }; fadeF = 0;
        if (line.exitStay) stayZ = W.pointAt(line, endName === 'from' ? 0 : 1).z; // the end's own depth
      }
      line = null; walkT = false; blend = null; approach = false; closeMenu();
    }
    function closeMenu() { if (menu) { menu.remove(); menu = null; menuFor = null; } }
    function showMenu(options) {
      const key = options.map(o => o.line.id).join('|');
      if (menu && menuFor === key) return;
      closeMenu();
      menuFor = key;
      menu = document.createElement('div');
      menu.className = 'sidescroll-line-menu';
      menu.style.cssText = 'position:fixed;right:96px;bottom:150px;z-index:1013;display:flex;flex-direction:column;gap:6px';
      for (const o of options) {
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = o.label;
        b.style.cssText = 'font:600 15px system-ui;padding:10px 16px;border-radius:12px;border:1px solid rgba(255,255,255,.5);background:rgba(20,28,24,.88);color:#fff';
        b.addEventListener('click', e => { e.stopPropagation(); put(o.line, o.end); });
        menu.appendChild(b);
      }
      document.body.appendChild(menu);
    }
    function padHere(x) { refresh(); return all.pads.find(p => Math.abs(x - p.x) <= p.half && (!p.condition || !L?.conditionMet || L.conditionMet(p.condition, api.flags?.() || {}))) || null; }
    // Called each frame after her move. dt s, x her world x. Returns {clampX?} and fills view.
    function update(dt, x) {
      load(); refresh();
      view.cam = null;
      if (!all.lines.length || !api.active()) { line = null; walkT = false; blend = null; approach = false; fade = null; stayZ = null; closeMenu(); view.z = 0; view.y = 0; return {}; }
      if (!line) { // off a line: a step-off eases back to the path over a little walking, or keeps the end's depth
        if (fade || stayZ !== null) {
          const f = fade ? Math.min(1, Math.abs(x - fade.x0) / FADE_M) : 1, k = 1 - f;
          fadeF = f; view.z = stayZ !== null ? stayZ : fade.z * k; view.y = fade ? fade.y * k : 0;
          if (fade && fade.cam) view.cam = { dz: view.z, dy: 0 };
          if (fade && f >= 1 && stayZ === null) fade = null;
          return {};
        }
        view.z = 0; view.y = 0; return {};
      }
      let out = {};
      if (walkT) {
        t += heading * api.speed() * dt / Math.max(0.01, W.length(line)); // no x change: the line is walked by time
      } else {
        const span = line.to.x - line.from.x;
        t = (x - line.from.x) / span;
      }
      // Walking to the line's start from where she pressed the pad: no end rules until she has reached it; walking away cancels.
      if (approach) {
        const ex = line[t0 === 0 ? 'from' : 'to'].x;
        if (!(t0 === 0 ? t < 0 : t > 1)) approach = false;
        else if (Math.abs(x - ex) > Math.abs(blend ? blend.x0 - ex : 0) + 0.3) { line = null; walkT = false; blend = null; approach = false; closeMenu(); view.z = 0; view.y = 0; return out; }
      }
      const p = W.pointAt(line, t);
      view.z = p.z; view.y = p.y;
      if (blend) { // her depth and height ease in from where she stood
        blend.t += dt;
        const f = Math.min(1, blend.t / BLEND_S), e = f * f * (3 - 2 * f);
        view.z = blend.z + (p.z - blend.z) * e; view.y = blend.y + (p.y - blend.y) * e;
        if (f >= 1) blend = null;
      }
      blendDy = view.y - p.y;
      if (!approach && !ready && Math.abs(t - t0) > 0.03) ready = true;
      // Arrived at an end? (not the one she was put on, until she has moved off it)
      let endName = approach ? null : (t <= 0 ? 'from' : (t >= 1 ? 'to' : null));
      if (!ready && endName === (t0 === 0 ? 'from' : 'to')) {
        // Still on the end she was put on. Walking outward from an open end steps straight off; otherwise she is held there until she has moved along.
        const open = line[endName === 'from' ? 'exitFrom' : 'exitTo'];
        if (!walkT && open && (endName === 'from' ? t < 0 : t > 1)) { leave(endName); return out; }
        if (!walkT) out.clampX = line[endName].x;
        endName = null;
      }
      if (endName) {
        t = endName === 'from' ? 0 : 1;
        const j = W.atJunction(all.lines, line, endName);
        if (j.kind === 'auto') put(j.next.line, j.next.end);
        else if (j.kind === 'choice') { showMenu(j.options); if (!walkT) out.clampX = endName === 'from' ? line.from.x : line.to.x; }
        else if (line[endName === 'from' ? 'exitFrom' : 'exitTo']) leave(endName);
        else if (!walkT) out.clampX = endName === 'from' ? line.from.x : line.to.x;
        if (!line) return out; // stepped off: view stays at the end's level, and eases back from the next frame
      } else if (menu) closeMenu();
      view.cam = line && W.cameraFor(line, Math.max(0, Math.min(1, t))) ? { dz: view.z, dy: 0 } : null; // the game's camera already follows her height
      return out;
    }
    // While true the game walks her forward on its own (auto lines) — direction ±1 in x, or 0 with `inPlace` for a line straight back.
    function forced() {
      if (!line || !api.active()) return null;
      if (walkT) return { dir: 0, inPlace: true };
      if (line.auto) return menu ? null : { dir: heading * (Math.sign(line.to.x - line.from.x) || 1) };
      return null;
    }
    // Action: a pad's label while standing on one (not on a line), else null.
    function actionLabel(x) {
      if (!api.active() || line) return null;
      const p = padHere(x); return p ? p.label : null;
    }
    function act(x) {
      if (line || !api.active()) return false;
      const p = padHere(x), l = p && by(p.line);
      if (!l) return false;
      put(l, p.end, true); return true;
    }
    // The extra turn (radians, added to a body's heading) that makes a 3D body follow the line she is on.
    function yaw(facing) {
      if (!line || !api.active()) return 0;
      if (walkT) { const dz = (W.pointAt(line, 1).z - W.pointAt(line, 0).z) * heading; return (dz >= 0 ? 1 : -1) * Math.PI / 2 - (facing >= 0 ? 0 : Math.PI); }
      return Math.atan(W.slopeAt(line, t));
    }
    return { update, forced, yaw, actionLabel, act, view, hasAny: () => data.lines.length > 0 || !!data.objects, onLine: () => line ? line.id : null,
      // The depth she stands at: on a line, easing off one, or kept after one; null = the flat path's.
      levelZ: () => line || fade || stayZ !== null ? view.z : null,
      support: x => (api.active() && (line || (fade && fadeF < 1)) ? { offset: line ? W.pointAt(line, walkT ? t : Math.max(0, Math.min(1, (x - line.from.x) / (line.to.x - line.from.x || 1)))).y + blendDy : fade.y * (1 - fadeF), z: view.z } : null),
      reload: () => { readStamp = null; load(); } };
  }
  const api = { create, clean, KEY };
  root.SideScrollWalkingLinesGame = Object.freeze(api);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
