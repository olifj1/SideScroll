/* SideScroll front ground (window.SideScrollFrontGround): a terrain section's Path and Near bands replaced by 3D pieces.
 *
 * Each 10 m section may take one 3D object asset (a street, a jetty, a floor). Stored with the terrain sections
 * (sidescroll.terrain-sections.v1, field `front`, only when something is set):
 *   front = {"<section index>": {piece: asset name, lift (m), shift (m towards the camera)}}
 * (The first version stored two 5 m halves, {halves: [name, name]}: read as the first of them.)
 * A piece is scaled evenly (width, height and depth alike) to 10 m across, its back edge BACK metres behind the
 * walking line, and a model's own origin height is the walking level. Over a section with a piece the game leaves out
 * the path strip, the near ground, the path's gentle rise and fall (so the flat piece meets the feet) and the automatic
 * scenery in front of it.
 */
(() => {
  'use strict';
  const WIDE = 10, BACK = 3.5, BLEND = 1.5;
  const num = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? Math.round(Math.max(lo, Math.min(hi, n)) * 100) / 100 : 0; };

  function cleanEntry(raw) {
    const piece = String(raw?.piece || raw?.halves?.find(Boolean) || '').slice(0, 80);
    if (!piece) return null;
    const lift = num(raw.lift, -3, 3), shift = num(raw.shift, -10, 10);
    return { piece, ...(lift ? { lift } : {}), ...(shift ? { shift } : {}) };
  }

  // Where a piece's art goes, from its measured box: {s (scale to 10 m across), originY (its walking level, as made),
  // midX, backZ, width}.
  function fit(art, box) {
    const width = Math.max(0.02, box.maxX - box.minX);
    const p = (art.parts || []).find(x => x.shape === 'model' && !x.tx && !x.tz);
    return { width, s: WIDE / width, originY: p ? p.y - (p.pivot === 'file' ? 0 : p.oy * p.size) : 0, midX: (box.minX + box.maxX) / 2, backZ: box.minZ };
  }

  /* api: {objects3d, assets: Map name → art, label(name), ready(art), sectionBounds(i), indexAt(x), walkY(x),
   *       draw(art, world, view), edit(label, fn), selected(), select(i), help(id)} */
  function create(api) {
    let sections = new Map();
    const fits = new Map();
    const fitFor = name => {
      let f = fits.get(name);
      if (!f) { const art = api.assets.get(name); f = fit(art, api.objects3d.bounds(art)); fits.set(name, f); }
      return f;
    };

    function load(raw) {
      sections = new Map();
      for (const [key, value] of Object.entries(raw && typeof raw === 'object' ? raw : {})) {
        const i = Number(key), entry = cleanEntry(value);
        if (Number.isFinite(i) && entry) sections.set(Math.trunc(i), entry);
      }
    }
    const snapshot = () => Object.fromEntries([...sections.entries()].sort((a, b) => a[0] - b[0]).map(([i, e]) => [String(i), { ...e }]));
    const any = () => sections.size > 0;

    // A section's piece, if it has one that exists: [] or [{name, minX, maxX, entry}].
    function pieces(i) {
      const entry = sections.get(i);
      if (!entry || !api.assets.has(entry.piece)) return [];
      const minX = api.sectionBounds(i).minX;
      return [{ name: entry.piece, entry, minX, maxX: minX + WIDE }];
    }
    const coversAt = x => sections.size > 0 && pieces(api.indexAt(x)).some(p => x >= p.minX && x <= p.maxX);

    // 0 over a piece, rising smoothly to 1 within BLEND metres of it: scales the path's rise and fall.
    function levelWeight(x) {
      if (!sections.size) return 1;
      const i = api.indexAt(x);
      let gap = BLEND;
      for (let k = i - 1; k <= i + 1; k++) for (const p of pieces(k)) gap = Math.min(gap, Math.max(0, p.minX - x, x - p.maxX));
      const t = gap / BLEND;
      return t * t * (3 - 2 * t);
    }

    // A piece's front edge (z) and lowest point (m from the walking level): the near ground carries on in front of a
    // shallow piece, from just under its front edge.
    function edge(p) {
      const art = api.assets.get(p.name), box = api.objects3d.bounds(art), f = fitFor(p.name);
      return { front: -BACK + (box.maxZ - box.minZ) * f.s + (p.entry.shift || 0), bottom: (box.minY - f.originY) * f.s + (p.entry.lift || 0) };
    }
    // [minX, maxX] (inside section i) cut at the pieces: [[a, b, {front, bottom} of the piece there, or null = no piece]].
    function spans(i, minX, maxX) {
      let out = [[minX, maxX, null]];
      if (!sections.size) return out;
      for (const p of pieces(i)) {
        if (!api.ready(api.assets.get(p.name))) continue; // keep the ground until the model has loaded
        out = out.flatMap(([a, b, z]) => (z !== null || p.maxX <= a || p.minX >= b) ? [[a, b, z]]
          : [[a, p.minX, null], [Math.max(a, p.minX), Math.min(b, p.maxX), edge(p)], [p.maxX, b, null]].filter(([c, d]) => d - c > 0.01));
      }
      return out;
    }
    // The parts whose path and near ground are drawn as usual.
    const open = (i, minX, maxX) => spans(i, minX, maxX).filter(s => s[2] === null).map(([a, b]) => [a, b]);
    // Automatic scenery standing where a piece is (in front of its back edge) is left out.
    const hides = (x, z) => sections.size > 0 && z > -BACK && coversAt(x);

    function draw(indices, view) {
      if (!sections.size) return;
      for (const i of indices) {
        for (const p of pieces(i)) {
          const art = api.assets.get(p.name), f = fitFor(p.name);
          const left = api.walkY(p.minX), right = api.walkY(p.maxX);
          const slope = (right - left) / WIDE, mid = (p.minX + p.maxX) / 2, s = f.s;
          const tx = mid - f.midX * s;
          const ty = (left + right) / 2 - slope * f.midX * s - f.originY * s + (p.entry.lift || 0);
          const tz = -BACK - f.backZ * s + (p.entry.shift || 0);
          // Scaled evenly to 10 m across and sheared to follow the ground from one end to the other.
          api.draw(art, new Float32Array([s, slope * s, 0, 0, 0, s, 0, 0, 0, 0, s, 0, tx, ty, tz, 1]), view);
        }
      }
    }

    // ---- The Terrain panel's section --------------------------------------------------------------------
    const root = typeof document !== 'undefined' ? document.getElementById('sidescroll-front-ground') : null;
    let built = null, signature = '';
    const el = (tag, props = {}, ...children) => { const n = Object.assign(document.createElement(tag), props); n.append(...children.filter(Boolean)); return n; };

    function change(label, i, mutate) {
      api.edit(label, () => {
        const next = cleanEntry(mutate({ ...(sections.get(i) || { piece: '' }) }));
        if (next) sections.set(i, next); else sections.delete(i);
      });
      signature = '';
      sync();
    }

    function build() {
      const select = el('select', { id: 'sidescroll-front-piece' });
      select.addEventListener('change', () => change('Front ground', api.selected(), e => ({ ...e, piece: select.value })));
      const nudge = (field, title, step) => {
        const input = el('input', { type: 'number', step: String(step), inputMode: 'decimal' });
        input.setAttribute('aria-label', title);
        const set = value => change('Front ground', api.selected(), e => ({ ...e, [field]: value }));
        const current = () => sections.get(api.selected())?.[field] || 0;
        const down = el('button', { type: 'button', textContent: `−${step}` }), up = el('button', { type: 'button', textContent: `+${step}` });
        down.addEventListener('click', () => set(current() - step));
        up.addEventListener('click', () => set(current() + step));
        input.addEventListener('change', () => set(Number(input.value)));
        return { field, input, label: el('small', { textContent: title }), row: el('div', { className: 'sidescroll-section-height-fine' }, down, input, up) };
      };
      const nudges = [nudge('lift', 'Height (m)', 0.05), nudge('shift', 'Towards the camera (m)', 0.25)];
      const note = el('small');
      const next = el('button', { type: 'button', className: 'sidescroll-section-wide', textContent: 'Copy to next section →' });
      next.addEventListener('click', () => {
        const i = api.selected(), entry = sections.get(i);
        if (!entry) return;
        change('Copy front ground', i + 1, () => ({ ...entry }));
        api.select(i + 1);
      });
      const summary = el('summary', { textContent: 'FRONT GROUND · 3D PIECES' });
      const head = el('div', {}, el('small', { textContent: 'Replaces the Path and Near bands' }));
      head.dataset.helpAnchor = '';
      const details = el('details', { className: 'sidescroll-section-depth-layers sidescroll-section-detail' }, summary, head,
        el('label', { className: 'sidescroll-section-detail-steps' }, el('span', { textContent: 'This 10 m' }), select),
        note, ...nudges.flatMap(n => [n.label, n.row]), next);
      root.replaceChildren(details);
      return { details, head, select, nudges, note, next };
    }

    // Writes to the page only when something shown has changed.
    function sync() {
      if (!root) return;
      // editor-help.js loads after the game script, so the ⓘ is added once it is there.
      if (built && !built.head.querySelector('.ss-help-btn')) { const b = api.help?.('terrain.front'); if (b) built.head.append(b); }
      const i = api.selected(), entry = sections.get(i);
      const sig = `${i}|${JSON.stringify(entry || null)}`;
      if (built && sig === signature) return;
      signature = sig;
      if (!built) { built = build(); if (entry) built.details.open = true; }
      const names = [...api.assets.keys()];
      const chosen = entry?.piece || '';
      const list = [['', 'Normal ground'], ...names.map(n => [n, api.label(n)]), ...(chosen && !api.assets.has(chosen) ? [[chosen, 'Missing 3D object']] : [])];
      built.select.replaceChildren(...list.map(([value, text]) => el('option', { value, textContent: text })));
      built.select.value = chosen;
      let size = '';
      if (chosen && api.assets.has(chosen)) {
        const w = fitFor(chosen).width;
        size = Math.abs(w - WIDE) < 0.02 ? 'Made 10 m wide' : `Made ${w.toFixed(2)} m wide, scaled ×${(WIDE / w).toFixed(2)} to 10 m`;
      }
      built.note.textContent = !names.length ? 'Import a 3D model in Asset Lab first.' : size;
      for (const n of built.nudges) {
        if (document.activeElement !== n.input) n.input.value = String(entry?.[n.field] || 0);
        n.row.hidden = !entry; n.label.hidden = !entry;
      }
      built.next.hidden = !entry;
    }

    return { load, snapshot, any, pieces, coversAt, levelWeight, spans, open, hides, draw, sync };
  }

  const out = Object.freeze({ WIDE, BACK, BLEND, cleanEntry, fit, create });
  (typeof window !== 'undefined' ? window : globalThis).SideScrollFrontGround = out;
  if (typeof module !== 'undefined') module.exports = out;
})();
