/* SideScroll · puzzle logic editor: spots and rules (docs/PUZZLE_LOGIC_PLAN.md, 30 Nov 2026).
 * Two views of the same data, as sequences have:
 *  - the list, in the puzzle editor's Logic tab (#sidescroll-puzzle-rules): Spots and Rules
 *    sections, a page per spot / rule (one thing open at a time, ‹ Back);
 *  - the ⤢ Graph, a layer docked beside the editor panel: spots → rules → actions → results,
 *    edited from each box's menu, lit up live while playing.
 * Everything is saved through window.SideScrollPuzzleHost.save (the puzzle's edit session:
 * one Undo step per change, kept by the puzzle's Save). Nothing here is stored itself.
 */
(() => {
  'use strict';
  const PL = window.SideScrollPuzzleLogic;
  const host = window.SideScrollPuzzleHost;
  const root = document.getElementById('sidescroll-puzzle-rules');
  const logicPanel = document.getElementById('sidescroll-puzzle-workspace-panel-logic');
  if (!PL || !host || !root) return;

  const clone = v => JSON.parse(JSON.stringify(v));
  const view = { page: 'list', id: null };
  let current = null;      // host.current() at the last render
  let signature = '';

  // ---- DOM helpers (as the Story editor's) ----------------------------------------------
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
  const btn = (label, onclick, cls = '', title = '') => el('button', { type: 'button', class: cls, onclick, ...(title ? { title, 'aria-label': title } : {}) }, label);
  const info = id => window.SideScrollHelp?.button(id) || null;
  const field = (label, helpId, ...controls) => el('div', { class: 'sidescroll-story-field' },
    el('span', { class: 'sidescroll-seq-label', 'data-help-anchor': '' }, label, helpId ? info(helpId) : null), ...controls);
  const row = (...children) => el('div', { class: 'sidescroll-story-row' }, ...children);
  const help = text => el('p', { class: 'sidescroll-story-help', text });
  const escapeHtml = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function segmented(options, value, onPick, disabled) {
    return el('div', { class: 'sidescroll-story-segmented', role: 'group' },
      options.map(([key, label]) => el('button', { type: 'button', class: String(key) === String(value) ? 'active' : '', disabled,
        'aria-pressed': String(String(key) === String(value)), onclick: () => onPick(key) }, label)));
  }
  function select_(options, value, onPick, disabled) {
    const node = el('select', { disabled }, options.map(([key, label]) => el('option', { value: key, selected: String(key) === String(value ?? '') }, label)));
    node.addEventListener('change', () => onPick(node.value));
    return node;
  }
  // Text saved when the field is left (one Undo step per edit, not per letter).
  function textField(value, onSave, { max = 40, placeholder = '', disabled = false } = {}) {
    const input = el('input', { type: 'text', value: value ?? '', maxlength: max, placeholder, disabled });
    input.addEventListener('change', () => onSave(input.value));
    return input;
  }
  function numberField(value, min, max, step, onSave, disabled) {
    const input = el('input', { type: 'number', min, max, step, value: Number(value).toFixed(2), inputmode: 'decimal', disabled });
    input.addEventListener('change', () => { const n = Number(input.value); if (Number.isFinite(n)) onSave(Math.min(max, Math.max(min, n))); });
    if (min >= 0 || disabled) return input;
    // iPhone's number pad has no minus key: a ± button flips the sign.
    const flip = el('button', { type: 'button', class: 'pzl-sign', 'aria-label': 'Make negative / positive', onclick: () => {
      const n = -(Number(input.value) || 0); input.value = n.toFixed(2); onSave(Math.min(max, Math.max(min, n)));
    } }, '±');
    return el('span', { class: 'pzl-number' }, input, flip);
  }
  const flagList = () => {
    let list = document.getElementById('pzl-flag-list');
    if (!list) { list = el('datalist', { id: 'pzl-flag-list' }); document.body.append(list); }
    list.replaceChildren(...host.flags().map(f => el('option', { value: f })));
    return 'pzl-flag-list';
  };

  // ---- Names for sentences ---------------------------------------------------------------
  const names = () => ({
    spot: id => current?.record.spots.find(s => s.id === id)?.name || '',
    object: id => current?.objects.find(o => o.id === id)?.label || '',
    asset: name => host.assetName(name),
    item: id => host.items().find(i => i.id === id)?.label || id || '',
    mech: id => (current?.record.mechanisms || []).find(m => m.id === id)?.name || ''
  });
  const sentenceNode = (rule, cls = 'sidescroll-seq-sentence') => el('span', { class: cls },
    PL.ruleSentence(current.record, rule, names()).map(p => p.missing ? el('b', { class: 'missing', text: p.text }) : p.strong ? el('b', { text: p.text }) : p.text));

  // ---- Editing ---------------------------------------------------------------------------
  const canEdit = () => host.canEdit();
  // Change a copy of the record and save it (one Undo step), then redraw.
  function edit(label, fn) {
    if (!current || !canEdit()) { host.hint('Edit the puzzle to change its logic'); return false; }
    const record = clone(current.record);
    const result = fn(record);
    if (result === false) return false;
    host.save(record, label);
    render({ force: true });
    graph.refresh();
    return true;
  }
  const findSpot = (record, id) => record.spots.find(s => s.id === id);
  const findRule = (record, id) => record.rules.find(r => r.id === id);
  const findMech = (record, id) => (record.mechanisms || []).find(m => m.id === id);
  const takenIds = record => new Set([...record.spots.map(s => s.id), ...record.rules.map(r => r.id), ...(record.mechanisms || []).map(m => m.id)]);
  function addMechanism() {
    let id = null;
    const ok = edit('Add mechanism', record => {
      record.mechanisms ||= [];
      if (record.mechanisms.length >= PL.MAX.mechanisms) { host.hint('That is as many mechanisms as a puzzle can have'); return false; }
      id = PL.newId('mc', takenIds(record));
      record.mechanisms.push({ id, name: `Mechanism ${record.mechanisms.length + 1}`, parts: [],
        controls: [{ id: PL.newId('ct', takenIds(record)), kind: 'hold', at: 'object', open: 6, back: 4, close: 6, slot: '', label: '' }] });
    });
    if (ok) open('mech', id);
    return ok ? id : null;
  }
  function removeMechanism(id) {
    const m = current && findMech(current.record, id); if (!m) return;
    if (!confirm(`Remove ${m.name}? Its parts stay where they were placed.`)) return;
    edit('Remove mechanism', record => { record.mechanisms = (record.mechanisms || []).filter(x => x.id !== id); });
    if (view.id === id) open('list');
  }
  function addSpot(mode = 'floor', on = null) {
    let id = null;
    const ok = edit(mode === 'stack' ? 'Add stacked spot' : 'Add spot', record => {
      if (record.spots.length >= PL.MAX.spots) { host.hint('That is as many spots as a puzzle can have'); return false; }
      id = PL.newId('sp', takenIds(record));
      const base = on ? findSpot(record, on) : null;
      record.spots.push({ id, name: `Spot ${record.spots.length + 1}`, mode, dx: base ? base.dx : host.viewDx(), dz: 0, width: base ? base.width : 1.2, depth: 1.2,
        ...(mode === 'stack' && on ? { on } : {}), accepts: { kind: 'any' }, snap: true });
    });
    if (ok) { open('spot', id); host.hint(mode === 'stack' ? 'Stacked spot added' : 'Spot added at the view’s centre · Move by tap to place it'); }
    return ok ? id : null;
  }
  function addRule(spots = null) {
    let id = null;
    const ok = edit('Add rule', record => {
      if (record.rules.length >= PL.MAX.rules) { host.hint('That is as many rules as a puzzle can have'); return false; }
      id = PL.newId('pr', takenIds(record));
      record.rules.push({ id, name: `Rule ${record.rules.length + 1}`, when: { type: 'spots', spots: spots || record.spots.map(s => s.id), match: 'all' }, do: [] });
    });
    if (ok) open('rule', id);
    return ok ? id : null;
  }
  function removeSpot(id) {
    const s = current && findSpot(current.record, id); if (!s) return;
    if (!confirm(`Remove ${s.name}? Rules stop waiting for it.`)) return;
    edit('Remove spot', record => {
      record.spots = record.spots.filter(x => x.id !== id);
      for (const r of record.rules) r.when.spots = r.when.spots.filter(x => x !== id);
    });
    if (view.id === id) open('list');
  }
  function removeRule(id) {
    const r = current && findRule(current.record, id); if (!r) return;
    if (!confirm(`Remove ${r.name}?`)) return;
    edit('Remove rule', record => { record.rules = record.rules.filter(x => x.id !== id); });
    if (view.id === id) open('list');
  }
  function addAction(ruleId, type) {
    edit('Add action', record => {
      const r = findRule(record, ruleId); if (!r) return false;
      if (r.do.length >= PL.MAX.actions) return false;
      const a = PL.cleanAction({ type, ...(type === 'flag' ? { value: true } : {}) });
      if (type === 'solve' && r.do.some(x => x.type === 'solve')) return false;
      r.do.push(a);
    });
  }
  function toggleRuleSpot(ruleId, spotId) {
    edit('Change rule', record => {
      const r = findRule(record, ruleId); if (!r) return false;
      r.when.spots = r.when.spots.includes(spotId) ? r.when.spots.filter(x => x !== spotId) : [...r.when.spots, spotId];
    });
  }

  // ---- Pages -----------------------------------------------------------------------------
  function open(page, id = null) {
    if (view.page === 'mech' && (page !== 'mech' || id !== view.id)) { host.previewMechanism(null); host.selectMech?.(null); host.pivotByTap?.(null); tryValue = 0; }
    view.page = page; view.id = id;
    host.selectSpot(page === 'spot' ? id : null);
    if (page !== 'spot') host.placeByTap(null);
    host.closePicker();
    render({ force: true });
    graph.refresh();
  }
  const KIND = { floor: '▭', stack: '▤' };

  function listPage(rec, editing) {
    const nm = names();
    return [
      el('div', { class: 'pzl-head' },
        el('strong', { text: 'Spots and rules' }),
        btn('⤢ Graph', () => graph.toggle(), `sidescroll-seq-flow${graph.isOpen() ? ' active' : ''}`, 'This puzzle’s logic as a graph')),
      editing ? null : el('div', { class: 'sidescroll-story-note', 'data-help-anchor': '' },
        el('span', { class: 'sidescroll-seq-label' }, host.playing() ? 'Playing · watching only' : 'Edit Puzzle to change these', info('pzl.editFirst'))),
      el('section', { class: 'sidescroll-seq-section' },
        el('h4', { class: 'sidescroll-seq-sechead', 'data-help-anchor': '' }, el('span', { text: `Spots · ${rec.spots.length}` }), info('pzl.spots')),
        editing ? el('div', { class: 'sidescroll-seq-addbar' },
          btn('+ Floor spot', () => addSpot('floor'), 'primary'),
          btn('+ Stacked spot', () => { const last = rec.spots[rec.spots.length - 1]; if (!last) { host.hint('Add a floor spot first'); return; } addSpot('stack', last.id); }, 'primary')) : null,
        rec.spots.length ? el('div', { class: 'sidescroll-story-list pzl-list' }, rec.spots.map(s => el('div', { class: 'sidescroll-seq-item' },
          el('button', { type: 'button', onclick: () => open('spot', s.id) },
            el('span', { class: 'pzl-row-text' }, el('strong', { text: `${KIND[s.mode]} ${s.name}` }),
              el('small', { class: PL.spotMissing(rec, s).length ? 'missing' : '', text: PL.spotSummary(rec, s, nm) })),
            el('span', { class: 'sidescroll-seq-go', 'aria-hidden': 'true', text: '›' })),
          editing ? el('button', { type: 'button', class: 'sidescroll-seq-x', 'aria-label': `Remove ${s.name}`, onclick: () => removeSpot(s.id) }, '×') : null)))
          : help('No spots yet.')),
      el('section', { class: 'sidescroll-seq-section' },
        el('h4', { class: 'sidescroll-seq-sechead', 'data-help-anchor': '' }, el('span', { text: `Rules · ${rec.rules.length}` }), info('pzl.rules')),
        editing ? el('div', { class: 'sidescroll-seq-addbar' }, btn('+ Rule', () => addRule(), 'primary')) : null,
        rec.rules.length ? el('div', { class: 'sidescroll-story-list pzl-list' }, rec.rules.map((r, i) => el('div', { class: 'sidescroll-seq-item' },
          el('button', { type: 'button', class: 'sidescroll-seq-line', onclick: () => open('rule', r.id) },
            el('span', { class: 'sidescroll-seq-num', text: String(i + 1) }), sentenceNode(r)),
          editing ? el('button', { type: 'button', class: 'sidescroll-seq-x', 'aria-label': `Remove ${r.name}`, onclick: () => removeRule(r.id) }, '×') : null)))
          : help('No rules yet.')),
      el('section', { class: 'sidescroll-seq-section' },
        el('h4', { class: 'sidescroll-seq-sechead', 'data-help-anchor': '' }, el('span', { text: `Mechanisms · ${(rec.mechanisms || []).length}` }), info('pzl.mechanisms')),
        editing ? el('div', { class: 'sidescroll-seq-addbar' }, btn('+ Mechanism', () => addMechanism(), 'primary')) : null,
        (rec.mechanisms || []).length ? el('div', { class: 'sidescroll-story-list pzl-list' }, rec.mechanisms.map(m => el('div', { class: 'sidescroll-seq-item' },
          el('button', { type: 'button', onclick: () => open('mech', m.id) },
            el('span', { class: 'pzl-row-text' }, el('strong', { text: `${(PL.DRIVERS[m.controls[0]?.kind] || PL.DRIVERS.hold).icon} ${m.name}` }),
              el('small', { class: PL.mechanismMissing(m).length ? 'missing' : '', text: PL.mechanismSummary(m, nm) })),
            el('span', { class: 'sidescroll-seq-go', 'aria-hidden': 'true', text: '›' })),
          editing ? el('button', { type: 'button', class: 'sidescroll-seq-x', 'aria-label': `Remove ${m.name}`, onclick: () => removeMechanism(m.id) }, '×') : null)))
          : help('No mechanisms yet.'))
    ];
  }

  // A mechanism: what drives it (a winch) and the parts it moves.
  let tryValue = 0;
  function mechPage(rec, editing) {
    const m = findMech(rec, view.id);
    if (!m) { view.page = 'list'; return listPage(rec, editing); }
    const set = (label, fn) => edit(label, r => { const x = findMech(r, m.id); if (!x) return false; return fn(x, r); });
    const objects = current.objects || [];
    const used = new Set(m.parts.map(p => p.object));
    const slots = host.slots();
    const missing = PL.mechanismMissing(m);
    const motionText = asset => {
      const mo = host.motion(asset);
      if (!mo) return null;
      return mo.kind === 'turn' ? `turns ${Math.round(mo.angle)}°` : `slides ${mo.slideX ? `${mo.slideX.toFixed(1)} m across ` : ''}${mo.slideY ? `${mo.slideY.toFixed(1)} m up` : ''}`.trim();
    };
    const tryIt = el('input', { type: 'range', min: 0, max: 1, step: 0.01, value: String(tryValue), 'aria-label': 'Try it' });
    tryIt.addEventListener('input', () => { tryValue = Number(tryIt.value) || 0; host.previewMechanism(m.id, tryValue); });
    // While the page is open the parts show at the Try it value (closed at 0), so the start is visible.
    if (editing) host.previewMechanism(m.id, tryValue);
    host.selectMech?.(m.id);
    const showAt = v => { tryValue = v; tryIt.value = String(v); host.previewMechanism(m.id, v); };
    const tapping = host.pivotTapping?.();
    // One behaviour: how the player (or a flag, or a rule) moves the value from closed (0) to open (1).
    const controlEditor = (c, i) => {
      const setC = (label, fn) => set(label, x => { const cc = x.controls[i]; if (!cc) return false; return fn(cc, x); });
      const def = PL.DRIVERS[c.kind] || PL.DRIVERS.hold;
      const usable = c.kind === 'hold' || c.kind === 'tap';
      const num = (v, lo, hi, step, apply) => numberField(v, lo, hi, step, apply, !editing);
      const body = [];
      if (usable) {
        body.push(field('Where Action works', 'pzl.controlWhere',
          select_([['puzzle', 'Anywhere in the puzzle'], ...objects.map(o => [o.id, `At ${o.label}`])], c.at === 'puzzle' ? 'puzzle' : (c.object || ''),
            v => setC('Change behaviour', cc => { if (v === 'puzzle') { cc.at = 'puzzle'; delete cc.object; } else { cc.at = 'object'; if (v) cc.object = v; else delete cc.object; } }), !editing),
          !c.object && c.at !== 'puzzle' ? help('Choose where (any object, moving or not).') : null));
      }
      if (c.kind === 'hold') body.push(el('div', { class: 'pzl-grid' },
        field('Opens fully in (s)', null, num(c.open, 0.2, 120, 0.5, v => setC('Change behaviour', cc => { cc.open = v; }))),
        field('Let go: shuts in (s)', 'pzl.windBack', num(c.back, 0, 120, 0.5, v => setC('Change behaviour', cc => { cc.back = v; })))));
      else body.push(el('div', { class: 'pzl-grid' },
        field('Opens in (s)', null, num(c.open, 0.2, 120, 0.5, v => setC('Change behaviour', cc => { cc.open = v; }))),
        field('Shuts in (s)', null, num(c.close, 0.2, 120, 0.5, v => setC('Change behaviour', cc => { cc.close = v; })))));
      if (c.kind === 'flag') {
        const input = el('input', { type: 'text', value: c.condition?.flag || '', list: flagList(), maxlength: 40, placeholder: 'flag name', disabled: !editing });
        input.addEventListener('change', () => setC('Change behaviour', cc => { const f = PL.flagName(input.value); if (f) cc.condition = { flag: f, when: cc.condition?.when === 'unset' ? 'unset' : 'set' }; else delete cc.condition; }));
        body.push(field('Opens while', 'pzl.controlFlag', input,
          segmented([['set', 'it is set'], ['unset', 'it isn’t set']], c.condition?.when === 'unset' ? 'unset' : 'set', v => setC('Change behaviour', cc => { if (!cc.condition) return false; cc.condition.when = v; }), !editing)));
      }
      if (c.kind === 'rules') body.push(help('A rule’s “Move a mechanism” action opens or shuts it at these speeds.'));
      if (usable) {
        const lab = el('input', { type: 'text', value: c.label || '', maxlength: 24, placeholder: PL.DRIVERS[c.kind].word, disabled: !editing });
        lab.addEventListener('change', () => setC('Change behaviour', cc => { cc.label = lab.value.trim().toUpperCase(); }));
        body.push(el('div', { class: 'pzl-grid' }, field('Action button says', null, lab),
          field(c.kind === 'hold' ? 'Animation while holding' : 'Animation', 'pzl.windSlot', slots.length
            ? select_([['', 'None'], ...slots.map(sl => [sl.id, sl.name])], c.slot, v => setC('Change behaviour', cc => { cc.slot = v || ''; }), !editing)
            : help('No action slots yet.'))));
      }
      const miss = PL.controlMissing(c);
      return el('div', { class: `pzl-action${miss ? ' is-missing' : ''}` },
        el('div', { class: 'pzl-action-head' },
          el('strong', { text: `${def.icon} ${def.label}` }),
          editing ? el('span', { class: 'pzl-action-tools' },
            el('button', { type: 'button', class: 'sidescroll-seq-x', 'aria-label': 'Remove', onclick: () => set('Remove behaviour', x => { x.controls.splice(i, 1); }) }, '×')) : null),
        ...body);
    };
    // A part's own move, set up here in the scene (wins over Asset Lab's Moves for this part).
    const moveEditor = (p, i) => {
      const mv = p.move;
      const setMove = (label, fn) => set(label, x => { const part = x.parts[i]; if (!part?.move) return false; return fn(part.move); });
      const num = (v, lo, hi, step, apply) => numberField(v, lo, hi, step, apply, !editing);
      const how = segmented([['turn', 'Turn'], ['slide', 'Slide'], ['asset', 'Asset Lab']], mv ? mv.kind : 'asset', v => set('Change part move', x => {
        const part = x.parts[i]; if (!part) return false;
        if (v === 'asset') { if (!part.move) return false; delete part.move; return; }
        if (part.move?.kind === v) return false;
        part.move = v === 'turn' ? { kind: 'turn', px: 0, py: 0, from: 0, to: 90 } : { kind: 'slide', fromX: 0, fromY: 0, toX: 0, toY: 2 };
        if (tryValue < 0.5) showAt(1); // show the open end straight away
      }), !editing);
      if (!mv) return [how, segmented([['placed', 'Closed = as placed'], ['moved', 'Closed = moved']], p.start, v => set('Change mechanism', x => { x.parts[i].start = v; }), !editing)];
      if (mv.kind === 'turn') return [how,
        el('div', { class: 'pzl-grid' },
          field('Pivot across (m)', null, num(mv.px, -40, 40, 0.05, v => setMove('Move pivot', o => { o.px = v; }))),
          field('Pivot up (m)', null, num(mv.py, -40, 40, 0.05, v => setMove('Move pivot', o => { o.py = v; })))),
        editing ? row(btn(tapping === p.object ? 'Cancel' : 'Set pivot by tap', () => {
          if (tapping === p.object) { host.pivotByTap(null); render({ force: true }); return; }
          host.pivotByTap(p.object, pt => { setMove('Move pivot', o => { o.px = pt.px; o.py = pt.py; }); host.hint('Pivot set'); });
          host.hint('Tap where it turns about (e.g. the hinge at the bottom of the bridge)');
          render({ force: true });
        }, tapping === p.object ? 'active' : '')) : null,
        el('div', { class: 'pzl-grid' },
          field('Closed (°)', 'pzl.turnAngles', num(mv.from, -360, 360, 5, v => setMove('Change turn', o => { o.from = v; }))),
          field('Open (°)', null, num(mv.to, -360, 360, 5, v => setMove('Change turn', o => { o.to = v; }))))];
      return [how,
        el('div', { class: 'pzl-grid' },
          field('Closed across (m)', 'pzl.slideOffsets', num(mv.fromX, -40, 40, 0.1, v => setMove('Change slide', o => { o.fromX = v; }))),
          field('Closed up (m)', null, num(mv.fromY, -40, 40, 0.1, v => setMove('Change slide', o => { o.fromY = v; })))),
        el('div', { class: 'pzl-grid' },
          field('Open across (m)', null, num(mv.toX, -40, 40, 0.1, v => setMove('Change slide', o => { o.toX = v; }))),
          field('Open up (m)', null, num(mv.toY, -40, 40, 0.1, v => setMove('Change slide', o => { o.toY = v; }))))];
    };
    return [
      backBar('Spots and rules'),
      el('div', { class: 'sidescroll-seq-header pzl-name' },
        textField(m.name, v => set('Rename mechanism', x => { x.name = v.trim() || x.name; }), { placeholder: 'Mechanism name', disabled: !editing })),
      missing.length ? el('p', { class: 'sidescroll-story-help missing', text: `Still to choose: ${missing.join(', ')}` }) : null,
      field('How it moves', 'pzl.controls',
        m.controls.length ? el('div', { class: 'pzl-actions' }, m.controls.map((c, i) => controlEditor(c, i))) : help('Nothing moves it yet: add how it moves.'),
        editing ? el('div', { class: 'sidescroll-seq-addbar pzl-add-actions' },
          Object.entries(PL.DRIVERS).filter(([kind]) => kind === 'hold' || kind === 'rules').map(([kind, def]) => btn(`+ ${def.label}`, () => set('Add behaviour', x => {
            if (x.controls.length >= PL.MAX.controls) return false;
            x.controls.push({ id: PL.newId('ct', new Set(x.controls.map(cc => cc.id))), kind, at: 'object', open: 6, back: kind === 'hold' ? 4 : 0, close: 6, slot: '', label: '' });
          })))) : null),
      field('Objects it moves', 'pzl.mechParts',
        m.parts.length ? el('div', { class: 'sidescroll-story-list pzl-list' }, m.parts.map((p, i) => {
          const o = objects.find(x => x.id === p.object);
          const how = p.move ? (p.move.kind === 'turn' ? `turns ${Math.round(p.move.from)}° → ${Math.round(p.move.to)}°` : 'slides')
            : (o ? motionText(o.asset) : null);
          return el('div', { class: 'pzl-part' },
            el('div', { class: 'pzl-part-head' },
              el('strong', { text: o ? o.label : 'Missing object' }),
              el('small', { class: how ? '' : 'missing', text: how || 'doesn’t move yet: choose Turn or Slide' }),
              editing ? btn('Select', () => host.selectPart?.(p.object), '', 'Select it in the scene (the transform pad then has PIVOT / CLOSED / OPEN)') : null,
              editing ? el('button', { type: 'button', class: 'sidescroll-seq-x', 'aria-label': 'Remove part', onclick: () => set('Change mechanism', x => {
                const gone = x.parts[i]?.object; x.parts.splice(i, 1); for (const q of x.parts) if (q.parent === gone) delete q.parent; }) }, '×') : null),
            ...moveEditor(p, i),
            m.parts.length > 1 ? field('Rides on', 'pzl.partParent', select_([['', 'Nothing (moves on its own)'], ...m.parts.filter(q => q.object !== p.object).map(q => [q.object, objects.find(o => o.id === q.object)?.label || q.object])],
              p.parent || '', v => set('Change mechanism', x => { const part = x.parts[i]; if (!part) return false; if (v) part.parent = v; else delete part.parent; }), !editing)) : null);
        })) : help('No parts yet.'),
        editing ? select_([['', '+ Add a part…'], ...objects.filter(o => !used.has(o.id)).map(o => [o.id, `${o.label}`])], '',
          v => { if (v) set('Change mechanism', x => { if (x.parts.length >= PL.MAX.parts) return false;
            const asset = objects.find(o => o.id === v)?.asset;
            x.parts.push(host.motion(asset) ? { object: v, start: 'placed' } : { object: v, start: 'placed', move: { kind: 'turn', px: 0, py: 0, from: 0, to: 90 } }); }); }) : null),
      editing ? field('Try it', 'pzl.tryIt', tryIt, row(btn('Show closed', () => showAt(0)), btn('Show open', () => showAt(1)))) : null,
      editing ? row(btn('Remove mechanism', () => removeMechanism(m.id), 'danger')) : null
    ];
  }

  function backBar(label) {
    return el('div', { class: 'pzl-head' },
      btn(`‹ ${label}`, () => open('list'), 'sidescroll-seq-back'),
      btn('⤢ Graph', () => graph.toggle(), `sidescroll-seq-flow${graph.isOpen() ? ' active' : ''}`, 'This puzzle’s logic as a graph'));
  }

  function spotPage(rec, editing) {
    const s = findSpot(rec, view.id);
    if (!s) { view.page = 'list'; return listPage(rec, editing); }
    const set = (label, fn) => edit(label, r => { const x = findSpot(r, s.id); if (!x) return false; return fn(x, r); });
    const placing = host.placing() === s.id;
    const others = rec.spots.filter(x => x.id !== s.id);
    const blocks = (current.objects || []).filter(o => o.block);
    const blockAssets = [...new Map(blocks.map(o => [o.asset, host.assetName(o.asset)])).entries()];
    const users = rec.rules.filter(r => r.when.spots.includes(s.id));
    const nudge = d => btn(d > 0 ? `+${d}` : `−${-d}`, () => set('Move spot', x => { x.dx = Math.round((x.dx + d) * 100) / 100; }), '', `Move ${d > 0 ? 'right' : 'left'} ${Math.abs(d)} m`);
    const nudges = el('div', { class: 'sidescroll-story-nudge' }, nudge(-0.5), nudge(-0.1),
      numberField(s.dx, -200, 200, 0.1, v => set('Move spot', x => { x.dx = v; }), !editing), nudge(0.1), nudge(0.5));
    for (const b of nudges.querySelectorAll('button')) b.disabled = !editing;
    const missing = PL.spotMissing(rec, s);
    return [
      backBar('Spots and rules'),
      el('div', { class: 'sidescroll-seq-header pzl-name' },
        textField(s.name, v => set('Rename spot', x => { x.name = v.trim() || x.name; }), { placeholder: 'Spot name', disabled: !editing })),
      missing.length ? el('p', { class: 'sidescroll-story-help missing', text: `Still to choose: ${missing.join(', ')}` }) : null,
      field('Where', 'pzl.where',
        segmented([['floor', 'On the floor'], ['stack', 'Stacked on…']], s.mode, v => set('Change spot', x => {
          if (v === x.mode) return false;
          x.mode = v;
          if (v === 'stack' && !x.on) { const base = others.find(o => o.mode !== 'stack') || others[0]; if (base) x.on = base.id; }
        }), !editing),
        s.mode === 'stack' ? (others.length
          ? select_([['', 'Choose the spot it sits on…'], ...others.map(o => [o.id, `${KIND[o.mode]} ${o.name}`])], s.on, v => set('Change spot', x => { x.on = v || undefined; if (!v) delete x.on; }), !editing)
          : help('Add a floor spot first.')) : null),
      s.mode === 'floor' ? field('Position along the path (m)', 'pzl.place', nudges,
        row(btn(placing ? 'Cancel' : 'Move by tap', () => {
          if (placing) { host.placeByTap(null); render({ force: true }); return; }
          host.placeByTap(s.id, p => { set('Move spot', x => { x.dx = p.dx; }); host.hint(`${s.name} moved`); }); // along the path only: depth is Off the path
          host.hint('Tap the ground where the spot goes');
          render({ force: true });
        }, placing ? 'active' : '', ''),
        btn('To view centre', () => set('Move spot', x => { x.dx = host.viewDx(); })),
        btn('Show', () => host.lookAt(s.dx)))) : null,
      s.mode === 'floor' ? el('div', { class: 'pzl-grid' },
        field('Width (m)', null, numberField(s.width, 0.3, 8, 0.1, v => set('Resize spot', x => { x.width = v; }), !editing)),
        field('Depth (m)', null, numberField(s.depth, 0.3, 6, 0.1, v => set('Resize spot', x => { x.depth = v; }), !editing)),
        field('Off the path (m)', null, numberField(s.dz, -6, 6, 0.1, v => set('Move spot', x => { x.dz = v; }), !editing)))
        : field('Width (m)', null, numberField(s.width, 0.3, 8, 0.1, v => set('Resize spot', x => { x.width = v; }), !editing)),
      field('Accepts', 'pzl.accepts',
        segmented([['any', 'Any block'], ['asset', 'One kind'], ['object', 'One block']], s.accepts.kind, v => set('Change spot', x => {
          x.accepts = { kind: v };
          if (v === 'asset' && blockAssets.length === 1) x.accepts.asset = blockAssets[0][0];
        }), !editing),
        s.accepts.kind === 'asset' ? el('div', { class: 'pzl-pick' },
          select_([['', 'Choose a kind of block…'], ...blockAssets.map(([a, label]) => [a, label]),
            ...(s.accepts.asset && !blockAssets.some(([a]) => a === s.accepts.asset) ? [[s.accepts.asset, host.assetName(s.accepts.asset)]] : [])],
          s.accepts.asset, v => set('Change spot', x => { x.accepts = { kind: 'asset', ...(v ? { asset: v } : {}) }; }), !editing),
          editing ? btn('Other…', () => chooseAsset('Accepts which kind of block?', a => set('Change spot', x => { x.accepts = { kind: 'asset', asset: a }; }))) : null) : null,
        s.accepts.kind === 'object' ? (blocks.length
          ? select_([['', 'Choose a block…'], ...blocks.map(o => [o.id, o.label])], s.accepts.object, v => set('Change spot', x => { x.accepts = { kind: 'object', ...(v ? { object: v } : {}) }; }), !editing)
          : help('Add a block to this puzzle first (Contents → + Add Puzzle Piece).')) : null),
      s.mode === 'floor' ? field('Placing a block', 'pzl.snap',
        segmented([['snap', 'Snap onto it'], ['loose', 'Loose']], s.snap ? 'snap' : 'loose', v => set('Change spot', x => { x.snap = v === 'snap'; }), !editing)) : null,
      field('Used by', null, users.length
        ? el('div', { class: 'sidescroll-story-list pzl-list' }, users.map(r => el('div', { class: 'sidescroll-seq-item' },
          el('button', { type: 'button', class: 'sidescroll-seq-line', onclick: () => open('rule', r.id) }, sentenceNode(r)))))
        : el('div', {}, help('No rule waits for this spot yet.'), editing ? btn('+ Rule for this spot', () => addRule([s.id])) : null)),
      editing ? row(btn('+ Stacked spot on this', () => addSpot('stack', s.id)), btn('Remove spot', () => removeSpot(s.id), 'danger')) : null
    ];
  }

  // Choose an asset from the editor's picker (the asset browser's window).
  function chooseAsset(title, onPick) {
    const list = host.assets();
    if (!list.length) return;
    host.pick({ title, subtitle: 'Tap one to choose it', groupLabel: 'Assets',
      choices: list.map(a => ({ label: escapeHtml(a.name), thumb: '◇', description: a.group || '', onSelect: () => onPick(a.id) })) });
  }

  function conditionEditor(r, editing) {
    const c = r.condition;
    const multi = c && Array.isArray(c.flags);
    const mode = !c ? 'always' : c.when === 'unset' ? 'unset' : 'set';
    const set = fn => edit('Change rule', record => { const x = findRule(record, r.id); if (!x) return false; return fn(x); });
    if (multi) return field('Only', 'pzl.only', help(PL.conditionText(c)), editing ? btn('Always instead', () => set(x => { delete x.condition; })) : null);
    const listId = flagList();
    const input = el('input', { type: 'text', value: c?.flag || '', list: listId, maxlength: 40, placeholder: 'flag name', disabled: !editing });
    input.addEventListener('change', () => set(x => { const f = PL.flagName(input.value); if (!f) { delete x.condition; return; } x.condition = { flag: f, when: x.condition?.when === 'unset' ? 'unset' : 'set' }; }));
    return field('Only', 'pzl.only',
      segmented([['always', 'Always'], ['set', 'While a flag is set'], ['unset', 'While it isn’t']], mode, v => set(x => {
        if (v === 'always') { delete x.condition; return; }
        x.condition = { flag: x.condition?.flag || PL.flagName(input.value) || '', when: v };
        if (!x.condition.flag) { delete x.condition; host.hint('Type the flag’s name first'); }
      }), !editing),
      mode !== 'always' || editing ? input : null);
  }

  function actionEditor(r, a, index, editing) {
    const set = (label, fn) => edit(label, record => { const x = findRule(record, r.id); const act = x?.do[index]; if (!act) return false; return fn(act, x); });
    const objects = current.objects || [];
    const objectSelect = () => objects.length
      ? select_([['', 'Choose an object…'], ...objects.map(o => [o.id, o.label])], a.object, v => set('Change action', act => { act.object = v || undefined; if (!v) delete act.object; }), !editing)
      : help('Add objects to this puzzle first (Contents).');
    const body = [];
    if (a.type === 'think') body.push(textField(a.text, v => set('Change action', act => { act.text = v; }), { max: 200, placeholder: 'What the player thinks', disabled: !editing }));
    if (a.type === 'flag') {
      const input = el('input', { type: 'text', value: a.flag || '', list: flagList(), maxlength: 40, placeholder: 'flag name', disabled: !editing });
      input.addEventListener('change', () => set('Change action', act => { act.flag = PL.flagName(input.value) || undefined; if (!act.flag) delete act.flag; }));
      body.push(segmented([['set', 'Set'], ['clear', 'Clear']], a.value === false ? 'clear' : 'set', v => set('Change action', act => { act.value = v === 'set'; }), !editing), input);
    }
    if (a.type === 'hide') body.push(objectSelect());
    if (a.type === 'swap') body.push(objectSelect(), el('div', { class: 'pzl-pick' },
      el('span', { class: a.asset ? '' : 'missing', text: a.asset ? `→ ${host.assetName(a.asset)}` : '→ choose what it changes to' }),
      editing ? btn('Choose…', () => chooseAsset('Changes to which asset?', name => set('Change action', act => { act.asset = name; }))) : null));
    if (a.type === 'mech') {
      const mechs = current.record.mechanisms || [];
      body.push(mechs.length ? select_([['', 'Choose a mechanism…'], ...mechs.map(m => [m.id, m.name])], a.mech, v => set('Change action', act => { if (v) act.mech = v; else delete act.mech; }), !editing)
        : help('No mechanisms yet (Mechanisms below the rules).'),
        segmented([['open', 'Open'], ['close', 'Close'], ['toggle', 'Open ⇄ close']], a.to || 'open', v => set('Change action', act => { act.to = v; }), !editing));
    }
    if (a.type === 'give') {
      const items = host.items();
      body.push(items.length ? select_([['', 'Choose an item…'], ...items.map(i => [i.id, i.label])], a.item, v => set('Change action', act => { act.item = v || undefined; if (!v) delete act.item; }), !editing)
        : help('No items yet (Asset Lab → Interactions → Into the bag).'));
    }
    const move = d => set('Reorder actions', (act, x) => { const to = index + d; if (to < 0 || to >= x.do.length) return false; x.do.splice(to, 0, x.do.splice(index, 1)[0]); });
    const def = PL.ACTIONS[a.type];
    return el('div', { class: `pzl-action${PL.actionMissing(a) ? ' is-missing' : ''}` },
      el('div', { class: 'pzl-action-head' },
        el('strong', { text: `${def.icon} ${def.label}` }),
        editing ? el('span', { class: 'pzl-action-tools' },
          btn('↑', () => move(-1), index === 0 ? 'hidden' : '', 'Earlier'),
          btn('↓', () => move(1), index === r.do.length - 1 ? 'hidden' : '', 'Later'),
          el('button', { type: 'button', class: 'sidescroll-seq-x', 'aria-label': 'Remove', onclick: () => edit('Remove action', record => { const x = findRule(record, r.id); if (!x) return false; x.do.splice(index, 1); }) }, '×')) : null),
      ...body);
  }

  function rulePage(rec, editing) {
    const r = findRule(rec, view.id);
    if (!r) { view.page = 'list'; return listPage(rec, editing); }
    const set = (label, fn) => edit(label, record => { const x = findRule(record, r.id); if (!x) return false; return fn(x); });
    return [
      backBar('Spots and rules'),
      el('div', { class: 'sidescroll-seq-header pzl-name' },
        textField(r.name, v => set('Rename rule', x => { x.name = v.trim() || x.name; }), { placeholder: 'Rule name', disabled: !editing })),
      el('p', { class: 'sidescroll-seq-sentence pzl-sentence' }, sentenceNode(r, '')),
      field('When', 'pzl.when', ...whenEditor(rec, r, editing, set)),
      conditionEditor(r, editing),
      field('Then', 'pzl.do',
        r.do.length ? el('div', { class: 'pzl-actions' }, r.do.map((a, i) => actionEditor(r, a, i, editing))) : help('Nothing happens yet: add what happens below.'),
        editing ? el('div', { class: 'sidescroll-seq-addbar pzl-add-actions' },
          Object.entries(window.SideScrollLogic.actionsFor('puzzle')).map(([type, def]) => btn(`+ ${def.label}`, () => addAction(r.id, type), '', ''))) : null),
      field('Runs', null, segmented([['once', 'Once per player'], ['every', 'Every time']], r.once === false ? 'every' : 'once',
        v => set('Change rule', x => { if (v === 'every') x.once = false; else delete x.once; }), !editing)),
      editing ? row(btn('Remove rule', () => removeRule(r.id), 'danger')) : null
    ];
  }
  // A rule's When (logic-core triggers for puzzles; spots are the areas).
  function whenEditor(rec, r, editing, set) {
    const L = window.SideScrollLogic, w = r.when, out = [];
    const offered = L.triggersFor('puzzle');
    out.push(select_(Object.entries(offered), w.type, v => set('Change rule', x => {
      if (x.when.type === v) return false;
      x.when = { type: v, spots: x.when.spots || [] };
      if (v === 'action' || v === 'use') x.when.label = 'Use';
    }), !editing));
    const spotSelect = () => (rec.spots.length
      ? select_([['', 'Choose a spot…'], ...rec.spots.map(sp => [sp.id, sp.name])], w.spot || '', v => set('Change rule', x => { if (v) x.when.spot = v; else delete x.when.spot; }), !editing)
      : el('div', {}, help('No spots yet: a spot is also an area the player can walk into.'), editing ? btn('+ Floor spot', () => addSpot('floor')) : null));
    const labelInput = () => {
      const input = el('input', { type: 'text', value: w.label || 'Use', maxlength: 14, disabled: !editing, 'aria-label': 'Action button reads' });
      input.addEventListener('change', () => set('Change rule', x => { x.when.label = input.value.trim() || 'Use'; }));
      return el('label', { class: 'pzl-inline' }, el('span', { text: 'Action button reads' }), input);
    };
    switch (w.type) {
      case 'spots':
        out.push(rec.spots.length
          ? el('div', { class: 'pzl-chips' }, rec.spots.map(sp => {
            const on = w.spots.includes(sp.id);
            return el('button', { type: 'button', class: on ? 'active' : '', 'aria-pressed': String(on), disabled: !editing, onclick: () => toggleRuleSpot(r.id, sp.id) }, `${on ? '✓ ' : ''}${sp.name}`);
          }))
          : el('div', {}, help('No spots yet.'), editing ? btn('+ Floor spot', () => addSpot('floor')) : null));
        break;
      case 'enter': case 'leave': out.push(spotSelect()); break;
      case 'action': out.push(spotSelect(), labelInput()); break;
      case 'use':
        out.push(select_([['', 'Anywhere in the puzzle'], ...current.objects.map(o => [o.id, `At ${o.label}`])], w.object || '',
          v => set('Change rule', x => { if (v) x.when.object = v; else delete x.when.object; }), !editing), labelInput());
        break;
      case 'finish':
        out.push(select_([['', 'Choose a rule…'], ...rec.rules.filter(x => x.id !== r.id).map(x => [x.id, x.name])], w.line || '',
          v => set('Change rule', x => { if (v) x.when.line = v; else delete x.when.line; }), !editing));
        break;
      case 'flag': {
        const input = el('input', { type: 'text', value: w.flag || '', list: flagList(), maxlength: 40, placeholder: 'flag name', disabled: !editing });
        input.addEventListener('change', () => set('Change rule', x => { const f = PL.flagName(input.value); if (f) x.when.flag = f; else delete x.when.flag; }));
        out.push(input, segmented([['set', 'is set'], ['cleared', 'is cleared']], w.value === false ? 'cleared' : 'set',
          v => set('Change rule', x => { if (v === 'cleared') x.when.value = false; else delete x.when.value; }), !editing));
        break;
      }
      default: break;
    }
    return out;
  }

  // ---- Render (only when something changed) ------------------------------------------------
  // The game calls this from its puzzle panel update (every frame while editing), so unforced
  // calls only look for changes a few times a second; edits and Undo force a redraw.
  let lastCheck = 0;
  function render({ force = false } = {}) {
    const now = performance.now();
    if (!force && now - lastCheck < 250) return;
    lastCheck = now;
    const active = host.active();
    if (!active) {
      if (logicPanel) logicPanel.classList.remove('pzl-page-open');
      return; // the graph keeps itself up to date while it is open (graph.loop)
    }
    current = host.current();
    if (!current?.record) { root.replaceChildren(); signature = ''; return; }
    const editing = canEdit();
    const sig = JSON.stringify([current.markerId, current.record, current.objects, view, editing, host.placing(), host.pivotTapping?.(), host.playing(), graph.isOpen()]);
    if (!force && sig === signature) return;
    signature = sig;
    const rec = current.record;
    if (view.page === 'spot' && !findSpot(rec, view.id)) { view.page = 'list'; view.id = null; }
    if (view.page === 'rule' && !findRule(rec, view.id)) { view.page = 'list'; view.id = null; }
    if (view.page === 'mech' && !findMech(rec, view.id)) { view.page = 'list'; view.id = null; host.previewMechanism(null); }
    if (view.page === 'mech' && !editing) host.previewMechanism(null);
    if (view.page !== 'mech') host.selectMech?.(null);
    host.selectSpot(view.page === 'spot' ? view.id : null);
    const content = view.page === 'spot' ? spotPage(rec, editing) : view.page === 'rule' ? rulePage(rec, editing) : view.page === 'mech' ? mechPage(rec, editing) : listPage(rec, editing);
    root.replaceChildren(...content.filter(Boolean));
    // A spot or rule page is the panel's next page: the older systems below step out of the way.
    if (logicPanel) logicPanel.classList.toggle('pzl-page-open', view.page !== 'list');
    graph.refresh();
  }

  // ---- The graph -------------------------------------------------------------------------
  const graph = (() => {
    const SIZE_KEY = 'sidescroll.puzzle.graph-view';
    let layer = null, isOpen = false, hidden = false, size = 'half', zoom = 1, menu = null, liveSig = '', raf = 0, lastSig = '';
    try { const saved = JSON.parse(sessionStorage.getItem(SIZE_KEY) || '{}'); if (['bar', 'half', 'full'].includes(saved.size)) size = saved.size; if (Number(saved.zoom) > 0) zoom = Math.min(1.6, Math.max(0.6, Number(saved.zoom))); } catch (_) {}
    const remember = () => { try { sessionStorage.setItem(SIZE_KEY, JSON.stringify({ size, zoom })); } catch (_) {} };
    const NODE_W = 168, NODE_H = 54, GAP_X = 54, GAP_Y = 12, TOP = 30, LEFT = 12;
    const COLS = ['Spots', 'Rules', 'Then', 'Results'];

    function ensure() {
      if (layer) return layer;
      layer = el('div', { class: 'pzl-graph', role: 'region', 'aria-label': 'Puzzle logic graph' });
      document.body.append(layer);
      layer.addEventListener('pointerdown', e => { if (menu && !menu.contains(e.target) && !e.target.closest('.pzl-node')) closeMenu(); });
      return layer;
    }
    function toggle() { isOpen ? close() : openGraph(); }
    function openGraph() { isOpen = true; hidden = false; ensure(); host.showSpots(true); lastSig = ''; refresh(); loop(); render({ force: true }); }
    function close() {
      isOpen = false; closeMenu();
      if (layer) layer.hidden = true;
      cancelAnimationFrame(raf); raf = 0;
      host.showSpots(false);
      document.body.classList.remove('pzl-graph-open');
      render({ force: true });
    }
    // With no puzzle to show (another editor scope, edit mode left) the graph steps away and
    // comes back by itself; it stays up while playing (▶ Play) and in a puzzle test.
    function hideForNow() { if (isOpen && !hidden) { hidden = true; if (layer) layer.hidden = true; closeMenu(); host.showSpots(false); document.body.classList.remove('pzl-graph-open'); } }
    function closeMenu() { menu?.remove(); menu = null; }

    function place(n) { return { x: LEFT + n.col * (NODE_W + GAP_X), y: TOP + n.row * (NODE_H + GAP_Y) }; }

    function refresh() {
      if (!isOpen || hidden || !layer || !current?.record) { if (layer && (!isOpen || hidden)) layer.hidden = true; return; }
      const editing = canEdit();
      const sig = JSON.stringify([current.markerId, current.record, current.objects, size, zoom, editing, view]);
      layer.hidden = false;
      document.body.classList.add('pzl-graph-open');
      layer.className = `pzl-graph size-${size}`;
      if (sig === lastSig) return;
      lastSig = sig; liveSig = '';
      closeMenu();
      const g = PL.graph(current.record, names());
      const sizeBtn = (k, label, title) => el('button', { type: 'button', class: size === k ? 'active' : '', title, 'aria-label': title,
        onclick: () => { size = k; sizeBeforePlay = null; remember(); lastSig = ''; refresh(); } }, label);
      const headBar = el('div', { class: 'pzl-graph-bar' },
        el('strong', { class: 'pzl-graph-title' }, `Logic · ${current.label}`, info('pzl.graph')),
        editing ? null : el('span', { class: 'pzl-graph-note', text: host.playing() ? 'playing · live' : 'Edit Puzzle to change' }),
        el('span', { class: 'pzl-graph-tools' },
          sizeBtn('bar', '▁', 'Bar'), sizeBtn('half', '▄', 'Half'), sizeBtn('full', '█', 'Full'),
          size !== 'bar' ? btn('−', () => { zoom = Math.max(0.6, Math.round((zoom - 0.1) * 10) / 10); remember(); lastSig = ''; refresh(); }, '', 'Zoom out') : null,
          size !== 'bar' ? btn('+', () => { zoom = Math.min(1.6, Math.round((zoom + 0.1) * 10) / 10); remember(); lastSig = ''; refresh(); }, '', 'Zoom in') : null,
          btn('✕', close, '', 'Close the graph')));
      if (size === 'bar') {
        // A strip: every spot and rule as a chip (live), tap opens its page.
        const strip = el('div', { class: 'pzl-graph-strip' },
          g.nodes.filter(n => n.kind === 'spot' || n.kind === 'rule' || n.kind === 'mech' || n.kind === 'solved').map(n => el('button', {
            type: 'button', class: `pzl-chip kind-${n.kind}${n.missing ? ' is-missing' : ''}`, 'data-node': n.id,
            onclick: () => { if (n.kind === 'spot') open('spot', n.ref); else if (n.kind === 'rule') open('rule', n.ref); else if (n.kind === 'mech') open('mech', n.ref); } },
          n.kind === 'spot' ? `▭ ${n.title}` : n.kind === 'rule' ? `⟶ ${n.title}` : n.kind === 'mech' ? `⟳ ${n.title}` : '★ Solved')));
        layer.replaceChildren(headBar, strip);
        applyLive(true);
        return;
      }
      const cols = 4;
      const rows = Math.max(1, ...g.nodes.map(n => n.row + 1));
      const width = LEFT * 2 + cols * NODE_W + (cols - 1) * GAP_X, height = TOP + rows * (NODE_H + GAP_Y) + 10;
      const canvas = el('div', { class: 'pzl-graph-canvas', style: `width:${width * zoom}px;height:${height * zoom}px;--z:${zoom}` });
      const svgNS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(svgNS, 'svg');
      svg.setAttribute('width', String(width * zoom)); svg.setAttribute('height', String(height * zoom));
      svg.setAttribute('viewBox', `0 0 ${width} ${height}`); svg.classList.add('pzl-graph-edges');
      const byId = new Map(g.nodes.map(n => [n.id, n]));
      for (const e of g.edges) {
        const a = byId.get(e.from), b = byId.get(e.to); if (!a || !b) continue;
        const pa = place(a), pb = place(b);
        let d;
        if (a.col === b.col) { // a stack: down the column's left edge
          const x = pa.x + 8; d = `M${x} ${pa.y + NODE_H} L${x} ${pb.y}`;
        } else if (a.col > b.col) { // a flag read back into a rule: under the boxes
          const x1 = pa.x, y1 = pa.y + NODE_H * 0.5, x2 = pb.x + NODE_W, y2 = pb.y + NODE_H * 0.5;
          d = `M${x1} ${y1} C${x1 - 40} ${y1 + 30} ${x2 + 40} ${y2 + 30} ${x2} ${y2}`;
        } else {
          const x1 = pa.x + NODE_W, y1 = pa.y + NODE_H * 0.5, x2 = pb.x, y2 = pb.y + NODE_H * 0.5, mid = (x1 + x2) / 2;
          d = `M${x1} ${y1} C${mid} ${y1} ${mid} ${y2} ${x2} ${y2}`;
        }
        const path = document.createElementNS(svgNS, 'path');
        path.setAttribute('d', d); path.setAttribute('class', `pzl-edge kind-${e.kind}`); path.dataset.from = e.from; path.dataset.to = e.to;
        svg.append(path);
      }
      canvas.append(svg);
      // Column headings, with + on the ones you can add to.
      COLS.forEach((title, i) => {
        const plus = editing && i === 0 ? btn('+', ev => { ev.stopPropagation(); addSpot('floor'); }, 'pzl-col-add', 'Add a floor spot')
          : editing && i === 1 ? btn('+', ev => { ev.stopPropagation(); addRule(); }, 'pzl-col-add', 'Add a rule') : null;
        canvas.append(el('div', { class: 'pzl-col-head', style: `left:${(LEFT + i * (NODE_W + GAP_X)) * zoom}px;width:${NODE_W * zoom}px` }, el('span', { text: title }), plus));
      });
      for (const n of g.nodes) {
        const p = place(n);
        const node = el('button', { type: 'button', class: `pzl-node kind-${n.kind}${n.missing ? ' is-missing' : ''}${(n.kind === 'spot' && view.page === 'spot' && view.id === n.ref) || (n.kind === 'rule' && view.page === 'rule' && view.id === n.ref) || (n.kind === 'mech' && view.page === 'mech' && view.id === n.ref) ? ' is-open' : ''}`,
          'data-node': n.id, style: `left:${p.x * zoom}px;top:${p.y * zoom}px;width:${NODE_W * zoom}px;height:${NODE_H * zoom}px` },
        el('strong', { text: `${n.icon ? `${n.icon} ` : n.kind === 'spot' ? '▭ ' : n.kind === 'rule' ? '⟶ ' : n.kind === 'solved' ? '★ ' : '⚑ '}${n.title}` }),
        el('small', { text: n.sub || '' }));
        node.addEventListener('click', ev => { ev.stopPropagation(); nodeMenu(n, node); });
        canvas.append(node);
      }
      const scroll = el('div', { class: 'pzl-graph-scroll' }, canvas);
      layer.replaceChildren(headBar, scroll);
      if (!g.nodes.length) scroll.append(el('p', { class: 'pzl-graph-empty', text: editing ? 'Nothing yet: + in Spots adds a spot, + in Rules a rule.' : 'No spots or rules yet.' }));
      applyLive(true);
    }

    // A box's choices, in a small menu by the box.
    function nodeMenu(n, node) {
      closeMenu();
      const editing = canEdit();
      const items = [];
      const rec = current.record;
      if (n.kind === 'spot') {
        items.push(['Open', () => open('spot', n.ref)]);
        items.push(['Show in the view', () => { const s = findSpot(rec, n.ref); const base = s && PL.stackBase(rec, s).base; if (base) host.lookAt(base.dx); }]);
        if (editing) {
          for (const r of rec.rules) items.push([`${r.when.spots.includes(n.ref) ? '✓ Sets off' : 'Connect to'} ${r.name}`, () => toggleRuleSpot(r.id, n.ref)]);
          items.push(['+ Rule for this spot', () => addRule([n.ref])]);
          items.push(['+ Stacked spot on this', () => addSpot('stack', n.ref)]);
          items.push(['Remove spot', () => removeSpot(n.ref), 'danger']);
        }
      } else if (n.kind === 'mech') {
        items.push(['Open', () => open('mech', n.ref)]);
        if (editing) items.push(['Remove mechanism', () => removeMechanism(n.ref), 'danger']);
      } else if (n.kind === 'rule') {
        items.push(['Open', () => open('rule', n.ref)]);
        if (editing) {
          for (const [type, def] of Object.entries(PL.ACTIONS)) items.push([`+ ${def.label}`, () => { addAction(n.ref, type); open('rule', n.ref); }]);
          items.push(['Remove rule', () => removeRule(n.ref), 'danger']);
        }
      } else if (n.kind === 'action') {
        items.push(['Open its rule', () => open('rule', n.ref)]);
        if (editing) items.push(['Remove this action', () => edit('Remove action', record => { const r = findRule(record, n.ref); if (!r) return false; r.do.splice(n.index, 1); }), 'danger']);
      } else {
        items.push([n.kind === 'solved' ? 'Solved: the puzzle counts as complete' : `Story flag “${n.title}”: sequences can wait for it`, null]);
      }
      menu = el('div', { class: 'pzl-menu', role: 'menu' }, items.map(([label, fn, cls]) => fn
        ? el('button', { type: 'button', class: cls || '', role: 'menuitem', onclick: ev => { ev.stopPropagation(); closeMenu(); fn(); } }, label)
        : el('p', { text: label })));
      layer.append(menu);
      const lr = layer.getBoundingClientRect(), nr = node.getBoundingClientRect();
      const left = Math.min(lr.width - 200, Math.max(4, nr.left - lr.left));
      const top = Math.min(lr.height - menu.offsetHeight - 4, Math.max(36, nr.bottom - lr.top + 4));
      menu.style.left = `${left}px`; menu.style.top = `${Math.max(36, top)}px`;
    }

    // Live: filled spots, fired rules, Solved, set flags. Writes only when something changed.
    function applyLive(forceWrite = false) {
      if (!layer || layer.hidden) return;
      const live = host.live();
      if (!live) return;
      const sig = JSON.stringify(live);
      if (!forceWrite && sig === liveSig) return;
      liveSig = sig;
      for (const node of layer.querySelectorAll('[data-node]')) {
        const id = node.dataset.node;
        if (id.startsWith('m:')) { // a mechanism: how open it is, as a bar along the box's foot
          const v = Number(live.mechs?.[id.slice(2)]) || 0;
          node.style.setProperty('--mech', String(v));
          node.classList.toggle('is-on', v > 0.02);
          node.classList.toggle('is-winding', live.winding === id.slice(2));
          continue;
        }
        const on = id.startsWith('s:') ? !!live.spots[id.slice(2)]
          : id.startsWith('r:') ? !!live.fired[id.slice(2)]
          : id.startsWith('a:') ? !!live.fired[id.split(':')[1]]
          : id === 'solved' ? live.solved
          : id.startsWith('f:') ? !!live.flags[id.slice(2)] : false;
        node.classList.toggle('is-on', on);
      }
      for (const path of layer.querySelectorAll('.pzl-edge')) {
        const from = path.dataset.from;
        const on = from.startsWith('s:') ? !!live.spots[from.slice(2)] : from.startsWith('r:') ? !!live.fired[from.slice(2)] : from.startsWith('a:') ? !!live.fired[from.split(':')[1]] : false;
        path.classList.toggle('is-on', on);
      }
    }
    let lastPull = 0, lastMode = '', sizeBeforePlay = null;
    function loop() {
      cancelAnimationFrame(raf);
      const tick = now => {
        if (!isOpen) { raf = 0; return; }
        if (!host.graphable()) hideForNow();
        else {
          if (hidden) { hidden = false; lastSig = ''; host.showSpots(true); }
          // Playing (▶ Play or a puzzle test) shrinks the graph to its Bar, so the game and its
          // controls stay clear; stopping brings the size back.
          const playing = host.playing(), mode = `${playing}:${canEdit()}`;
          if (mode !== lastMode) {
            if (playing && sizeBeforePlay === null) { sizeBeforePlay = size; size = 'bar'; }
            else if (!playing && sizeBeforePlay !== null) { size = sizeBeforePlay; sizeBeforePlay = null; }
            lastMode = mode; lastSig = '';
          }
          // Outside the Logic tab (playing, testing) nothing redraws the list, so look for a
          // different puzzle or changed logic a couple of times a second.
          if (!host.active() && now - lastPull > 400) {
            lastPull = now;
            const next = host.current();
            if (next && (next.markerId !== current?.markerId || JSON.stringify(next.record) !== JSON.stringify(current?.record))) { current = next; lastSig = ''; }
          }
          if (!lastSig) refresh();
          applyLive();
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }
    return { toggle, refresh, isOpen: () => isOpen, close };
  })();

  window.SideScrollPuzzleLogicEditor = Object.freeze({ render, open, setTry: v => { tryValue = Math.min(1, Math.max(0, Number(v) || 0)); }, openGraph: () => { if (!graph.isOpen()) graph.toggle(); }, closeGraph: () => graph.close() });
})();
