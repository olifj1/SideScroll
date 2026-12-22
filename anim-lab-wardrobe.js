/* Character Lab → 3D → Wardrobe (anim-lab-wardrobe.js): a 3D character's clothes (wardrobe.js, saved in setup.body3d.wardrobe).
 *
 * - Trying on: a ‹ › line per row, as the player will have. What is tried on stays on in every stage (Animate, Play) for the
 *   session; *Use as the starting outfit* saves it as what a new game starts in.
 * - Each row's clothes: import .glb files made over the body in the same scene, or a stand-in made of shapes; colours,
 *   what each one hides, and which bone each piece follows. */
(() => {
  'use strict';
  const core = window.AnimLabCore, W = window.SideScrollWardrobe, S = window.SideScrollShapes3D, Models = window.SideScrollModels3D, B = window.AnimLabBody3D;
  if (!core || !W || !S || !B?.section) return;
  const { h } = B;
  const section = document.createElement('section');
  section.className = 'animlab-section animlab-body3d-section animlab-wardrobe-section';
  section.hidden = true;
  B.section.insertAdjacentElement('afterend', section);
  const css = document.createElement('style');
  css.textContent = `
.animlab-wardrobe-section .wd-try{display:grid;grid-template-columns:44px minmax(0,1fr) 44px;gap:6px;align-items:stretch;margin:4px 0}
.animlab-wardrobe-section .wd-try button{min-height:40px}
.animlab-wardrobe-section .wd-try button.wd-arrow.wd-arrow{padding:0;font:700 22px/1 system-ui}
.animlab-wardrobe-section .wd-now{display:flex;align-items:center;gap:8px;text-align:left;padding:5px 9px;border-radius:10px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);color:#e6efec;font:600 12px/1.2 system-ui,-apple-system,sans-serif;min-width:0}
.animlab-wardrobe-section .wd-now.on{border-color:#7ed8c7;background:rgba(126,216,199,.14)}
.animlab-wardrobe-section .wd-now small{display:block;opacity:.7;font-weight:500}
.animlab-wardrobe-section .wd-now i{width:14px;height:14px;border-radius:50%;flex:none;margin-left:auto;border:1px solid rgba(0,0,0,.4)}
.animlab-wardrobe-section .b3-row button.wd-chip.wd-chip[aria-pressed=true]{border-color:#7ed8c7;background:rgba(126,216,199,.22)}
.animlab-wardrobe-section .wd-colour{display:flex;align-items:center;gap:2px}
.animlab-wardrobe-section .wd-colour input{width:40px;height:34px;padding:2px}
.animlab-wardrobe-section .wd-piece{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) auto auto;gap:6px;align-items:center;margin:4px 0;font:600 12px system-ui;color:#e6efec}
.animlab-wardrobe-section .wd-piece span{min-width:0;overflow-wrap:anywhere}
.animlab-wardrobe-section .wd-piece select{min-width:0;width:100%}`;
  document.head.appendChild(css);

  const trying = new Map(); // character id → worn (this session)
  let rowId = '', itemId = '', editRows = false, pending = null, builtKey = '', note = '';
  const bodyNow = (s = B.state()) => B.cleanBody(B.bodyOf(s));
  const wornBy = s => trying.get(s.characterId);
  const dress = (s, body) => (body.wardrobe ? W.dress(body, wornBy(s)) : body);
  const redraw = () => { builtKey = ''; render(); core.redrawOnly(); };
  // One Undo step on the wardrobe.
  const edit = (label, fn) => core.edit('setup', label, setup => {
    const body = S.clean(setup.body3d);
    if (!body) return;
    body.wardrobe ||= W.starter();
    fn(body.wardrobe, body);
    setup.body3d = S.clean(body);
  });
  const itemIn = w => w?.items.find(i => i.id === itemId) || null;
  const editItem = (label, fn) => edit(label, w => { const it = itemIn(w); if (it) fn(it, w); });
  const button = (label, click, attrs = {}) => h('button', { type: 'button', textContent: label, on: { click }, ...attrs });
  const label = t => h('div', { className: 'b3-label', textContent: t });
  const para = t => h('p', { className: 'animlab-contact-note', textContent: t });
  const chip = (text, on, click) => button(text, click, { className: 'wd-chip', 'aria-pressed': String(on) });
  function wear(row, v) {
    const s = B.state(), w = bodyNow(s)?.wardrobe;
    trying.set(s.characterId, { ...W.resolve(w, wornBy(s)), [row]: v });
  }
  function addItem(item) {
    edit(`Add ${item.name}`, w => { w.items.push(item); });
    rowId = item.row; itemId = item.id;
    wear(item.row, { item: item.id, colour: 0 });
    redraw();
  }

  // ---- Importing ------------------------------------------------------------------------------------------------
  const picker = Object.assign(document.createElement('input'), { type: 'file', accept: '.glb,model/gltf-binary', multiple: true, hidden: true });
  picker.dataset.wardrobeModel = '';
  document.body.appendChild(picker);
  const nameOf = file => file.replace(/\.glb$/i, '').replace(/[_-]+/g, ' ').trim().replace(/^./, c => c.toUpperCase()) || 'Clothes';
  // The body's own models must have loaded: clothes are lined up with them.
  const bodyModels = body => Promise.all([...new Map(body.parts.filter(p => p.shape === 'model').map(p => [JSON.stringify(p.model), p.model])).values()].map(ref => Models.load(ref)));
  picker.addEventListener('change', async () => {
    const files = [...(picker.files || [])];
    picker.value = '';
    if (!files.length || !Models) return;
    const row = rowId, problems = [];
    try {
      const s = B.state(), body = bodyNow(s), geometry = B.restGeometry(s);
      await bodyModels(body);
      const linear = body.parts.some(p => p.linear);
      for (const file of files) {
        try {
          const buffer = await file.arrayBuffer(), model = Models.parse(buffer);
          const one = { file: file.name, name: nameOf(file.name), row, buffer, model, linear, picks: W.guess(model, { row, body, geometry }) };
          if (files.length === 1) { pending = one; redraw(); return; }
          await finish(one);
        } catch (error) { problems.push(`${file.name}: ${error.message || error}`); }
      }
    } catch (error) { problems.push(error.message || String(error)); }
    if (problems.length) alert(problems.join('\n'));
  });
  async function finish(p) {
    const s = B.state(), body = bodyNow(s), geometry = B.restGeometry(s);
    if (!p.picks.some(x => x.bone)) throw Error('Every piece is left out.');
    await bodyModels(body);
    const ref = await Models.put(p.buffer);
    Models.remember(ref, p.model);
    const parts = W.fit(p.model, p.picks, ref, { body, geometry, linear: p.linear });
    addItem({ id: W.newId('wi'), name: p.name, row: p.row, parts, colours: ['#ffffff'], hides: [], over: W.overFor(body.wardrobe, p.row) });
  }
  const tintTick = (on, change) => { const c = h('input', { type: 'checkbox', checked: on, on: { change: () => change(c.checked) } }); return h('label', { className: 'b3-check' }, c, 'Tint'); };
  const boneOptions = (sel, leaveOut) => [...(leaveOut ? [h('option', { value: '', textContent: 'Leave out', selected: !sel })] : []),
    ...Object.keys(S.BONES).map(k => h('option', { value: k, textContent: S.boneLabel(k), selected: k === sel }))];
  function importSheet() {
    const p = pending, name = h('input', { type: 'text', value: p.name, maxLength: 40, on: { input: () => { p.name = name.value.trim() || p.name; } } });
    const out = [label(`Importing ${p.file}`), h('div', { className: 'b3-row' }, name)];
    for (const x of p.picks) {
      const sel = h('select', { on: { change: () => { x.bone = sel.value; } } }, ...boneOptions(x.bone, true));
      out.push(h('div', { className: 'wd-piece' }, h('span', { textContent: x.name }, h('small', { textContent: x.how === 'nearest' ? ' nearest' : '', style: 'opacity:.6' })), sel,
        tintTick(!x.fixed, on => { x.fixed = !on; })));
    }
    if (p.model.nodes.some(n => n.prims.some(q => q.mesh.colours))) {
      const lin = h('input', { type: 'checkbox', checked: p.linear, on: { change: () => { p.linear = lin.checked; } } });
      out.push(h('label', { className: 'b3-check' }, lin, 'Vertex colours are linear (Blender; tick if too dark)'));
    }
    if (p.picks.length) out.push(para('Tint: untick for hair, buttons, soles and anything else that keeps its own colours.'));
    out.push(h('div', { className: 'b3-row' },
      button('Import', async () => { const now = pending; try { pending = null; await finish(now); } catch (error) { pending = now; redraw(); alert(error.message || String(error)); } }),
      button('Cancel', () => { pending = null; redraw(); })),
    para('Pieces go where they were made around the body, so export clothes from the same scene as the body, without moving them.'));
    return out;
  }

  // ---- The page -----------------------------------------------------------------------------------------------------
  function tryRow(w, now, row) {
    const v = now[row.id], it = v && w.items.find(i => i.id === v.item), opts = W.options(w, row.id), many = opts.length > 1;
    const turn = dir => { const s = B.state(); trying.set(s.characterId, W.step(bodyNow(s).wardrobe, wornBy(s), row.id, dir)); if (rowId === row.id) itemId = trying.get(s.characterId)[row.id]?.item || ''; redraw(); };
    return h('div', { className: 'wd-try' },
      button('‹', () => turn(-1), { className: 'wd-arrow', disabled: !many, 'aria-label': `Previous ${row.name}` }),
      h('button', { type: 'button', className: `wd-now${rowId === row.id ? ' on' : ''}`, on: { click: () => { rowId = rowId === row.id ? '' : row.id; itemId = it?.id || ''; redraw(); } } },
        h('span', {}, row.name, h('small', { textContent: it ? it.name : opts.length ? 'Nothing' : 'No clothes yet' })),
        ...(it ? [h('i', { style: `background:${it.colours[v.colour]}` })] : [])),
      button('›', () => turn(1), { className: 'wd-arrow', disabled: !many, 'aria-label': `Next ${row.name}` }));
  }
  function rowPage(w, row, s, body) {
    const mine = w.items.filter(i => i.row === row.id), out = [label(`${row.name} · ${mine.length}`)];
    if (mine.length) out.push(h('div', { className: 'b3-parts' }, ...mine.map(i => h('button', { type: 'button', className: `b3-part${i.id === itemId ? ' on' : ''}`, on: { click: () => { itemId = i.id; wear(row.id, { item: i.id, colour: 0 }); redraw(); } } },
      h('i', { style: `background:${i.colours[0]}` }), i.name, h('small', { textContent: `${i.parts.length} piece${i.parts.length === 1 ? '' : 's'}${i.colours.length > 1 ? ` · ${i.colours.length} colours` : ''}` })))));
    out.push(h('div', { className: 'b3-row' }, button('Import clothes (.glb)…', () => picker.click()),
      button('+ Stand-in', async () => {
        try {
          await bodyModels(body);
          const parts = W.standIn(row.id, body, B.restGeometry(s));
          if (!parts.length) return alert('The body has nothing on that bone to size a stand-in from.');
          addItem({ id: W.newId('wi'), name: `Stand-in ${row.name.toLowerCase()}`, row: row.id, parts, colours: row.id === 'hair' ? ['#5a3a28', '#d9a441', '#2b2523'] : ['#d9584a', '#4f83c4', '#e8b93c'], hides: [], over: W.overFor(w, row.id) });
        } catch (error) { alert(error.message || String(error)); }
      })));
    return out;
  }
  function itemPage(w, it, s, body) {
    const name = h('input', { type: 'text', value: it.name, maxLength: 40, on: { change: () => editItem('Rename clothes', x => { x.name = name.value; }) } });
    const row = h('select', { on: { change: () => { const to = row.value; editItem('Move to another row', x => { x.row = to; x.over = x.over.filter(r => r !== to); }); rowId = to; wear(to, { item: it.id, colour: 0 }); redraw(); } } },
      ...w.rows.map(r => h('option', { value: r.id, textContent: r.name, selected: r.id === it.row })));
    const out = [label('Selected clothes'), h('div', { className: 'b3-row' }, name, row), label('Colours')];
    out.push(h('div', { className: 'b3-row' }, ...it.colours.map((c, i) => {
      const input = h('input', { type: 'color', value: c, 'aria-label': `Colour ${i + 1}`, on: { change: () => { editItem('Clothes colour', x => { x.colours[i] = input.value; }); wear(it.row, { item: it.id, colour: i }); redraw(); } } });
      return h('span', { className: 'wd-colour' }, input, ...(it.colours.length > 1 ? [button('×', () => { editItem('Remove colour', x => { x.colours.splice(i, 1); }); wear(it.row, { item: it.id, colour: 0 }); redraw(); }, { 'aria-label': `Remove colour ${i + 1}` })] : []));
    }), ...(it.colours.length < W.MAX.colours ? [button('+ Colour', () => { const n = it.colours.length; editItem('Add colour', x => { x.colours.push('#8fb7e0'); }); wear(it.row, { item: it.id, colour: n }); redraw(); })] : [])),
    para('Each colour is one choice for the player. It tints the clothes: white leaves them as made, and pale clothes take a tint best.'));
    const names = [...new Set(body.parts.map(p => p.name))];
    out.push(label('Hides these body parts'), h('div', { className: 'b3-row' }, ...names.map(n => {
      const on = it.hides.some(x => x.toLowerCase() === n.toLowerCase());
      return chip(n, on, () => editItem('What clothes hide', x => { x.hides = on ? x.hides.filter(q => q.toLowerCase() !== n.toLowerCase()) : [...x.hides, n]; }));
    })));
    const others = w.rows.filter(r => r.id !== it.row);
    if (others.length) out.push(label('Goes over (hides what is under it)'), h('div', { className: 'b3-row' }, ...others.map(r => {
      const on = it.over.includes(r.id);
      return chip(r.name, on, () => editItem('What clothes go over', x => { x.over = on ? x.over.filter(q => q !== r.id) : [...x.over, r.id]; }));
    })), para('Clothes in those rows aren’t drawn on the bones this one covers, so nothing pokes through.'));
    out.push(label('Pieces'), para('Tint: untick for hair, buttons, soles and anything else that keeps its own colours.'));
    for (const p of it.parts) {
      const bone = h('select', { 'aria-label': `Bone of ${p.name}`, on: { change: () => { editItem('Piece bone', x => { const q = x.parts.find(y => y.id === p.id); if (q) { q.bone = bone.value; x.parts = W.refit(x, body, B.restGeometry(s)); } }); } } }, ...boneOptions(p.bone));
      out.push(h('div', { className: 'wd-piece' }, h('span', { textContent: p.name + (p.shape === 'model' ? '' : ' (shape)') }), bone,
        tintTick(!p.fixed, on => editItem('Piece takes the colour', x => { const q = x.parts.find(y => y.id === p.id); if (q) { if (on) delete q.fixed; else q.fixed = true; } })),
        button('×', () => editItem('Remove piece', x => { x.parts = x.parts.filter(y => y.id !== p.id); }), { 'aria-label': `Remove ${p.name}` })));
    }
    out.push(h('div', { className: 'b3-row' }, button('Delete these clothes', () => { if (!confirm(`Delete “${it.name}”? (Undo brings it back until you leave.)`)) return; edit('Delete clothes', q => { q.items = q.items.filter(i => i.id !== it.id); }); itemId = ''; redraw(); })));
    return out;
  }
  function rowsEditor(w) {
    const out = [label('Rows, top to bottom')];
    w.rows.forEach((r, i) => {
      const name = h('input', { type: 'text', value: r.name, maxLength: 24, style: 'width:90px', on: { change: () => edit('Rename row', q => { q.rows[i].name = name.value; }) } });
      const none = h('input', { type: 'checkbox', checked: r.none, on: { change: () => edit('Row may be empty', q => { q.rows[i].none = none.checked; }) } });
      out.push(h('div', { className: 'b3-row' }, name, h('label', { className: 'b3-check' }, none, 'can be empty'),
        button('↑', () => edit('Move row', q => { q.rows.splice(i - 1, 0, q.rows.splice(i, 1)[0]); }), { disabled: !i, 'aria-label': `Move ${r.name} up` }),
        button('×', () => { const n = w.items.filter(x => x.row === r.id).length; if (n && !confirm(`Delete the row “${r.name}” and its ${n} item${n === 1 ? '' : 's'}?`)) return; edit('Delete row', q => { q.rows.splice(i, 1); }); }, { 'aria-label': `Delete ${r.name}` })));
    });
    if (w.rows.length < W.MAX.rows) out.push(h('div', { className: 'b3-row' }, button('+ Row', () => edit('Add row', q => { q.rows.push({ id: W.newId('row'), name: 'New row', none: true }); }))));
    return out;
  }
  function build(s, body) {
    const w = body.wardrobe;
    section.replaceChildren(h('div', { className: 'animlab-section-title', textContent: '3D body · wardrobe' }), B.tabs());
    if (!w) {
      section.append(para('Clothes this character can change into: hats, tops, coats. Each is its own .glb made over the body, or a stand-in made of shapes to try it out.'),
        h('div', { className: 'b3-row' }, button('Start a wardrobe', () => edit('Start a wardrobe', () => {}))));
      return;
    }
    if (pending) { section.append(...importSheet()); return; }
    const now = W.resolve(w, wornBy(s)), start = W.resolve(w, null), changed = w.rows.some(r => !W.same(now[r.id], start[r.id]));
    section.append(label('Trying on'), ...w.rows.map(r => tryRow(w, now, r)));
    section.append(h('div', { className: 'b3-row' },
      button('Use as the starting outfit', () => { edit('Starting outfit', q => { q.start = W.resolve(q, wornBy(s)); }); note = 'Starting outfit set. Save keeps it.'; redraw(); }, { disabled: !changed }),
      button('Back to it', () => { trying.delete(s.characterId); itemId = ''; redraw(); }, { disabled: !changed }),
      button(editRows ? 'Done with rows' : 'Edit rows', () => { editRows = !editRows; redraw(); })));
    if (note) { section.append(para(note)); note = ''; }
    if (editRows) { section.append(...rowsEditor(w)); return; }
    const row = w.rows.find(r => r.id === rowId);
    if (!row) { section.append(para('Tap a row to add clothes to it.')); return; }
    section.append(...rowPage(w, row, s, body));
    const it = itemIn(w);
    if (it && it.row === row.id) section.append(...itemPage(w, it, s, body));
    if (w.items.some(i => i.parts.some(p => p.shape === 'model'))) section.append(h('div', { className: 'b3-row' },
      button('Line all clothes up with the body again', async () => {
        try {
          await bodyModels(body);
          await Promise.all(w.items.flatMap(i => i.parts.filter(p => p.shape === 'model').map(p => Models.load(p.model))));
          edit('Line clothes up', (q, b) => { for (const i of q.items) i.parts = W.refit(i, b, B.restGeometry(s)); });
        } catch (error) { alert(error.message || String(error)); }
      })), para('Use this after importing a changed body.'));
  }
  function render() {
    const s = B.state();
    section.hidden = !B.isActive(s) || B.tab() !== 'wardrobe';
    if (section.hidden) return;
    const body = bodyNow(s);
    if (!body) { section.hidden = true; return; }
    if (body.wardrobe) W.preload(body);
    const key = JSON.stringify([s.characterId, body.wardrobe, body.parts.map(p => p.name), wornBy(s), rowId, itemId, editRows, !!pending]);
    if (key !== builtKey) { builtKey = key; build(s, body); }
  }
  core.subscribe(() => render());
  window.AnimLabWardrobe = Object.freeze({ dress, render, trying: () => ({ ...(trying.get(B.state().characterId) || {}) }) });
  render();
})();
