/* paths-editor.js — the Paths tab of the game editor: walking lines and pads (collision stage 5).
 * Edits content key sidescroll.walking-lines.v1 (see walking-lines-game.js for the data) and saves it straight away,
 * then asks the game to reload it. window.SideScrollPathsEditor.draw(ctx) is the editor overlay (called by sidescroll.js
 * while the Paths scope is open); taps arrive as 'sidescroll:paths-tap' {x} (where the tap crosses the walking path).
 * Depth z: negative = away from the camera, positive = toward it. Height y = metres above the path at that x. */
(() => {
  'use strict';
  const host = window.SideScrollPathsHost;
  const Game = window.SideScrollWalkingLinesGame;
  const root = document.getElementById('sidescroll-paths-panel');
  if (!host || !Game || !root) return;
  const KEY = Game.KEY;
  const W = window.SideScrollWalkingLines;
  const outline = l => W.outline(l);

  let data = { lines: [], pads: [] };
  const view = { page: 'list', id: null, owner: '', pt: 0, handle: false, padMode: 'xy', fine: false }; // owner '' = the world's own lines; else an asset name (object lines, coordinates from each copy's floor point)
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

  function num(value, step, onchange) {
    const input = el('input', { type: 'number', step: String(step), value: String(r2(value)), inputmode: 'decimal', style: 'width:76px' });
    input.addEventListener('change', () => { const v = Number(input.value); if (Number.isFinite(v)) onchange(v); });
    return input;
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

  // ---- pages ------------------------------------------------------------------------------
  function listPage() {
    const px = toEdit(host.playerX());
    const assets = host.nearbyAssets();
    const known = new Map(assets.map(a => [a.asset, a.label]));
    for (const k of Object.keys(data.objects || {})) if (!known.has(k)) known.set(k, k);
    const sel = el('select', {}, el('option', { value: '', text: 'The world (the flat path)', selected: !view.owner }),
      ...[...known].map(([k, label]) => el('option', { value: k, text: `${label}${data.objects?.[k] ? ' ●' : ''}`, selected: k === view.owner })));
    sel.addEventListener('change', () => { view.owner = sel.value; render(); });
    const out = [field('Lines belong to', sel), view.owner ? help('Object lines are set up once and appear on every copy of this object: x and depth are from the copy\'s floor point, height is above it. Stand near a copy to edit; 3D objects only.') : null, help('Lines are routes she walks off the flat path (a path to a door, stairs, a road into the scene). Pads are the places on the path where Action puts her on one.')];
    out.push(row(el('h4', { text: 'Lines' }), btn('+ Line here', () => {
      const l = { id: newId('wl'), name: '', label: '', from: { x: r2(px), y: 0, z: 0 }, to: { x: r2(px + 4), y: 0, z: -3 }, camera: 'fixed', auto: false, exitFrom: false, exitTo: false };
      bag().lines.push(l); save(false); go('line', l.id);
    })));
    if (!bag().lines.length) out.push(help('No lines yet.'));
    for (const l of bag().lines) {
      const dir = W.screenDir(l);
      out.push(btn(`${lineName(l)} · ${dir === 0 ? 'toward / away from camera' : dir > 0 ? 'runs right' : 'runs left'}${l.auto ? ' · auto' : ''}`, () => go('line', l.id), 'sidescroll-story-listbtn'));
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
      out.push(btn(`${p.label} · x ${r2(p.x)} → ${l ? lineName(l) : '?'}`, () => go('pad', p.id), 'sidescroll-story-listbtn'));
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
    p.hx = r2((d[1].x - d[0].x) * k); p.hy = r2(((d[1].y || 0) - (d[0].y || 0)) * k); p.hz = r2(((d[1].z || 0) - (d[0].z || 0)) * k);
  }
  function addPoint(l) {
    const a = W.anchors(l), n = a.length, s = Math.min(Math.max(view.pt, 0), n - 2); // the segment after the chosen point (the last one before End when End is chosen)
    const P = W.segment(a, s), m = k => r2((P[0][k] + 3 * P[1][k] + 3 * P[2][k] + P[3][k]) / 8);
    (l.via ||= []).splice(s, 0, { x: m('x'), y: m('y'), z: m('z') });
    view.pt = s + 1; view.handle = false;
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

  // The move pad: drag to nudge the chosen point (or its handle) by small relative steps, like the game's transform pad.
  function movePad(l) {
    const M_PER_PX = 0.02, FINE_M_PER_PX = 0.004;
    const target = () => { const p = anchorsOf(l)[view.pt]; return p ? { p, sign: view.handle ? handleSign(l, view.pt) : 1 } : null; };
    const readout = el('span', { class: 'sidescroll-move-pad-readout' });
    const sync = () => {
      const t = target(); if (!t) return;
      const g = k => r2(view.handle ? (t.p['h' + k] || 0) : (t.p[k] || 0));
      readout.textContent = `${view.handle ? 'handle ' : ''}x ${g('x')}  y ${g('y')}  z ${g('z')}`;
    };
    const surface = el('div', { class: 'sidescroll-move-pad-surface', style: 'position:relative;height:120px;border-radius:11px;border:1px dashed rgba(141,223,210,.55);touch-action:none;background:rgba(255,255,255,.04);margin:6px 0' },
      el('span', { class: 'sidescroll-move-pad-axis', style: 'position:absolute;right:8px;bottom:4px;font:800 9px sans-serif;color:#8ddfd2;pointer-events:none', text: 'X' }),
      el('span', { class: 'sidescroll-move-pad-axis', style: 'position:absolute;left:8px;top:4px;font:800 9px sans-serif;color:#8ddfd2;pointer-events:none', text: view.padMode === 'xy' ? 'Y' : 'DEPTH' }),
      readout);
    readout.style.cssText = 'position:absolute;left:0;right:0;top:50%;transform:translateY(-50%);text-align:center;font:700 11px sans-serif;color:#d9ffec;pointer-events:none';
    let drag = null, frame = 0;
    const apply = () => {
      frame = 0;
      const t = target(); if (!drag || !t) return;
      const k = view.fine ? FINE_M_PER_PX : M_PER_PX, dx = drag.dx * k, dy = drag.dy * k; drag.dx = drag.dy = 0;
      const key = n => view.handle ? 'h' + n : n;
      t.p[key('x')] = r3(((t.p[key('x')]) || 0) + dx * t.sign);
      if (view.padMode === 'xy') t.p[key('y')] = r3(((t.p[key('y')]) || 0) - dy * t.sign); // up on the pad = higher
      else t.p[key('z')] = r3(((t.p[key('z')]) || 0) + dy * t.sign); // up on the pad = further away (smaller z)
      drag.moved = true;
      save(false); sync();
    };
    surface.addEventListener('pointerdown', e => {
      e.preventDefault(); try { surface.setPointerCapture(e.pointerId); } catch (_) { /* fine */ }
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0, moved: false };
    });
    surface.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      drag.dx += e.clientX - drag.x; drag.dy += e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
      if (!frame) frame = requestAnimationFrame(apply);
    });
    const end = e => {
      if (!drag || (e && e.pointerId !== drag.id)) return;
      if (frame) { cancelAnimationFrame(frame); apply(); }
      const moved = drag.moved; drag = null;
      if (moved) { tidyLine(l); save(); }
    };
    surface.addEventListener('pointerup', end); surface.addEventListener('pointercancel', end);
    sync();
    const modeBtn = (id, label) => btn(label, () => { view.padMode = id; render(); }, view.padMode === id ? 'active' : '');
    return el('div', { class: 'sidescroll-story-group' },
      row(modeBtn('xy', 'X · Y'), modeBtn('xz', 'X · Depth'), btn('Fine', () => { view.fine = !view.fine; render(); }, view.fine ? 'active' : '')),
      surface);
  }

  function pointControls(l) {
    const a = anchorsOf(l), p = a[view.pt] || a[0];
    if (!a[view.pt]) view.pt = 0;
    const set = (key, v) => { p[key] = v; tidyLine(l); save(); };
    const chooser = row(...a.map((_, i) => btn(pointName(l, i), () => { view.pt = i; view.handle = false; render(); }, i === view.pt ? 'active' : '')));
    const name = pointName(l, view.pt);
    return el('div', { class: 'sidescroll-story-group' },
      el('strong', { text: 'Points' }), chooser,
      row(btn('+ Add point', () => addPoint(l)), btn('Delete point', () => removePoint(l), 'danger')),
      row(btn('Move the point', () => { view.handle = false; render(); }, !view.handle ? 'active' : ''), btn('Move its handle', () => { view.handle = true; render(); }, view.handle ? 'active' : '')),
      movePad(l),
      row(field('Across x', num(p.x, 0.5, v => set('x', v))), field('Height y', num(p.y, 0.25, v => set('y', v))), field('Depth z', num(p.z, 0.5, v => set('z', v)))),
      row(field('Handle x', num(p.hx || 0, 0.25, v => set('hx', v))), field('y', num(p.hy || 0, 0.25, v => set('hy', v))), field('z', num(p.hz || 0, 0.25, v => set('hz', v)))),
      row(btn('Smooth handle', () => { smoothHandle(l, view.pt); save(); }), btn('Straighten', () => { delete p.hx; delete p.hy; delete p.hz; save(); })),
      row(tapButton(`Set ${name.toLowerCase()} by tap`, x => { p.x = r2(toEdit(x)); save(); }), btn('Here', () => { p.x = r2(toEdit(host.playerX())); save(); })));
  }

  function linePage() {
    const l = lineById(view.id);
    if (!l) return go('list');
    return [
      btn('‹ Back', () => go('list')),
      field('Name', text(l.name, 40, v => { l.name = v; save(false); }, lineName(l))),
      field('Menu text (when she can choose this way)', text(l.label, 40, v => { l.label = v; save(false); }, 'Up the stairs')),
      pointControls(l),
      help('Height is metres above the path (stairs: start 0, end 3). Depth: negative away from the camera, positive toward it. Add points to bend the line; a handle (the dot on a yellow stalk) curves it, and 3D characters turn to follow it. A line must keep running one way across the screen.'),
      check('Camera follows its depth', l.camera === 'follow', v => { l.camera = v ? 'follow' : 'fixed'; save(false); }),
      check('Walks her along by itself (stairs)', l.auto, v => { l.auto = v; save(false); }),
      check('Open start: she steps off onto the path', l.exitFrom, v => { l.exitFrom = v; save(false); }),
      check('Open end: she steps off onto the path', l.exitTo, v => { l.exitTo = v; save(false); }),
      (l.exitFrom || l.exitTo) ? check('After stepping off, stay at its depth (a road behind the path)', l.exitStay, v => { if (v) l.exitStay = true; else delete l.exitStay; save(false); }) : null,
      row(btn('Reverse', () => reverseLine(l)),
        btn('Add a pad at its start', () => {
          const p = { id: newId('wp'), label: l.label || 'Go', x: r2(l.from.x), half: 0.8, line: l.id, end: 'from' };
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
      field('Action button says', text(p.label, 24, v => { p.label = v || 'Go'; save(false); }, 'Go in')),
      field('Puts her on', sel),
      field('At its', endSel),
      row(field('Pad centre x', num(p.x, 0.5, v => { p.x = v; save(); })), field('Half width', num(p.half, 0.25, v => { p.half = Math.max(0.2, v); save(); }))),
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
        ctx.strokeStyle = open ? '#ffd166' : 'rgba(255,214,120,.75)'; ctx.lineWidth = open ? 4 : 2.5; ctx.setLineDash(l.auto ? [8, 6] : []);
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
        const x = p.x + dx;
        const a = host.project(x - p.half, host.groundY(x - p.half), dz), b = host.project(x + p.half, host.groundY(x + p.half), dz);
        if (!a || !b) continue;
        const open = openOwner && view.page === 'pad' && view.id === p.id;
        ctx.strokeStyle = open ? '#9ff0c8' : 'rgba(159,240,200,.8)'; ctx.lineWidth = open ? 6 : 4;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        tag(`▣ ${p.label}`, (a.x + b.x) / 2, a.y - 4, '#d9ffec');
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
  window.SideScrollPathsEditor = Object.freeze({ draw });
  render();
})();
