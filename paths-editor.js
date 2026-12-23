/* paths-editor.js — the Paths tab of the game editor: walking lines and pads (collision stage 5).
 * Edits content key sidescroll.walking-lines.v1 (see walking-lines-game.js for the data) and saves it straight away,
 * then asks the game to reload it. window.SideScrollPathsEditor.draw(ctx) is the editor overlay (called by sidescroll.js
 * while the Paths scope is open); taps arrive as 'sidescroll:paths-tap' {x} (where the tap crosses the walking path).
 * Depth z: negative = away from the camera, positive = toward it. Height y = metres above the path at that x, never typed in:
 * each point sits on what she would stand on there (the terrain at that depth or a 3D object's collision floor, host.surfaceY),
 * filled in whenever a point moves. Points and handles are moved with the game's own transform pad (padTarget()). */
(() => {
  'use strict';
  const host = window.SideScrollPathsHost;
  const Game = window.SideScrollWalkingLinesGame;
  const root = document.getElementById('sidescroll-paths-panel');
  if (!host || !Game || !root) return;
  const KEY = Game.KEY;
  const W = window.SideScrollWalkingLines;
  const outline = l => W.outline(l);

  const Gaps = window.SideScrollLineGaps;
  let data = { lines: [], pads: [] };
  const view = { page: 'list', id: null, owner: '', pt: 0, handle: false }; // owner '' = the world's own lines; else an asset name (object lines, coordinates from each copy's floor point)
  let tapping = null; // {label, done(x)} while "Set by tap" waits for a tap on the scene

  const el = (tag, props = {}, ...children) => {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = value;
      else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
      else if (value === true) node.setAttribute(key, '');
      else if (value !== false && value !== null && value !== undefined) node.setAttribute(key, value);
    }
    for (const child of children.flat()) if (child !== null && child !== undefined && child !== false) node.append(child);
    return node;
  };
  const btn = (label, onclick, cls = '') => el('button', { type: 'button', class: cls, onclick }, label);
  const field = (label, ...controls) => el('div', { class: 'sidescroll-story-field' }, el('span', { class: 'sidescroll-seq-label' }, label), ...controls);
  const row = (...children) => el('div', { class: 'sidescroll-story-row' }, ...children);
  const help = text => el('p', { class: 'sidescroll-story-help', text });
  const r2 = v => Math.round(v * 100) / 100;
  const r3 = v => Math.round(v * 1000) / 1000;

  let stamp; // the saved text `data` was read from / written as: data is re-read only when it changes (so open pages keep editing the same objects)
  function load() {
    let text = null;
    try { text = localStorage.getItem(KEY); } catch (_) { /* none */ }
    if (text === stamp) return;
    stamp = text;
    try { data = Game.clean(text ? JSON.parse(text) : null); } catch (_) { data = { lines: [], pads: [] }; }
  }
  function save(rerender = true) {
    tidy();
    try { localStorage.setItem(KEY, JSON.stringify(data)); stamp = localStorage.getItem(KEY); } catch (_) { /* full */ }
    host.reload();
    if (rerender) render();
  }
  // The lines and pads being edited: the world's, or the open object's (made on first use, dropped again when empty).
  const bag = () => view.owner ? ((data.objects ||= {})[view.owner] ||= { lines: [], pads: [] }) : data;
  const tidy = () => { if (data.objects) { for (const k of Object.keys(data.objects)) if (!data.objects[k].lines.length && !data.objects[k].pads.length) delete data.objects[k]; if (!Object.keys(data.objects).length) delete data.objects; } };
  const lineById = id => bag().lines.find(l => l.id === id) || null;
  const padById = id => bag().pads.find(p => p.id === id) || null;
  const copiesOf = () => (host.nearbyAssets().find(a => a.asset === view.owner)?.copies) || [];
  // An absolute x → the editor's x: from the nearest copy's floor point for object lines.
  const nearestCopy = x => copiesOf().reduce((b, c) => (!b || Math.abs(c.x - x) < Math.abs(b.x - x) ? c : b), null);
  const toEdit = x => { const c = view.owner ? nearestCopy(x) : null; return c ? x - c.x : x; };
  const newId = prefix => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const lineName = l => l.name || `Line ${bag().lines.indexOf(l) + 1}`;
  const go = (page, id = null) => { view.page = page; view.id = id; view.pt = 0; view.handle = false; tapping = null; render(); };
  // ---- points sit on the walkable surface ----
  const copyAt = () => view.owner ? nearestCopy(host.playerX()) : null; // object lines: the copy being edited
  // An object's own lines are stored from the copy's floor point; the editor shows and takes them as places in the world
  // (beside the copy being edited), so its ends can be matched to the world's lines by number.
  const off = () => { const c = copyAt(); return { x: c ? c.x : 0, z: c ? c.z : 0 }; };
  // The world (x, z) of a point and what she would stand on there (world y, or null: nothing to stand on).
  function surfaceOf(p, fromY) {
    const c = copyAt(), x = p.x + (c ? c.x : 0), z = (p.z || 0) + (c ? c.z : 0);
    const from = Number.isFinite(fromY) ? fromY : host.groundY(x) + (p.y || 0);
    return { x, y: host.surfaceY(x, z, from) };
  }
  // Put a point on the surface under it (from about its old height, so it stays on the same floor). false = no ground there.
  function snap(p, fromY) {
    const s = surfaceOf(p, fromY);
    delete p.hy; // a handle's height follows its points
    if (s.y === null) return false;
    p.y = r3(s.y - host.groundY(s.x));
    return true;
  }
  const snapLine = l => { for (const p of anchorsOf(l)) snap(p); };

  function num(value, step, onchange) {
    const input = el('input', { type: 'number', step: String(step), value: String(r2(value)), inputmode: 'decimal', style: 'width:76px' });
    input.addEventListener('change', () => { const v = Number(input.value); if (Number.isFinite(v)) onchange(v); });
    return input;
  }
  // A number that can be negative: the iPhone's decimal keypad has no minus sign, so ± flips it.
  function signed(value, step, onchange) {
    return row(num(value, step, onchange), btn('±', () => onchange(-r2(value))));
  }
  function text(value, max, onchange, placeholder = '') {
    const input = el('input', { type: 'text', value, maxlength: String(max), placeholder, style: 'min-width:0;flex:1' });
    input.addEventListener('change', () => onchange(input.value.trim()));
    return input;
  }
  function check(label, on, onchange) {
    const input = el('input', { type: 'checkbox' });
    input.checked = !!on;
    input.addEventListener('change', () => onchange(input.checked));
    return el('label', { class: 'sidescroll-story-check' }, input, ' ', label);
  }
  function tapButton(label, done) {
    return btn(tapping && tapping.label === label ? 'Tap the scene…' : label, () => {
      tapping = tapping && tapping.label === label ? null : { label, done };
      render();
    }, tapping && tapping.label === label ? 'active' : '');
  }

  // ---- lines that no longer meet (line-gaps.js): an object with its own lines was moved in depth, the world's lines were not ----
  const gapsNow = () => { load(); return Gaps ? Gaps.find(data, host.placed()) : []; };
  const gapName = g => { const l = data.lines.find(q => q.id === g.line); return l.name || `Line ${data.lines.indexOf(l) + 1}`; };
  function joinGap(g) {
    const l = data.lines.find(q => q.id === g.line);
    if (!l) return;
    Gaps.move(l, g.end, g.to);
    for (const p of [l.from, ...(l.via || []), l.to]) { const y = host.surfaceY(p.x, p.z, host.groundY(p.x) + (p.y || 0)); if (y !== null && !l.route) p.y = r3(y - host.groundY(p.x)); }
    const start = host.shiftStart(g.z, g.to);
    save();
    notice(`${gapName(g)} joined again${start ? ' · Player Start moved with it' : ''}`, 3000);
  }
  // A line of text over the scene for a few seconds (the status line is rewritten every frame while editing).
  let noticeEl = null, noticeTimer = 0;
  function notice(message, ms, tap = null) {
    noticeEl?.remove(); clearTimeout(noticeTimer);
    const gone = () => { noticeEl?.remove(); noticeEl = null; };
    noticeEl = el('button', { type: 'button', 'data-paths-notice': true, onclick: e => { e.stopPropagation(); gone(); tap?.(); },
      style: 'position:fixed;right:max(16px,env(safe-area-inset-right));top:72px;z-index:1013;max-width:min(360px,46vw);padding:10px 14px;border-radius:12px;border:1px solid rgba(255,214,120,.7);background:rgba(20,24,44,.94);color:#ffe9b0;font:600 13px/1.35 system-ui;text-align:left' }, message);
    document.body.append(noticeEl);
    noticeTimer = setTimeout(gone, ms);
  }
  // The list is drawn again when a gap appears or goes while the tab is open (looked at twice a second, from draw).
  let gapSig = '', gapLook = 0;
  const sigOf = gaps => gaps.map(g => `${g.line}:${g.end}:${r2(g.to)}`).join('|');
  function watchGaps() {
    const now = performance.now();
    if (now - gapLook < 500 || view.page !== 'list' || root.contains(document.activeElement)) return;
    gapLook = now;
    if (sigOf(gapsNow()) !== gapSig) render();
  }
  function gapCards() {
    const gaps = gapsNow(); gapSig = sigOf(gaps);
    return gaps.map(g => el('div', { class: 'sidescroll-story-group', 'data-line-gap': g.line },
      el('strong', { text: `⚠ ${gapName(g)} doesn’t meet ${host.assetName(g.asset)}` }),
      row(btn('Join them again', () => joinGap(g), 'primary')),
      help(`${host.assetName(g.asset)} was moved, but this line stayed ${r2(Math.abs(g.gap))} m ${g.gap > 0 ? 'behind' : 'in front'}, so she walks past it. Joining moves this line’s ${g.end === 'to' ? 'end' : 'start'} to match (depth ${r2(g.z)} → ${r2(g.to)}), and the Player Start with it.`)));
  }
  // Called after an object with its own lines is moved: says so when that broke a join.
  let noteTimer = 0;
  function objectMoved(asset) {
    load();
    if (!data.objects?.[asset]) return;
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => { const g = gapsNow().find(q => q.asset === asset); if (g && !host.active()) notice(`⚠ ${gapName(g)} no longer meets ${host.assetName(asset)}. Tap to fix it in Paths`, 7000, () => document.getElementById('sidescroll-scope-paths')?.click()); }, 60);
  }

  // ---- pages ------------------------------------------------------------------------------
  function listPage() {
    const px = toEdit(host.playerX());
    const assets = host.nearbyAssets();
    const known = new Map(assets.map(a => [a.asset, a.label]));
    for (const k of Object.keys(data.objects || {})) if (!known.has(k)) known.set(k, k);
    const sel = el('select', {}, el('option', { value: '', text: 'The world (the flat path)', selected: !view.owner }),
      ...[...known].map(([k, label]) => el('option', { value: k, text: `${label}${data.objects?.[k] ? ' ●' : ''}`, selected: k === view.owner })));
    sel.addEventListener('change', () => { view.owner = sel.value; render(); });
    const out = [...gapCards(), field('Lines belong to', sel), view.owner ? help('Object lines are set up once and appear on every copy of this object, and move with it. x and depth are shown as places in the world, beside the copy nearest the player, so they match the world\'s lines. Stand near a copy to edit; 3D objects only.') : null, help('Lines take her between layers (depths): a path to a door, stairs, a road into the scene. She stays at the depth of the end she steps off. Pads are the places where Action walks her onto a line; a pad works on the layer of the line end it leads from.')];
    out.push(row(el('h4', { text: 'Lines' }), btn('+ Line here', () => {
      const l = { id: newId('wl'), name: '', label: '', from: { x: r2(px), y: 0, z: 0 }, to: { x: r2(px + 4), y: 0, z: -3 }, camera: 'fixed', auto: false, exitFrom: false, exitTo: false };
      snap(l.from, host.playerY()); snap(l.to, host.playerY());
      bag().lines.push(l); save(false); go('line', l.id);
    })));
    if (!bag().lines.length) out.push(help('No lines yet.'));
    for (const l of bag().lines) {
      const dir = W.screenDir(l);
      out.push(btn(`${lineName(l)} · ${l.route ? 'route' : dir === 0 ? 'toward / away from camera' : dir > 0 ? 'runs right' : 'runs left'}${l.auto ? ' · auto' : ''}`, () => go('line', l.id), 'sidescroll-story-listbtn'));
    }
    out.push(row(el('h4', { text: 'Pads' }), btn('+ Pad here', () => {
      if (!bag().lines.length) return;
      const l = bag().lines[0];
      const p = { id: newId('wp'), label: 'Go', x: r2(px), half: 0.8, line: l.id, end: 'from' };
      bag().pads.push(p); save(false); go('pad', p.id);
    })));
    if (!bag().lines.length) out.push(help('Add a line first, then a pad that leads onto it.'));
    else if (!bag().pads.length) out.push(help('No pads yet.'));
    for (const p of bag().pads) {
      const l = lineById(p.line);
      out.push(btn(`${p.auto ? '⇢ by itself' : p.label} · x ${r2(p.x + off().x)} → ${l ? lineName(l) : '?'}`, () => go('pad', p.id), 'sidescroll-story-listbtn'));
    }
    return out;
  }

  // ---- a line's points: Start, any points along it (Add point), End; each may carry a smooth Bezier handle ----
  const anchorsOf = l => [l.from, ...(l.via || []), l.to];
  const pointName = (l, i) => i === 0 ? 'Start' : i === anchorsOf(l).length - 1 ? 'End' : `Point ${i}`;
  const curved = l => W.hasCurve(l);
  const tidyLine = l => { if (l.via && !l.via.length) delete l.via; for (const p of anchorsOf(l)) for (const k of ['hx', 'hy', 'hz']) if (!p[k]) delete p[k]; };
  // The handle's sign: the End's handle is drawn (and moved) on its incoming side.
  const handleSign = (l, i) => i === anchorsOf(l).length - 1 ? -1 : 1;
  function smoothHandle(l, i) {
    const a = anchorsOf(l), p = a[i], prev = a[i - 1] || p, next = a[i + 1] || p, k = (i === 0 || i === a.length - 1) ? 1 / 3 : 1 / 6;
    const d = (i === 0 ? [p, next] : i === a.length - 1 ? [prev, p] : [prev, next]);
    p.hx = r2((d[1].x - d[0].x) * k); p.hz = r2(((d[1].z || 0) - (d[0].z || 0)) * k); delete p.hy;
  }
  function addPoint(l) {
    const a = W.anchors(l), n = a.length, s = Math.min(Math.max(view.pt, 0), n - 2); // the segment after the chosen point (the last one before End when End is chosen)
    const P = W.segment(a, s), m = k => r2((P[0][k] + 3 * P[1][k] + 3 * P[2][k] + P[3][k]) / 8);
    (l.via ||= []).splice(s, 0, { x: m('x'), y: m('y'), z: m('z') });
    view.pt = s + 1; view.handle = false;
    if (!l.route) snap(l.via[s]);
    smoothHandle(l, view.pt);
    save();
  }
  function removePoint(l) {
    if (view.pt <= 0 || view.pt >= anchorsOf(l).length - 1) return;
    l.via.splice(view.pt - 1, 1); tidyLine(l); view.pt = Math.max(0, view.pt - 1); view.handle = false; save();
  }
  function reverseLine(l) {
    const a = anchorsOf(l).reverse().map(p => { const q = { ...p }; for (const k of ['hx', 'hy', 'hz']) if (q[k]) q[k] = -q[k]; return q; });
    l.from = a[0]; l.to = a[a.length - 1]; l.via = a.slice(1, -1); tidyLine(l);
    [l.exitFrom, l.exitTo] = [l.exitTo, l.exitFrom];
    for (const p of bag().pads.filter(q => q.line === l.id)) p.end = p.end === 'from' ? 'to' : 'from';
    view.pt = anchorsOf(l).length - 1 - view.pt; save();
  }

  // The game's transform pad moves the chosen point (or its handle): sidescroll.js asks for this target while the Paths tab is open.
  // apply(mx, my, mode): metres across and up on the pad; X·Depth moves depth (up = further away), X·Y has no height to move.
  function padTarget() {
    if (root.hidden || view.page !== 'line') return null;
    load();
    const l = lineById(view.id), p = l && anchorsOf(l)[view.pt];
    if (!p) return null;
    const sign = view.handle ? handleSign(l, view.pt) : 1, name = pointName(l, view.pt);
    const g = k => r2(view.handle ? (p['h' + k] || 0) : (p[k] || 0) + off()[k]);
    return {
      readout: () => view.handle ? `${name} handle · x ${g('x')}  z ${g('z')}` : `${name} · x ${g('x')}  z ${g('z')}${surfaceOf(p).y === null ? '  · no ground' : ''}`,
      vText: mode => mode === 'xz' ? '↑ FURTHER · NEARER ↓' : l.route ? '↑ HIGHER · LOWER ↓' : 'HEIGHT FOLLOWS THE GROUND · USE X·DEPTH',
      groundText: view.handle ? 'STRAIGHTEN' : 'ON THE PATH',
      // (depth 0 in the world, whatever depth the object stands at)
      apply(mx, my, mode) {
        const kx = view.handle ? 'hx' : 'x', kz = view.handle ? 'hz' : 'z';
        if (mx) p[kx] = r3((p[kx] || 0) + mx * sign);
        if (my && mode === 'xz') p[kz] = r3((p[kz] || 0) - my * sign); // up on the pad = further away (smaller z)
        if (my && mode !== 'xz' && l.route && !view.handle) p.y = r3((p.y || 0) + my); // a route's height is its own
        if (!view.handle && !l.route) snap(p);
        save(false);
      },
      commit() { tidyLine(l); snapLine(l); save(); },
      ground() { // a point back onto the path's depth; a handle straightened
        if (view.handle) { delete p.hx; delete p.hy; delete p.hz; } else { p.z = r3(-off().z); snap(p); }
        tidyLine(l); save();
      }
    };
  }

  function pointControls(l) {
    const a = anchorsOf(l), p = a[view.pt] || a[0];
    if (!a[view.pt]) view.pt = 0;
    const set = (key, v) => { p[key] = v; if ((key === 'x' || key === 'z') && !l.route) snap(p); tidyLine(l); save(); };
    const pick = (i, handle) => { view.pt = i; view.handle = handle; render(); host.syncPad(); };
    const chooser = row(...a.map((_, i) => btn(pointName(l, i), () => pick(i, false), i === view.pt ? 'active' : '')));
    const name = pointName(l, view.pt), ground = surfaceOf(p), o = off();
    return el('div', { class: 'sidescroll-story-group' },
      el('strong', { text: 'Points' }), chooser,
      row(btn('+ Add point', () => addPoint(l)), btn('Delete point', () => removePoint(l), 'danger')),
      row(btn('Move the point', () => pick(view.pt, false), !view.handle ? 'active' : ''), btn('Move its handle', () => pick(view.pt, true), view.handle ? 'active' : ''),
        btn('✛ Transform pad', () => { host.movePad(!host.movePadOpen()); render(); }, host.movePadOpen() ? 'active' : '')),
      row(field('Across x', signed(p.x + o.x, 0.5, v => set('x', r3(v - o.x)))), field('Depth z', signed((p.z || 0) + o.z, 0.5, v => set('z', r3(v - o.z))))),
      l.route ? row(field('Height y', num(p.y || 0, 0.25, v => set('y', v))), btn('Drop this point to the floor', () => { snap(p); save(); }), btn('Drop all', () => { snapLine(l); save(); })) : null,
      l.route ? help('A route keeps the heights you set (they only draw the path and measure its length); she always stands on the floor under her. Drop points to the floor to lay it over stairs or a ramp.') : help(ground.y === null ? `No ground under ${name.toLowerCase()}: she would fall here.` : `Height: on what she stands on there (${r2(p.y || 0)} m above the path).`),
      row(field('Handle x', num(p.hx || 0, 0.25, v => set('hx', v))), field('z', num(p.hz || 0, 0.25, v => set('hz', v)))),
      row(btn('Smooth handle', () => { smoothHandle(l, view.pt); save(); }), btn('Straighten', () => { delete p.hx; delete p.hy; delete p.hz; save(); })),
      row(tapButton(`Set ${name.toLowerCase()} by tap`, x => { p.x = r2(toEdit(x)); snap(p); save(); }), btn('Here', () => { p.x = r2(toEdit(host.playerX())); snap(p, host.playerY()); save(); })));
  }

  function linePage() {
    const l = lineById(view.id);
    if (!l) return go('list');
    return [
      btn('‹ Back', () => go('list')),
      field('Name', text(l.name, 40, v => { l.name = v; save(false); }, lineName(l))),
      field('Menu text (when she can choose this way)', text(l.label, 40, v => { l.label = v; save(false); }, 'Up the stairs')),
      pointControls(l),
      help('A line takes her across and in depth; each end is a layer she can stay on. Height is never set: every point sits on what she stands on there (the ground at that depth, or a 3D object\'s floor — lay stairs over the stair pieces). Depth: negative away from the camera, positive toward it. Move points with the transform pad (X·Depth). Add points to bend the line; a handle (the dot on a yellow stalk) curves it, and 3D characters turn to follow it. A line must keep running one way across the screen.'),
      check('Camera follows its depth', l.camera === 'follow', v => { l.camera = v ? 'follow' : 'fixed'; save(false); }),
      check('Route: walks her end to end by itself, any shape (x, y and z free: a U-shaped stair)', !!l.route, v => { if (v) l.route = true; else delete l.route; save(); }),
      l.route ? field('Time to walk it (seconds; 0 = her walking speed)', num(l.seconds || 0, 1, v => { if (v > 0) l.seconds = Math.min(300, Math.max(0.5, v)); else delete l.seconds; save(false); })) : null,
      l.route ? null : check('Walks her along by itself (stairs)', l.auto, v => { l.auto = v; save(false); }),
      check('Open start: she can step off here and stays at its depth', l.exitFrom, v => { l.exitFrom = v; save(false); }),
      check('Open end: she can step off here and stays at its depth', l.exitTo, v => { l.exitTo = v; save(false); }),
      row(btn('Reverse', () => reverseLine(l)),
        btn('Add a pad at its start', () => {
          const p = { id: newId('wp'), label: l.label || 'Go', x: r2(l.from.x), half: 0.8, line: l.id, end: 'from' };
          bag().pads.push(p); save(false); go('pad', p.id);
        }),
        btn('Add a pad at its end', () => {
          const p = { id: newId('wp'), label: l.label || 'Go', x: r2(l.to.x), half: 0.8, line: l.id, end: 'to' };
          bag().pads.push(p); save(false); go('pad', p.id);
        }),
        btn('Delete line', () => {
          const n = bag().pads.filter(p => p.line === l.id).length;
          if (!window.confirm(`Delete ${lineName(l)}${n ? ` and its ${n} pad${n === 1 ? '' : 's'}` : ''}?`)) return;
          const b = bag(); b.lines = b.lines.filter(q => q !== l); b.pads = b.pads.filter(p => p.line !== l.id); save(false); go('list');
        }, 'danger'))
    ];
  }

  function padPage() {
    const p = padById(view.id);
    if (!p) return go('list');
    const sel = el('select', {}, ...bag().lines.map(l => el('option', { value: l.id, text: lineName(l), selected: l.id === p.line })));
    sel.addEventListener('change', () => { p.line = sel.value; save(); });
    const endSel = el('select', {}, el('option', { value: 'from', text: 'Start of the line', selected: p.end === 'from' }), el('option', { value: 'to', text: 'End of the line', selected: p.end === 'to' }));
    endSel.addEventListener('change', () => { p.end = endSel.value; save(); });
    return [
      btn('‹ Back', () => go('list')),
      check('Always set: takes her on by itself (no button)', !!p.auto, v => { if (v) p.auto = true; else delete p.auto; save(); }),
      p.auto ? help('Like a railway switch that is always set: walking into the line from this end (across the line end inside the pad) puts her on it — e.g. coming out of a house, she follows the garden path back to the road. Walking past the end the other way, or stepping off the line here, leaves her where she is.')
        : field('Action button says', text(p.label, 24, v => { p.label = v || 'Go'; save(false); }, 'Go in')),
      p.auto ? null : help('Like a railway switch: Action sets the route (the button shows ✓; press again, or walk out of the pad, to clear it). She keeps walking, and where she reaches the line end she is switched onto it. A wider pad lets her choose earlier.'),
      field('Puts her on', sel),
      field('At its', endSel),
      (() => { const l = lineById(p.line); return l ? help(`This pad is on the layer at depth ${r2((l[p.end].z || 0) + off().z)} m (where that end is): it only works while she is at that depth.`) : null; })(),
      row(field('Pad centre x', signed(p.x + off().x, 0.5, v => { p.x = r3(v - off().x); save(); })), field('Half width', num(p.half, 0.25, v => { p.half = Math.max(0.2, v); save(); }))),
      window.SideScrollLogicKit ? window.SideScrollLogicKit.conditionField(p.condition || null, c => { if (c) p.condition = c; else delete p.condition; save(); }, { title: 'Only if', flags: host.flags(), editing: true }) : null,
      row(tapButton('Set pad by tap', x => { p.x = r2(toEdit(x)); save(); }), btn('Here', () => { p.x = r2(toEdit(host.playerX())); save(); }),
        btn('At the line end', () => { const l = lineById(p.line); if (l) { p.x = r2(l[p.end].x); save(); } })),
      btn('Delete pad', () => { const b = bag(); b.pads = b.pads.filter(q => q !== p); save(false); go('list'); }, 'danger')
    ];
  }

  function render() {
    if (root.hidden) return;
    load();
    if (view.page === 'line' && !lineById(view.id)) { view.page = 'list'; }
    if (view.page === 'pad' && !padById(view.id)) { view.page = 'list'; }
    const body = view.page === 'line' ? linePage() : view.page === 'pad' ? padPage() : listPage();
    root.replaceChildren(el('h4', { text: 'Paths' }), ...[body].flat().filter(Boolean));
    host.syncPad?.(); // the transform pad follows the chosen point
  }

  window.addEventListener('sidescroll:paths-tap', e => {
    if (!tapping) return;
    const t = tapping; tapping = null;
    t.done(e.detail.x);
  });
  new MutationObserver(() => { if (root.hidden) tapping = null; else render(); }).observe(root, { attributes: true, attributeFilter: ['hidden'] });

  // ---- overlay ----------------------------------------------------------------------------
  function draw(ctx) {
    if (!host.active()) return;
    load();
    watchGaps();
    ctx.save();
    ctx.font = '800 10px -apple-system, BlinkMacSystemFont, sans-serif';
    const tag = (txt, x, y, colour) => {
      const tw = ctx.measureText(txt).width + 12;
      ctx.fillStyle = 'rgba(20,24,44,.86)'; ctx.fillRect(x - tw / 2, y - 18, tw, 17);
      ctx.fillStyle = colour; ctx.fillText(txt, x - tw / 2 + 6, y - 6);
    };
    const at = p => host.project(p.x, host.groundY(p.x) + (p.y || 0), p.z || 0);
    const drawSet = (set, dx, dz, dim, openOwner) => {
      const shift = p => ({ x: p.x + dx, y: p.y, z: (p.z || 0) + dz });
      ctx.globalAlpha = dim ? 0.55 : 1;
      for (const l of set.lines) {
        const a = at(shift(l.from)), b = at(shift(l.to));
        if (!a || !b) continue;
        const open = openOwner && view.page === 'line' && view.id === l.id;
        ctx.strokeStyle = open ? '#ffd166' : 'rgba(255,214,120,.75)'; ctx.lineWidth = open ? 4 : 2.5; ctx.setLineDash(l.auto || l.route ? [8, 6] : []);
        ctx.beginPath();
        outline(l).forEach((p, i) => { const q = at(shift(p)); if (!q) return; if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); });
        ctx.stroke();
        ctx.setLineDash([]);
        const anchors = [l.from, ...(l.via || []), l.to];
        anchors.forEach((p, i) => {
          const q = at(shift(p)); if (!q) return;
          const chosen = open && i === view.pt;
          if (open && (p.hx || p.hy || p.hz || chosen)) { // the handle: a stalk and a dot
            const sign = i === anchors.length - 1 ? -1 : 1;
            const h = at(shift({ x: p.x + sign * (p.hx || 0), y: (p.y || 0) + sign * (p.hy || 0), z: (p.z || 0) + sign * (p.hz || 0) }));
            if (h) {
              ctx.strokeStyle = chosen && view.handle ? '#ffffff' : 'rgba(255,214,120,.8)'; ctx.lineWidth = 1.5;
              ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(h.x, h.y); ctx.stroke();
              ctx.fillStyle = chosen && view.handle ? '#ffffff' : '#ffd166'; ctx.beginPath(); ctx.arc(h.x, h.y, chosen && view.handle ? 6 : 4, 0, Math.PI * 2); ctx.fill();
            }
          }
          ctx.fillStyle = i === 0 ? '#9ff0c8' : i === anchors.length - 1 ? '#ff9f9f' : '#ffd166';
          ctx.beginPath(); ctx.arc(q.x, q.y, chosen && !view.handle ? 8 : 6, 0, Math.PI * 2); ctx.fill();
          if (chosen && !view.handle) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke(); }
          if (open && host.surfaceY(p.x + dx, (p.z || 0) + dz, host.groundY(p.x + dx) + (p.y || 0)) === null) tag('no ground', q.x, q.y - 10, '#ff9f9f');
        });
        const mp = outline(l), mi = mp[Math.floor(mp.length / 2)], mj = mp[Math.min(mp.length - 1, Math.floor(mp.length / 2) + 1)];
        const m1 = at(shift(mi)), m2 = at(shift(mj));
        const mx = m1 ? m1.x : (a.x + b.x) / 2, my = m1 ? m1.y : (a.y + b.y) / 2, ang = m1 && m2 ? Math.atan2(m2.y - m1.y, m2.x - m1.x) : Math.atan2(b.y - a.y, b.x - a.x);
        ctx.fillStyle = '#ffd166'; ctx.beginPath();
        ctx.moveTo(mx + Math.cos(ang) * 8, my + Math.sin(ang) * 8);
        ctx.lineTo(mx + Math.cos(ang + 2.5) * 8, my + Math.sin(ang + 2.5) * 8);
        ctx.lineTo(mx + Math.cos(ang - 2.5) * 8, my + Math.sin(ang - 2.5) * 8); ctx.fill();
        tag(set.lines.indexOf(l) >= 0 && l.name ? l.name : `Line ${set.lines.indexOf(l) + 1}`, mx, my - 4, '#ffe9b0');
      }
      for (const p of set.pads) {
        const x = p.x + dx, pl = set.lines.find(q => q.id === p.line), pz = (pl ? (pl[p.end].z || 0) : 0) + dz; // drawn on its layer
        const gy = px => { const y = host.surfaceY(px, pz, host.groundY(px) + (pl ? (pl[p.end].y || 0) : 0)); return y === null ? host.groundY(px) : y; };
        const a = host.project(x - p.half, gy(x - p.half), pz), b = host.project(x + p.half, gy(x + p.half), pz);
        if (!a || !b) continue;
        const open = openOwner && view.page === 'pad' && view.id === p.id;
        ctx.strokeStyle = open ? '#9ff0c8' : 'rgba(159,240,200,.8)'; ctx.lineWidth = open ? 6 : 4;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        tag(p.auto ? '⇢ by itself' : `▣ ${p.label}`, (a.x + b.x) / 2, a.y - 4, '#d9ffec');
      }
      ctx.globalAlpha = 1;
    };
    drawSet(data, 0, 0, !!view.owner, !view.owner);
    for (const a of host.nearbyAssets()) { // object lines, on every copy
      const set = data.objects?.[a.asset];
      if (set) for (const c of a.copies) drawSet(set, c.x, c.z, !!view.owner && view.owner !== a.asset, view.owner === a.asset);
    }
    if (tapping) tag('Tap where it goes', ctx.canvas.width / 2 / (window.devicePixelRatio || 1), 40, '#ffd166');
    ctx.restore();
  }
  window.SideScrollPathsEditor = Object.freeze({ draw, padTarget, objectMoved });
  render();
})();
