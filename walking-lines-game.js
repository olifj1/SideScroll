/* walking-lines-game.js — walking lines in the game (collision stage 5, play only; needs walking-lines.js).
 * window.SideScrollWalkingLinesGame.create(api) → the one object sidescroll.js talks to.
 * Data (content key sidescroll.walking-lines.v1, World area): {lines:[{id, name?, label?, from:{x,y,z}, to:{x,y,z}, camera 'follow'|'fixed',
 *   auto?, exitFrom?, exitTo?}], pads:[{id, label, x, half, line, end 'from'|'to'}]}
 *   x = world x, z = depth, y = metres above the path at that x, filled in by the Paths editor from the surface under the point
 *   (drawing and joining ends only: her height is always whatever she stands on there — the terrain at that depth or a 3D
 *   object's collision floor — never the line's y).
 * Layers (18 Dec): depth 0 is the main layer and each end of a line is a layer. A line moves her across and in depth; stepping
 * off an open end leaves her on that end's depth (no easing back), where she walks left / right until another line takes her on.
 * A pad belongs to the layer of the line end it leads from (only offered at that depth); Action walks her from where she stands
 * to the line's end, then onto it. Her layer (and the line she is on) is saved with her position (`saved()` / `restore()`).
 * On a line: Left / Right walk along it in its on-screen direction (x decides where she is, the line her depth), at the same
 * speed along the line (`speedScale()`). A line that `auto`-walks, or runs straight at the camera (no screen direction), walks her
 * from end to end by itself. At an end: one way on = taken at once; several = an Action menu; none = `exitFrom` / `exitTo` lets
 * her off onto that end's layer, otherwise she stops at the end.
 * api: {placed() (placed copies [{id, asset, x, z}] for object lines), flags() (story flags, for a pad's condition), x() (her world
 * x), setX(x) (move her), speed() (m/s), active() (false while editing / locked)}.
 * Nothing runs unless a line or pad exists, so a project without any is untouched. */
