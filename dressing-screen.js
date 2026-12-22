/* SideScroll dressing screen (window.SideScrollDressing, play only): the player changes a 3D character's clothes
 * (wardrobe.js). A story line's *Open dressing* action opens it (logic-core ACTIONS.dress).
 *
 * The scene stays live: the camera moves in on her, she turns to face it, and each tap swaps at once. One line per wardrobe
 * row, head to feet: a picture of what is on, ‹ › either side of her for the next thing, and the colours of the one she
 * wears. Rows with nothing to choose between are left out.
 *
 * What she wears is kept per character in progress (KEY, player mode only: testing in the editor is for the session), only
 * for the rows the player has touched, so the author's starting outfit still decides the rest.
 *
 *   create({bodies(), playerId(), geometry(id), save (true = keep in KEY), pulse sound…}) →
 *     restore(bodies)          puts saved clothes on when the 3D bodies start
 *     open({rows, onDone}) → true when there is something to choose
 *     close(), isOpen()
 *     look() → null | {toward, scale}   how she is drawn while it is open
 *     frame(eye, target, {projection, body, top}, now)  moves the view (in and out), called every frame
 *     clear()                  forgets every choice (Reset all) */
(() => {
  'use strict';
  const KEY = 'sidescroll.player.outfit.v1';
  const W = window.SideScrollWardrobe, S = window.SideScrollShapes3D, GL = window.SideScrollShapes3DGL;
  if (!W || !S || !GL) return;
  const IN_SECONDS = 0.7, TOWARD = 76, THUMB = 112;
  const ease = k => k * k * (3 - 2 * k);

  function readSaved() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
      return raw && typeof raw.characters === 'object' && raw.characters ? raw.characters : {};
    } catch (_) { return {}; }
  }
  // The rows worth showing: those asked for (none named = all) with at least two things to choose between.
  function rowsFor(w, wanted = []) {
    return (w?.rows || []).filter(r => (!wanted.length || wanted.includes(r.id)) && W.options(w, r.id).length > 1);
  }
  // A new outfit at random: another choice in every row that has one.
  function shuffle(w, worn, rows, random = Math.random) {
    const out = { ...W.resolve(w, worn) };
    for (const r of rows) {
      const others = W.options(w, r.id).filter(o => !W.same(o, out[r.id]));
      if (others.length) out[r.id] = others[Math.floor(random() * others.length) % others.length];
    }
    return out;
  }

  function create(host) {
    let choices = host.save ? readSaved() : {}; // character id → the rows the player has chosen
    let state = null;   // {id, rows, onDone, els, liked}
    let view = null;    // {from, t0, on}: how far in the camera is
    let popAt = -1e9, root = null;
    const wardrobe = id => host.bodies()?.bodyOf(id)?.wardrobe || null;

    function keep(id, rows) {
      choices[id] = { ...(choices[id] || {}), ...rows };
      host.bodies()?.wear(id, choices[id]);
      if (host.save) try { localStorage.setItem(KEY, JSON.stringify({ characters: choices })); } catch (_) {}
    }
    function restore(bodies) { for (const [id, worn] of Object.entries(choices)) bodies.wear(id, worn); }
    function clear() {
      for (const id of Object.keys(choices)) host.bodies()?.wear(id, null);
      choices = {};
      if (host.save) try { localStorage.removeItem(KEY); } catch (_) {}
      if (state) paint();
    }

    // ---- Pictures of the clothes: drawn once each on a small canvas of their own ----------------------------------
    let studio = null; // {canvas, gl, renderer}
    const pictures = new Map();
    function openStudio() {
      if (studio) return studio;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = THUMB;
      const gl = canvas.getContext('webgl', { premultipliedAlpha: false, preserveDrawingBuffer: true, antialias: true });
      if (!gl) return null;
      return (studio = { canvas, gl, renderer: GL.create(gl, { onTextureLoad: () => { pictures.clear(); if (state) paint(); } }) });
    }
    function closeStudio() { studio?.gl.getExtension('WEBGL_lose_context')?.loseContext(); studio = null; }
    function picture(id, item, colour) {
      const key = `${id}|${item.id}|${item.colours[colour]}`;
      if (pictures.has(key)) return pictures.get(key);
      const body = host.bodies()?.bodyOf(id), s = openStudio();
      if (!s || !body) return '';
      const parts = item.parts.map(p => ({ ...p, colour: p.fixed ? p.colour : W.tint(p.colour, item.colours[colour]) }));
      const items = S.pose({ ...body, parts }, host.geometry(id), true);
      if (!items.length) return ''; // its model is still loading: asked again on the next frame
      const world = S.worldMatrix(0, 0, 0, 1, S.headingFor(1, 58)), lo = [1e9, 1e9], hi = [-1e9, -1e9];
      for (const it of items) {
        const m = S.M.mul(world, it.matrix), p = it.mesh.positions;
        for (let i = 0; i < p.length; i += 3) { const q = S.M.point(m, p.subarray(i, i + 3)); for (let c = 0; c < 2; c++) { lo[c] = Math.min(lo[c], q[c]); hi[c] = Math.max(hi[c], q[c]); } }
      }
      const scale = THUMB * 0.88 / Math.max(hi[0] - lo[0], hi[1] - lo[1], 0.01), { gl } = s;
      gl.viewport(0, 0, THUMB, THUMB);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND);
      const cam = GL.orthoView(THUMB, THUMB, { cx: THUMB / 2 - (lo[0] + hi[0]) / 2 * scale, groundY: THUMB / 2 + (lo[1] + hi[1]) / 2 * scale, scale });
      s.renderer.draw(items, world, { view: cam.view, projection: cam.projection, light: [1, 1, 1], fogAmount: 0 }, { shade: body.shade, opacity: 1 });
      const url = s.canvas.toDataURL();
      pictures.set(key, url);
      return url;
    }

    // ---- The screen -----------------------------------------------------------------------------------------------
    const el = (tag, cls, attrs = {}, ...kids) => { const n = document.createElement(tag); n.className = cls; for (const [k, v] of Object.entries(attrs)) k === 'text' ? (n.textContent = v) : n.setAttribute(k, v); n.append(...kids); return n; };
    // A press acts at once (no wait for the finger to lift), so quick tapping keeps up.
    function press(node, fn) {
      node.addEventListener('pointerdown', ev => { ev.preventDefault(); ev.stopPropagation(); fn(); });
      node.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); ev.stopPropagation(); fn(); } });
      return node;
    }
    const button = (cls, label, text, fn) => press(el('button', `ssd-btn ${cls}`, { type: 'button', 'aria-label': label, text }), fn);
    const worn = () => W.resolve(wardrobe(state.id), choices[state.id]);
    function changed(rows) { keep(state.id, rows); popAt = host.now(); host.sound?.('swap'); paint(); }
    function turn(row, dir) {
      const next = W.stepItem(wardrobe(state.id), worn(), row, dir, state.liked);
      changed({ [row]: next });
    }
    function build() {
      root = el('div', 'ssd', { role: 'dialog', 'aria-label': 'Get dressed' });
      root.addEventListener('pointerdown', ev => { ev.preventDefault(); ev.stopPropagation(); });
      root.addEventListener('contextmenu', ev => ev.preventDefault());
      const list = el('div', 'ssd-rows');
      list.style.setProperty('--ssd-n', state.rows.length);
      if (state.rows.length > 3) list.classList.add('many');
      state.els = {};
      for (const r of state.rows) {
        const pic = press(el('button', 'ssd-pic', { type: 'button', 'aria-label': r.name }, el('i', '')), () => turn(r.id, 1)), swatches = el('div', 'ssd-colours');
        list.append(el('div', 'ssd-row', { 'data-row': r.id }, pic, button('ssd-arrow', `Previous ${r.name}`, '‹', () => turn(r.id, -1)), el('span', 'ssd-gap'),
          button('ssd-arrow', `Next ${r.name}`, '›', () => turn(r.id, 1)), swatches));
        state.els[r.id] = { pic, swatches, shown: '', colours: '' };
      }
      root.append(list);
      if (state.rows.length > 1) root.append(button('ssd-dice', 'Surprise me', '🎲', () => { const all = shuffle(wardrobe(state.id), choices[state.id], state.rows); changed(Object.fromEntries(state.rows.map(r => [r.id, all[r.id]]))); }));
      root.append(button('ssd-done', 'Done', '✓', () => finish()));
      document.body.append(root);
      document.body.classList.add('sidescroll-dressing');
    }
    function paint() {
      const w = wardrobe(state.id);
      if (!w) return;
      const now = worn();
      state.waiting = false;
      for (const r of state.rows) {
        const e = state.els[r.id], v = now[r.id], item = v && w.items.find(i => i.id === v.item);
        if (item) state.liked[item.id] = v.colour;
        // Nothing on: a faint picture of what goes there, so the row still says what it is.
        const shownItem = item || w.items.find(i => i.row === r.id), url = picture(state.id, shownItem, item ? v.colour : 0);
        if (!url) state.waiting = true;
        const shown = `${item ? item.id : ''}|${url}`;
        if (shown !== e.shown) {
          e.shown = shown;
          e.pic.firstChild.style.backgroundImage = url ? `url(${url})` : '';
          e.pic.classList.toggle('empty', !item);
          e.pic.setAttribute('aria-label', item ? `${r.name}: ${item.name}` : `${r.name}: nothing`);
        }
        const colours = item && item.colours.length > 1 ? `${item.id}|${v.colour}|${item.colours}` : '';
        if (colours !== e.colours) {
          e.colours = colours;
          e.swatches.replaceChildren(...(colours ? item.colours.map((c, i) => {
            const b = button('ssd-colour', `Colour ${i + 1}`, '', () => changed({ [r.id]: { item: item.id, colour: i } }));
            b.style.background = c; b.setAttribute('aria-pressed', String(i === v.colour));
            return b;
          }) : []));
        }
      }
    }
    function open({ rows = [], onDone } = {}) {
      if (state) return false;
      const id = host.playerId(), w = wardrobe(id), show = rowsFor(w, rows);
      if (!show.length) return false;
      W.preload(host.bodies().bodyOf(id));
      state = { id, rows: show, onDone, els: null, liked: {} };
      build(); paint();
      view = { from: amount(host.now()), t0: host.now(), on: 1 };
      return true;
    }
    function close() {
      if (!state) return;
      state = null;
      root?.remove(); root = null;
      document.body.classList.remove('sidescroll-dressing');
      view = { from: amount(host.now()), t0: host.now(), on: 0 };
      pictures.clear(); closeStudio();
    }
    function finish() { if (!state) return; const done = state.onDone; host.sound?.('done'); close(); done?.(); }

    // ---- The view ---------------------------------------------------------------------------------------------------
    function amount(now) {
      if (!view) return 0;
      const k = Math.min(1, Math.max(0, (now - view.t0) / 1000 / IN_SECONDS));
      return view.from + (view.on - view.from) * ease(k);
    }
    function look() {
      if (!state) return null;
      const k = (host.now() - popAt) / 260;
      return { toward: TOWARD, scale: k >= 0 && k < 1 ? 1 + 0.05 * Math.sin(k * Math.PI) : 1 };
    }
    // eye / target are changed in place: towards a view with her in the middle, whole, with room for a tall hat.
    function frame(eye, target, { projection, body, top }) {
      const now = host.now(), a = amount(now);
      if (state?.waiting) paint();
      if (a <= 0) { if (!state) view = null; return; }
      const height = Math.max(0.2, top * body.scale), y = body.y + height * 0.58, away = height * 1.5 / 2 * projection[5];
      const to = [[body.x, y, body.z + away], [body.x, y, body.z]];
      for (let c = 0; c < 3; c++) { eye[c] += (to[0][c] - eye[c]) * a; target[c] += (to[1][c] - target[c]) * a; }
    }
    window.addEventListener('keydown', ev => { if (state && ev.key === 'Escape') { ev.preventDefault(); ev.stopImmediatePropagation(); finish(); } }, true);
    return { restore, open, close, finish, isOpen: () => !!state, look, frame, clear, wearing: id => W.resolve(wardrobe(id), choices[id]) };
  }

  // Short soft notes for a swap and for Done, on the game's own audio engine (silent while it isn't running).
  function sound(kind) {
    const ctx = window.SideScrollAudio?.context?.();
    if (!ctx || ctx.state !== 'running') return;
    const notes = kind === 'done' ? [[523, 0], [659, .08], [784, .16]] : [[440 + Math.random() * 160, 0]];
    for (const [hz, at] of notes) {
      const t = ctx.currentTime + at, osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = 'triangle'; osc.frequency.setValueAtTime(hz, t); osc.frequency.exponentialRampToValueAtTime(hz * 1.35, t + 0.07);
      gain.gain.setValueAtTime(0.0001, t); gain.gain.exponentialRampToValueAtTime(0.13, t + 0.012); gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
      osc.connect(gain).connect(ctx.destination); osc.start(t); osc.stop(t + 0.2);
    }
  }

  const css = document.createElement('style');
  css.textContent = `
.ssd{position:fixed;inset:0;z-index:1016;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;
  padding:max(8px,env(safe-area-inset-top)) env(safe-area-inset-right) max(8px,env(safe-area-inset-bottom)) env(safe-area-inset-left);animation:ssd-in .35s ease both}
@keyframes ssd-in{from{opacity:0}}
.ssd-rows{height:100%;display:flex;flex-direction:column;justify-content:space-evenly;--ssd-h:min(68px,calc((100vh - 24px) / var(--ssd-n) - 5px))}
.ssd-row{display:grid;grid-template-columns:1fr auto min(40vw,290px) auto 1fr;align-items:center;height:var(--ssd-h)}
.ssd button{appearance:none;-webkit-appearance:none;margin:0;padding:0;font:800 34px/1 ui-rounded,system-ui,-apple-system,sans-serif;cursor:pointer;touch-action:none;-webkit-tap-highlight-color:transparent;transition:transform .09s ease}
.ssd button:active{transform:scale(.88)}
.ssd-pic{justify-self:end;margin-right:12px!important;width:var(--ssd-h);height:var(--ssd-h);border-radius:18px;border:3px solid #fff;background:rgba(255,255,255,.82);box-shadow:0 3px 10px rgba(40,30,20,.22)}
.ssd-pic i{display:block;width:100%;height:100%;background:center/86% no-repeat}
.ssd-pic.empty{background:rgba(255,255,255,.35);border-style:dashed}
.ssd-pic.empty i{filter:grayscale(1) brightness(.8);opacity:.38}
.ssd-arrow{width:max(52px,var(--ssd-h));height:var(--ssd-h);border-radius:999px;border:3px solid #fff;background:#ffb938;color:#5b3410;box-shadow:0 4px 0 #d98f17,0 6px 12px rgba(40,30,20,.25);padding-bottom:5px!important}
.ssd-colours{display:flex;flex-wrap:wrap;gap:8px;margin-left:14px;max-height:var(--ssd-h);align-content:center;padding-right:8px}
.ssd-row:last-child .ssd-colours,.ssd-rows.many .ssd-row:nth-last-child(-n+2) .ssd-colours{padding-right:92px}
.ssd-rows.many .ssd-colours{flex-wrap:nowrap;gap:5px}
.ssd-rows.many .ssd-colour{flex:0 1 34px;min-width:14px;width:auto;height:auto;max-height:34px;aspect-ratio:1}
.ssd-colour{width:min(36px,calc(var(--ssd-h) - 6px));height:min(36px,calc(var(--ssd-h) - 6px));flex:none;border-radius:50%;border:3px solid #fff;box-shadow:0 2px 6px rgba(40,30,20,.3)}
.ssd-colour[aria-pressed=true]{outline:3px solid #3a2a1c;outline-offset:1px}
.ssd .ssd-done,.ssd .ssd-dice{position:absolute;bottom:calc(14px + env(safe-area-inset-bottom));width:66px;height:66px;border-radius:50%;border:4px solid #fff}
.ssd .ssd-done{right:calc(16px + env(safe-area-inset-right));background:#46b56a;color:#fff;box-shadow:0 4px 0 #2f8a4d,0 6px 14px rgba(40,30,20,.3)}
.ssd .ssd-dice{left:calc(16px + env(safe-area-inset-left));background:#fff;font-size:32px;box-shadow:0 4px 0 #cfc3b2,0 6px 14px rgba(40,30,20,.3)}
body.sidescroll-dressing :is(#sidescroll-secondary-controls,#sidescroll-play-controls,#sidescroll-status,#sidescroll-inventory,#sidescroll-tools,#sidescroll-quick,#sidescroll-hand,#sidescroll-turns,#sidescroll-seq-skip,#sidescroll-hint,.game-home-button,.ss-project-badge){visibility:hidden!important}
body.sidescroll-dressing .sidescroll-story-speech{top:max(8px,env(safe-area-inset-top))!important;bottom:auto!important;z-index:1017}
@media (max-width:700px){.ssd-row{grid-template-columns:1fr auto min(34vw,220px) auto 1fr}.ssd-colour{width:30px;height:30px}.ssd-colours{gap:5px;margin-left:8px}}`;
  document.head.appendChild(css);

  window.SideScrollDressing = Object.freeze({ KEY, create, rowsFor, shuffle, sound });
})();