(function (root) {
  'use strict';
  const W = root.SideScrollWalkingLines || (typeof require === 'function' ? require('./walking-lines.js') : null);
  const L = root.SideScrollLogic || (typeof require === 'function' ? (() => { try { return require('./logic-core.js'); } catch (_) { return null; } })() : null);
  const KEY = 'sidescroll.walking-lines.v1';
  const LAYER_MATCH = 0.6;     // metres: a pad is on her layer when its line end is this close in depth
  const MIN_SPEED_SCALE = 0.3;
  const JOIN_M = 1.2;          // metres of walking over which joining a line from a pad eases in her depth, turn and speed // a line almost straight back still moves her across the screen at least this fast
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
        camera: l.camera === 'follow' ? 'follow' : 'fixed', auto: !!l.auto, exitFrom: !!l.exitFrom, exitTo: !!l.exitTo });
    }
    for (const p of Array.isArray(raw?.pads) ? raw.pads : []) {
      if (!p || typeof p.id !== 'string' || !seen.has(p.line)) continue;
      const condition = L?.normaliseCondition ? L.normaliseCondition(p.condition) : null; // only if (story flags)
      pads.push({ id: p.id, label: String(p.label || 'Go').slice(0, 24), x: num(p.x), half: Math.max(0.2, num(p.half, 0.8)), line: p.line, end: p.end === 'to' ? 'to' : 'from', ...(p.auto ? { auto: true } : {}), ...(condition ? { condition } : {}) });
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
    // Layers (18 Dec): depth 0 is the main layer; each end of a line is a layer. Off a line she walks on `layer` (her depth),
    // which stays wherever she stepped off. `camDz`: the camera's depth offset kept after a line that the camera followed.
    let layer = 0, camDz = null, pending = null; // pending: a saved {z, line} to put back once the lines are in
    let line = null, t = 0, t0 = 0, heading = 1, ready = false, menu = null, menuFor = null, walkT = false; // walkT: a straight-at-the-camera line, walked by time
    let latch = 0;       // the outward direction (±1 in x) she was holding when put on an open end: no stepping straight off until she lets go
    let entering = null; // {line, end, x, still}: walking from the pad to the line's end before she is put on it
    let join = null;     // {x, dz}: where she joined from a pad and how far her depth was off the line then (eased out over JOIN_M)
    const padWasIn = new Map(); // auto pads: was she standing in it last frame (on its layer)? It takes her on as she walks into it
    const view = { z: 0, y: 0, cam: null };
    const outwardOf = (l, end) => (end === 'from' ? -1 : 1) * (Math.sign(l.to.x - l.from.x) || 0);
    // On a line at one of its ends (or at `at` = t along it, joining from a pad where she stands); `ease`: her depth and turn
    // come onto the line gradually as she walks (from a pad), instead of at once (a junction, where the lines meet).
    function put(l, end, input = 0, at = null, ease = false) {
      line = l; t = t0 = at === null ? (end === 'from' ? 0 : 1) : at; heading = end === 'from' ? 1 : -1; ready = false; walkT = W.screenDir(l) === 0; entering = null; closeMenu();
      latch = at === null && input && input === outwardOf(l, end) ? input : 0;
      join = null;
      if (ease && !walkT) {
        const x = l.from.x + t * (l.to.x - l.from.x);
        join = { x, dz: depthBefore - W.pointAt(l, t).z };
      }
    }
    let depthBefore = 0; // her depth the moment before a put (layer, or the line she was on)
    const smooth = v => { const k = Math.max(0, Math.min(1, v)); return k * k * (3 - 2 * k); };
    const joinEase = () => join && line ? smooth(Math.abs(api.x ? api.x() - join.x : 0) / JOIN_M) : 1; // 0 where she joined → 1 after JOIN_M
    function leaveAt(z) { line = null; walkT = false; entering = null; join = null; closeMenu(); layer = z; }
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
    // A pad belongs to the layer of the line end it leads from: it is only offered at that depth.
    const padZ = p => { const l = by(p.line); return l ? (l[p.end].z || 0) : null; };
    const depthNow = () => line ? view.z : layer;
    const padOn = (p, x, z) => Math.abs(x - p.x) <= p.half && padZ(p) !== null && Math.abs(padZ(p) - z) <= LAYER_MATCH
      && (!p.condition || !L?.conditionMet || L.conditionMet(p.condition, api.flags?.() || {}));
    function padHere(x) { // a pad with a button (not an auto pad) where she stands, on her layer
      refresh();
      const z = depthNow();
      return all.pads.find(p => !p.auto && padOn(p, x, z)) || null;
    }
    // Auto pads: note which she stands in now; returns one she has just walked into (was outside it last frame), else null.
    function autoPads(x, fire) {
      const z = depthNow();
      let hit = null;
      for (const p of all.pads) {
        if (!p.auto) continue;
        const inside = padOn(p, x, z);
        if (fire && inside && padWasIn.get(p.id) === false && !hit) hit = p;
        padWasIn.set(p.id, inside);
      }
      return hit;
    }
    // Onto a pad's line: where she stands if that is along the line (no step, she eases on as she walks), else she walks to its end.
    function joinFrom(p, x, input = 0) {
      const l = by(p.line);
      if (!l) return false;
      depthBefore = depthNow();
      const ex = l[p.end].x, lo = Math.min(l.from.x, l.to.x), hi = Math.max(l.from.x, l.to.x);
      if (W.screenDir(l) === 0) { if (Math.abs(ex - x) > 0.02) api.setX?.(ex); put(l, p.end); return true; }
      if (x > lo + 0.01 && x < hi - 0.01) { put(l, p.end, input, (x - l.from.x) / (l.to.x - l.from.x), true); return true; }
      if (Math.abs(ex - x) <= 0.03) { put(l, p.end, input, null, true); return true; }
      entering = { line: l, end: p.end, x: ex, dir: Math.sign(ex - x), lastX: x, still: 0 }; // she walks there, then onto it
      return true;
    }
    function settle() { view.z = line ? view.z : layer; view.y = 0; view.cam = line ? view.cam : (camDz !== null ? { dz: camDz, dy: 0 } : null); }
    // Called each frame after her move. dt s, x her world x, input = the player's own Left / Right (-1, 0, +1).
    // Returns {clampX?}; fills view {z (her depth), cam}.
    function update(dt, x, input = 0) {
      load(); refresh();
      if (!all.lines.length) { line = null; entering = null; pending = null; closeMenu(); layer = 0; camDz = null; view.z = 0; view.y = 0; view.cam = null; return {}; }
      if (pending) { // a saved position: back on the same line, else on the saved layer
        const p = pending, l = p.line && by(p.line); pending = null;
        if (l && W.screenDir(l) !== 0 && x >= Math.min(l.from.x, l.to.x) - 0.01 && x <= Math.max(l.from.x, l.to.x) + 0.01) {
          line = l; walkT = false; heading = 1; ready = true; t = t0 = -1;
        } else layer = Number.isFinite(p.z) ? p.z : 0;
        if (Number.isFinite(p.cam)) camDz = p.cam;
      }
      if (!api.active()) { closeMenu(); entering = null; settle(); return {}; } // editing: everything holds
      let out = {};
      if (entering) { // walking from the pad onto the line's end
        const e = entering, d = e.x - x;
        if (Math.abs(d) <= 0.03 || Math.sign(d) !== e.dir) put(e.line, e.end, input, null, true);
        else if ((e.still = Math.abs(x - e.lastX) < 1e-4 ? e.still + dt : 0) > 0.4) { api.setX?.(e.x); put(e.line, e.end, input, null, true); } // blocked: a short slide
        else { e.lastX = x; settle(); return out; }
      }
      if (!line) {
        const auto = autoPads(x, !entering); // walking into an auto pad takes her onto its line, no button
        if (auto && !entering) joinFrom(auto, x, input);
        if (!line) { settle(); return out; }
      }
      if (walkT) t += heading * api.speed() * dt / Math.max(0.01, W.length(line)); // no x change: the line is walked by time
      else t = (x - line.from.x) / (line.to.x - line.from.x);
      if (latch && input !== latch) latch = 0;
      if (!ready && Math.abs(t - t0) > 0.03) ready = true;
      // Arrived at an end? (not the one she was put on, until she has moved off it)
      let endName = t <= 0 ? 'from' : (t >= 1 ? 'to' : null);
      const putEnd = t0 <= 0 ? 'from' : (t0 >= 1 ? 'to' : null);
      if (!ready && endName && endName === putEnd) {
        // Still on the end she was put on. Walking outward from an open end steps off onto that end's layer, once she
        // has let go of the direction she was holding when put on; otherwise she is held there until she has moved along.
        const open = line[endName === 'from' ? 'exitFrom' : 'exitTo'];
        if (!walkT && open && !latch && (endName === 'from' ? t < 0 : t > 1)) { stepOff(endName); return out; }
        if (!walkT) out.clampX = line[endName].x;
        endName = null;
      }
      if (endName) {
        t = endName === 'from' ? 0 : 1;
        const j = W.atJunction(all.lines, line, endName);
        if (j.kind === 'auto') { depthBefore = view.z; put(j.next.line, j.next.end); }
        else if (j.kind === 'choice') { showMenu(j.options); if (!walkT) out.clampX = line[endName].x; }
        else if (line[endName === 'from' ? 'exitFrom' : 'exitTo']) { stepOff(endName); return out; }
        else if (!walkT) out.clampX = line[endName].x;
      } else if (menu) closeMenu();
      const p = W.pointAt(line, t), e = joinEase();
      view.z = p.z + (join ? join.dz * (1 - e) : 0); view.y = 0;
      if (join && e >= 1) join = null;
      view.cam = line.camera === 'follow' ? { dz: view.z, dy: 0 } : (camDz !== null ? { dz: camDz, dy: 0 } : null);
      return out;
    }
    // Off an open end: she stays on that end's layer. A line the camera followed leaves the camera at that depth.
    function stepOff(endName) {
      const z = line[endName].z || 0;
      camDz = line.camera === 'follow' ? (Math.abs(z) > 1e-6 ? z : null) : camDz;
      leaveAt(z);
      settle();
      autoPads(api.x ? api.x() : 0, false); // she is standing in the end's auto pad: it waits until she has walked out of it
    }
    // While set the game walks her on its own: toward the line's end from a pad, along an auto line (±1 in x),
    // or in place (0 with `inPlace`) on a line straight back.
    function forced() {
      if (!api.active()) return null;
      if (entering) return { dir: entering.dir };
      if (!line) return null;
      if (walkT) return { dir: 0, inPlace: true };
      if (line.auto) return menu ? null : { dir: heading * (Math.sign(line.to.x - line.from.x) || 1) };
      return null;
    }
    // Her speed across the screen on a line, so that her speed along it stays the same: dx per metre of path (≤ 1).
    function speedScale() {
      if (!line || walkT || !api.active()) return 1;
      const s = W.slopeAt(line, Math.max(0, Math.min(1, t)));
      const k = Math.max(MIN_SPEED_SCALE, 1 / Math.sqrt(1 + s * s));
      return 1 + (k - 1) * joinEase(); // eased in after joining from a pad
    }
    // Action: a pad's label while standing on one on its layer (not on a line), else null.
    function actionLabel(x) {
      if (!api.active() || line || entering) return null;
      const p = padHere(x); return p ? p.label : null;
    }
    function act(x) {
      if (line || entering || !api.active()) return false;
      const p = padHere(x);
      return p ? joinFrom(p, x) : false;
    }
    // The extra turn (radians, added to a body's heading) that makes a 3D body follow the line she is on.
    function yaw(facing) {
      if (!line || !api.active()) return 0;
      if (walkT) { const dz = (W.pointAt(line, 1).z - W.pointAt(line, 0).z) * heading; return (dz >= 0 ? 1 : -1) * Math.PI / 2 - (facing >= 0 ? 0 : Math.PI); }
      return Math.atan(W.slopeAt(line, t)) * joinEase(); // turns onto the line gradually after joining from a pad
    }
    // Saved with her position (sidescroll.player.position.v1): her layer, the line she is on, the camera's layer offset.
    // Only what differs from the main layer, so a game without lines saves exactly what it did before.
    function saved() {
      const o = {}, z = depthNow();
      if (Math.abs(z) > 1e-6) o.z = Math.round(z * 1000) / 1000;
      if (line) o.line = line.id;
      if (camDz !== null) o.cam = Math.round(camDz * 1000) / 1000;
      return o;
    }
    function restore(s) { if (s && (Number.isFinite(s.z) || s.line || Number.isFinite(s.cam))) pending = { z: Number(s.z) || 0, line: s.line ? String(s.line) : null, cam: Number.isFinite(s.cam) ? s.cam : undefined }; }
    return { update, forced, yaw, speedScale, actionLabel, act, view, saved, restore, depth: depthNow,
      hasAny: () => data.lines.length > 0 || !!data.objects, onLine: () => line ? line.id : null, entering: () => !!entering,
      reload: () => { readStamp = null; load(); } };
  }
  const api = { create, clean, KEY };
  root.SideScrollWalkingLinesGame = Object.freeze(api);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
