/* SideScroll logic editor kit (window.SideScrollLogicKit) — stage 2b of docs/LOGIC_SYSTEM_PLAN.md.
 *
 * One line editor for both kinds of piece: the Story tab's line pages (sequence-editor.js) and the
 * puzzle Logic tab's rule pages (puzzle-logic-editor.js) are built from these parts, in one order —
 * the sentence, When, Only, Do, (anything the page adds, e.g. a sequence line's event), Runs — with
 * the same wording, controls and ⓘ cards (`line.*` in editor-help.js). The vocabulary itself
 * (triggers, conditions, actions, sentences) is logic-core.js; this file only draws it.
 *
 * Each editor keeps its own way of saving. A part is given a context:
 *   { piece 'sequence'|'puzzle', line (read), editing, set(fn, label) — apply fn to the live line and
 *     save (fn may return false = no change), areas [{id, name}], addArea() (optional: shown when there
 *     are none), objects [{id, name}], lines [{id, name}] (the other lines), flags() → names,
 *     items [{id, label}], mechs [{id, name}], counters [{id, name, scope}], characters [{id, name}],
 *     chooseAsset(key, title, onPick), assetName(name) }
 * Also the graph's arrows (`flowArrows`), shared by the Story flow and the puzzle graph, which both
 * place their boxes with story-flow.js `layout`. Nothing here is stored.
 */
(() => {
  'use strict';
  const L = window.SideScrollLogic;
  if (!L) return;

  // ---- DOM helpers ---------------------------------------------------------------------
  const el = (tag, props = {}, ...children) => {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = value;
      else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
      else if (value === true) node.setAttribute(key, '');
      else if (value !== false && value !== null && value !== undefined) node.setAttribute(key, value);
    }
    for (const child of children.flat()) if (child !== null && child !== undefined && child !== false && child !== '') node.append(child);
    return node;
  };
  const btn = (label, onclick, cls = '', title = '') => el('button', { type: 'button', class: cls, onclick, ...(title ? { title, 'aria-label': title } : {}) }, label);
  const info = id => window.SideScrollHelp?.button(id) || null;
  const help = text => el('p', { class: 'sidescroll-story-help', text });
  const xBtn = (onclick, label = 'Remove', disabled = false) => el('button', { type: 'button', class: 'sidescroll-seq-x', 'aria-label': label, title: label, onclick, disabled }, '×');
  // A labelled block whose label carries an ⓘ (the card opens under it).
  const field = (label, helpId, ...controls) => el('div', { class: 'sidescroll-story-field' },
    el('span', { class: 'sidescroll-seq-label', 'data-help-anchor': '' }, label, helpId ? info(helpId) : null), ...controls);
  const stack = (...children) => el('div', { class: 'sidescroll-seq-stack' }, ...children);
  function segmented(options, value, onPick, disabled = false) {
    return el('div', { class: 'sidescroll-story-segmented', role: 'group' },
      options.map(([key, label]) => el('button', { type: 'button', class: String(key) === String(value) ? 'active' : '', disabled,
        'aria-pressed': String(String(key) === String(value)), onclick: () => onPick(key) }, label)));
  }
  function select_(options, value, onPick, disabled = false) {
    const node = el('select', { disabled }, options.map(([key, label]) => el('option', { value: key, selected: String(key) === String(value ?? '') }, label)));
    node.addEventListener('change', () => onPick(node.value));
    return node;
  }
  // Text saved when the field is left (one Undo step per edit, not per letter).
  function textField(value, onSave, { max = 40, placeholder = '', disabled = false, label = '' } = {}) {
    const input = el('input', { type: 'text', value: value ?? '', maxlength: max, placeholder, disabled, ...(label ? { 'aria-label': label } : {}) });
    input.addEventListener('change', () => onSave(input.value));
    return input;
  }
  // A number saved when the field is left; where it can go negative a ± button flips it (iPhone's number pad has no minus key).
  function numberField(value, onSave, { min = -9999, max = 9999, step = 1, disabled = false, label = '', unit = '' } = {}) {
    const fmt = n => String(Math.round((Number(n) || 0) * 100) / 100);
    const input = el('input', { type: 'number', min, max, step, value: fmt(value), inputmode: 'decimal', disabled, ...(label ? { 'aria-label': label } : {}) });
    const save = n => onSave(Math.min(max, Math.max(min, n)));
    input.addEventListener('change', () => { const n = Number(input.value); if (Number.isFinite(n)) save(n); });
    const flip = min < 0 && !disabled ? el('button', { type: 'button', class: 'pzl-sign', 'aria-label': 'Make negative / positive', onclick: () => {
      const n = -(Number(input.value) || 0); input.value = fmt(n); save(n);
    } }, '±') : null;
    return el('span', { class: 'pzl-number ss-logic-number' }, input, flip, unit ? el('small', { text: unit }) : null);
  }

  // ---- Values (logic stage 3) --------------------------------------------------------------
  // Every value this piece can read, for one select: ctx.counters, ctx.mechs, ctx.areas (a puzzle's spots), ctx.items.
  function valueChoices(ctx) {
    const L_ = L, list = [];
    const offered = L_.valuesFor(ctx.piece);
    if (offered.counter) for (const c of ctx.counters || []) list.push([`counter:${c.id}`, `# ${c.name}${c.scope === 'game' ? ' (whole game)' : ''}`]);
    if (offered.mech) for (const m of ctx.mechs || []) list.push([`mech:${m.id}`, `⟳ ${m.name} (% open)`], [`locked:${m.id}`, `🔒 ${m.name} locked (1 / 0)`]);
    if (offered.spot) for (const a of ctx.areas || []) list.push([`spot:${a.id}`, `▭ things in ${a.name}`], [`weight:${a.id}`, `⚖ weight in ${a.name} (kg)`]);
    if (offered.item) for (const i of ctx.items || []) list.push([`item:${i.id}`, `🎒 how many ${i.label}`]);
    return list;
  }
  const valueKey = v => (v ? `${v.type}:${L.valueRef(v)}` : '');
  const keyValue = k => { const i = String(k).indexOf(':'); return i > 0 ? { type: k.slice(0, i), [k.slice(0, i)]: k.slice(i + 1) } : null; };
  function valueSelect(ctx, v, onSet, disabled) {
    const choices = valueChoices(ctx);
    if (!choices.length) return help(ctx.piece === 'sequence' ? 'Nothing to read yet: add a counter or an area (Components), or an item.' : 'Nothing to read yet: add a counter, a mechanism or an area.');
    const known = choices.some(([k]) => k === valueKey(v));
    return select_([['', 'Choose a value…'], ...(v && !known && L.valueRef(v) ? [[valueKey(v), '? (removed)']] : []), ...choices], valueKey(v), k => onSet(k ? keyValue(k) : null), disabled);
  }
  const OP_CHOICES = Object.entries(L.OPS).map(([k, [sym, words]]) => [k, `${words} (${sym})`]);
  // value · comparison · number, as one row. onSet({value, op, n}).
  function compareRow(ctx, c, onSet, disabled) {
    const cur = { value: c?.value || null, op: c?.op || 'gte', n: c?.n ?? 1 };
    return el('div', { class: 'ss-logic-compare' },
      valueSelect(ctx, cur.value, v => onSet({ ...cur, value: v }), disabled),
      el('div', { class: 'ss-logic-compare-row' },
        select_(OP_CHOICES, cur.op, op => onSet({ ...cur, op }), disabled),
        numberField(cur.n, n => onSet({ ...cur, n }), { disabled, label: 'Number' })));
  }

  // Flag names: one shared suggestions list, refreshed whenever a flag field is drawn.
  function flagList(flags) {
    let list = document.getElementById('ss-logic-flags');
    if (!list) { list = el('datalist', { id: 'ss-logic-flags' }); document.body.append(list); }
    const names = [...new Set((flags || []).filter(Boolean))].sort();
    if (list.dataset.sig !== names.join('|')) { list.dataset.sig = names.join('|'); list.replaceChildren(...names.map(f => el('option', { value: f }))); }
    return 'ss-logic-flags';
  }
  function flagInput(value, onSet, flags, disabled = false) {
    const input = el('input', { type: 'text', value: value || '', placeholder: 'flag name, e.g. met-father', list: flagList(flags), maxlength: 40,
      autocapitalize: 'none', spellcheck: 'false', disabled });
    input.addEventListener('change', () => { input.value = L.flagName(input.value); onSet(input.value); });
    return input;
  }

  // ---- Sentences -------------------------------------------------------------------------
  // logic-core parts → nodes (names bold, anything still to choose in amber).
  const sentenceNodes = parts => parts.map(p => (p.missing ? el('b', { class: 'missing', text: p.text })
    : p.strong ? el('b', { text: p.text }) : p.node || document.createTextNode(p.text)));
  const sentence = parts => el('p', { class: 'sidescroll-seq-sentence' }, ...sentenceNodes(parts));

  // ---- Only (a condition) -----------------------------------------------------------------
  // Story flags (always / while set / while not set, one or more, all or any), then (stage 3, when the
  // context offers them) values compared with numbers and who is being played; all must hold.
  // write(condition | null) saves it. Also used for barriers and objects (Blocks, Can be taken).
  // opts.ctx: a line context (values to read: counters, mechs, areas, items; characters [{id, name}]).
  function conditionField(c, write, { title = 'Only', labels = ['Always', 'While flag is set', 'While flag is not set'], helpId = 'line.only', flags = [], editing = true, ctx = null } = {}) {
    const list = c ? L.conditionFlags(c) : [];
    const rest = () => ({ ...(c?.compare?.length ? { compare: c.compare } : {}), ...(c?.playing ? { playing: c.playing } : {}) });
    const flagPart = (fl, when, match) => (!when ? {} : fl.length > 1
      ? { flags: fl, match: match === 'any' || match === 'all' ? match : (when === 'unset' ? 'any' : 'all'), when } : { flag: fl[0] || '', when });
    const done = next => write(Object.keys(next).length ? next : null);
    // Several flags: "set" defaults to all of them; "not set" to *any* not set (= until all are set).
    const put = (fl, when, match) => done({ ...flagPart(fl, when, match), ...rest() });
    const mode = c?.when && (list.length || 'flag' in c || 'flags' in c) ? c.when : 'none';
    const parts = [el('span', { class: 'sidescroll-seq-label', 'data-help-anchor': '' }, title, helpId ? info(helpId) : null),
      // With values or a character chosen as well, the first choice only means "no flag".
      segmented([['none', ctx && (c?.compare?.length || c?.playing) ? 'No flag' : labels[0]], ['set', labels[1]], ['unset', labels[2]]], mode, v => {
        if (v === 'none') put([], null); else put(list.length ? list : [flags[0] || ''], v, c?.match);
      }, !editing)];
    if (mode !== 'none') {
      list.forEach((f, i) => parts.push(el('div', { class: 'sidescroll-seq-flagrow' },
        flagInput(f, v => { const next = [...list]; next[i] = v; put(next, c.when, c.match); }, flags, !editing),
        list.length > 1 && editing ? xBtn(() => put(list.filter((_, j) => j !== i), c.when, c.match), 'Remove this flag') : null)));
      // Worded by what it means: with "not set", any-not-set = until all of them are set.
      if (list.length > 1) parts.push(c.when === 'unset'
        ? segmented([['any', 'Until all of them are set'], ['all', 'Until any of them is set']], c.match === 'all' ? 'all' : 'any', v => put(list, c.when, v), !editing)
        : segmented([['all', 'All of them'], ['any', 'Any of them']], c.match === 'any' ? 'any' : 'all', v => put(list, c.when, v), !editing));
      if (list.length < 12 && editing) parts.push(btn('+ Another flag', () => put([...list, ''], c.when, c.match)));
    }
    if (ctx) {
      // Values compared with numbers (each must hold).
      const flagsNow = mode !== 'none' ? flagPart(list, c.when, c.match) : {};
      const compare = c?.compare || [];
      const putCompare = next => done({ ...flagsNow, ...(next.length ? { compare: next } : {}), ...(c?.playing ? { playing: c.playing } : {}) });
      compare.forEach((x, i) => parts.push(el('div', { class: 'sidescroll-seq-flagrow ss-logic-onlyrow' },
        compareRow(ctx, x, v => putCompare(compare.map((y, j) => (j === i ? v : y))), !editing),
        editing ? xBtn(() => putCompare(compare.filter((_, j) => j !== i)), 'Remove this comparison') : null)));
      if (editing && compare.length < 6) parts.push(btn('+ Compare a value', () => {
        const first = valueChoices(ctx)[0];
        putCompare([...compare, { value: first ? keyValue(first[0]) : { type: 'counter' }, op: 'gte', n: 1 }]);
      }));
      // Who is being played.
      const chars = ctx.characters || [];
      if (chars.length) parts.push(el('label', { class: 'pzl-inline' }, el('span', { text: 'Played as' }),
        select_([['', 'Anyone'], ...chars.map(ch => [ch.id, ch.name])], c?.playing || '', v => done({ ...flagsNow, ...(compare.length ? { compare } : {}), ...(v ? { playing: v } : {}) }), !editing)));
    }
    return el('div', { class: 'sidescroll-story-field sidescroll-seq-condition' }, ...parts);
  }

  // ---- When ---------------------------------------------------------------------------------
  const defaultLabel = piece => (piece === 'sequence' ? 'Talk' : 'Use');
  function whenField(ctx) {
    const { piece, line, editing } = ctx;
    const w = line.when || { type: L.cleanWhen(null, piece).type };
    const field_ = L.AREA_FIELD[piece], areaWord = 'area';
    const set = (fn, label = 'Change line') => ctx.set(fn, label);
    const rows = [select_(Object.entries(L.triggersFor(piece)), w.type, v => set(x => {
      if (x.when?.type === v) return false;
      x.when = { type: v, ...(piece === 'puzzle' ? { spots: x.when?.spots || [] } : {}) };
      if (v === 'action' || v === 'use') x.when.label = defaultLabel(piece);
      if (v === 'value') { const first = valueChoices(ctx)[0]; if (first) x.when.value = keyValue(first[0]); x.when.op = 'gte'; x.when.n = 1; }
      if (v === 'timer') x.when.seconds = 5;
    }), !editing)];
    const none = text => el('div', {}, help(text), ctx.addArea && editing ? btn('+ Area', ctx.addArea) : null);
    const areaSelect = () => ((ctx.areas || []).length
      ? select_([['', `Choose an ${areaWord}…`], ...ctx.areas.map(a => [a.id, `${piece === 'sequence' ? '⚑' : '▭'} ${a.name}`])], w[field_] || '',
        v => set(x => { if (v) x.when[field_] = v; else delete x.when[field_]; }), !editing)
      : none(piece === 'sequence' ? 'Add an area to this sequence first (Components).' : 'No areas yet: add one, then the player can walk into it.'));
    const labelInput = () => el('label', { class: 'pzl-inline' }, el('span', { text: 'Action button reads' }),
      textField(w.label || defaultLabel(piece), v => set(x => { x.when.label = v.trim() || defaultLabel(piece); }), { max: 14, disabled: !editing, label: 'Action button reads' }));
    switch (w.type) {
      case 'enter': case 'leave': rows.push(areaSelect()); break;
      case 'action': rows.push(areaSelect(), labelInput()); break;
      case 'use':
        rows.push(select_([['', 'Anywhere in the puzzle'], ...(ctx.objects || []).map(o => [o.id, `At ${o.name}`])], w.object || '',
          v => set(x => { if (v) x.when.object = v; else delete x.when.object; }), !editing), labelInput());
        break;
      case 'spots':
        rows.push((ctx.areas || []).length
          ? el('div', { class: 'pzl-chips' }, ctx.areas.map(sp => {
            const on = (w.spots || []).includes(sp.id);
            return el('button', { type: 'button', class: on ? 'active' : '', 'aria-pressed': String(on), disabled: !editing,
              onclick: () => set(x => { const list = x.when.spots ||= []; const i = list.indexOf(sp.id); if (i >= 0) list.splice(i, 1); else list.push(sp.id); }) },
            `${on ? '✓ ' : ''}${sp.name}`);
          }))
          : none('No areas yet.'));
        break;
      case 'finish':
        rows.push(select_([['', piece === 'sequence' ? 'Choose a line…' : 'Choose a rule…'], ...(ctx.lines || []).map(x => [x.id, x.name])], w.line || '',
          v => set(x => { if (v) x.when.line = v; else delete x.when.line; }), !editing));
        break;
      case 'value':
        rows.push(compareRow(ctx, { value: w.value, op: w.op, n: w.n }, c => set(x => { x.when.value = c.value || undefined; if (!c.value) delete x.when.value; x.when.op = c.op; x.when.n = c.n; }), !editing));
        break;
      case 'timer':
        rows.push(segmented([['once', 'Once, after'], ['repeat', 'Every']], w.repeat ? 'repeat' : 'once', v => set(x => { if (v === 'repeat') x.when.repeat = true; else delete x.when.repeat; }), !editing),
          numberField(w.seconds ?? 5, n => set(x => { x.when.seconds = n; }), { min: 0.1, max: 3600, step: 0.5, disabled: !editing, label: 'Seconds', unit: 's' }),
          select_([['', piece === 'sequence' ? 'counting from when the sequence starts' : 'counting from when the puzzle starts'],
            ...(ctx.lines || []).map(x => [x.id, `counting from when ${x.name} runs`])], w.line || '',
          v => set(x => { if (v) x.when.line = v; else delete x.when.line; }), !editing));
        break;
      case 'flag':
        rows.push(flagInput(w.flag, v => set(x => { if (v) x.when.flag = v; else delete x.when.flag; }), ctx.flags?.() || [], !editing),
          segmented([['set', 'is set'], ['cleared', 'is cleared']], w.value === false ? 'cleared' : 'set',
            v => set(x => { if (v === 'cleared') x.when.value = false; else delete x.when.value; }), !editing));
        break;
      default: break;
    }
    return field('When', 'line.when', stack(...rows));
  }

  // ---- Only ----------------------------------------------------------------------------------
  // ctx.condition / ctx.writeCondition (optional) override what is shown and how it is saved (the puzzle
  // editor keeps a just-chosen "While flag is set" whose flag isn't typed yet, which its save would drop).
  function onlyField(ctx) {
    const c = 'condition' in ctx ? ctx.condition : ctx.line.condition;
    const write = ctx.writeCondition || (next => ctx.set(x => { if (next) x.condition = next; else delete x.condition; }, 'Change line'));
    return conditionField(c, write, { flags: ctx.flags?.() || [], editing: ctx.editing, ctx });
  }

  // ---- Do (the line's own instant actions, logic-core ACTIONS) ------------------------------
  function newAction(type) {
    return type === 'flag' ? { type: 'flag', value: true } : type === 'think' ? { type: 'think', text: '' } : type === 'mech' ? { type: 'mech', to: 'open' }
      : type === 'count' ? { type: 'count', op: 'add', n: 1 } : { type };
  }
  function actionRow(ctx, a, index, count) {
    const { editing, piece } = ctx;
    const set = (fn, label = 'Change action') => ctx.set(x => { const act = x.do?.[index]; if (!act) return false; return fn(act, x); }, label);
    const objects = ctx.objects || [];
    const fields = [];
    const objectSelect = () => (objects.length
      ? select_([['', 'Choose an object…'], ...objects.map(o => [o.id, `${piece === 'sequence' ? '▢ ' : ''}${o.name}`])], a.object,
        v => set(act => { if (v) act.object = v; else delete act.object; }), !editing)
      : help(piece === 'sequence' ? 'Add an object to this sequence first (Components).' : 'Add objects to this puzzle first (Contents).'));
    if (a.type === 'think') fields.push(textField(a.text, v => set(act => { act.text = v; }), { max: 200, placeholder: 'What the player thinks', disabled: !editing }));
    else if (a.type === 'flag') fields.push(flagInput(a.flag, v => set(act => { if (v) act.flag = v; else delete act.flag; }), ctx.flags?.() || [], !editing),
      segmented([['set', 'Set it'], ['clear', 'Clear it']], a.value === false ? 'clear' : 'set', v => set(act => { act.value = v === 'set'; }), !editing));
    else if (a.type === 'show' || a.type === 'hide' || a.type === 'swap') {
      fields.push(objectSelect());
      if (a.type === 'swap') fields.push(el('div', { class: 'sidescroll-seq-item' },
        el('div', { class: `sidescroll-seq-current${a.asset ? '' : ' missing'}`, text: a.asset ? `→ ${ctx.assetName?.(a.asset) || a.asset}` : '→ choose what it changes to' }),
        editing ? btn(a.asset ? 'Change…' : 'Choose…', () => ctx.chooseAsset(`line-do-${index}`, 'Changes to which asset?', name => set(act => { act.asset = name; delete act.state; }))) : null));
      // Its look (Asset Lab → States): a repaired cart that has landed, say.
      const states = a.asset && ctx.assetStates ? ctx.assetStates(a.asset) : [];
      if (states.length || a.state) fields.push(select_([['', 'Its usual look'], ...[...new Set([...states, ...(a.state ? [a.state] : [])])].map(st => [st, `Look: ${st}`])], a.state || '',
        v => set(act => { if (v) act.state = v; else delete act.state; }), !editing));
    } else if (a.type === 'place') {
      const items = ctx.items || [];
      fields.push(items.length ? select_([['', 'Choose an item…'], ...items.map(i => [i.id, i.label])], a.item, v => set(act => { if (v) act.item = v; else delete act.item; }), !editing)
        : help('No items yet (Asset Lab → Interactions → Into the bag).'),
        segmented([['player', 'Ahead of the player'], ['here', 'At a place']], Number.isFinite(a.dx) ? 'here' : 'player', v => set(act => { if (v === 'here') act.dx = act.dx ?? 0; else delete act.dx; }), !editing),
        Number.isFinite(a.dx) ? numberField(a.dx, n => set(act => { act.dx = n; }), { min: -200, max: 200, step: 0.1, disabled: !editing, label: 'From the marker', unit: 'm' }) : null);
    } else if (a.type === 'give') {
      const items = ctx.items || [];
      fields.push(items.length ? select_([['', 'Choose an item…'], ...items.map(i => [i.id, i.label])], a.item, v => set(act => { if (v) act.item = v; else delete act.item; }), !editing)
        : help('No items yet (Asset Lab → Interactions → Into the bag).'));
    } else if (a.type === 'mech') {
      const mechs = ctx.mechs || [];
      fields.push(mechs.length ? select_([['', 'Choose a mechanism…'], ...mechs.map(m => [m.id, m.name])], a.mech, v => set(act => { if (v) act.mech = v; else delete act.mech; }), !editing)
        : help('No mechanisms yet (Mechanisms below the rules).'),
        segmented([['open', 'Open'], ['close', 'Close'], ['toggle', 'Open ⇄ close'], ['set', 'To…'], ['lock', 'Lock'], ['unlock', 'Unlock']], a.to || 'open', v => set(act => { act.to = v; if (v === 'set' && act.n === undefined) act.n = 50; }), !editing),
        a.to === 'set' ? numberField(a.n ?? 50, n => set(act => { act.n = n; }), { min: 0, max: 100, step: 5, disabled: !editing, label: 'How open', unit: '% open' }) : null);
    } else if (a.type === 'dress') {
      // Which wardrobe rows the player may change here (none ticked = all of them).
      const rows = ctx.dressRows || [], on = a.rows || [];
      fields.push(rows.length ? el('div', { class: 'pzl-chips' }, el('button', { type: 'button', class: on.length ? '' : 'active', 'aria-pressed': String(!on.length), disabled: !editing, onclick: () => set(act => { delete act.rows; }) }, `${on.length ? '' : '✓ '}Everything`),
        ...rows.map(r => el('button', { type: 'button', class: on.includes(r.id) ? 'active' : '', 'aria-pressed': String(on.includes(r.id)), disabled: !editing,
          onclick: () => set(act => { const list = act.rows ||= [], i = list.indexOf(r.id); if (i >= 0) list.splice(i, 1); else list.push(r.id); if (!list.length) delete act.rows; }) }, `${on.includes(r.id) ? '✓ ' : ''}${r.name}`)))
        : help('The player’s character has no wardrobe yet (Character Lab → 3D → Wardrobe).'));
    } else if (a.type === 'count') {
      const counters = ctx.counters || [];
      fields.push(counters.length ? select_([['', 'Choose a counter…'], ...counters.map(c => [c.id, `# ${c.name}`])], a.counter, v => set(act => { if (v) act.counter = v; else delete act.counter; }), !editing)
        : help(piece === 'sequence' ? 'Add a counter to this sequence first (Components).' : 'Add a counter to this puzzle first (Counters).'),
        el('div', { class: 'ss-logic-compare-row' },
          segmented([['add', 'Add'], ['set', 'Set to']], a.op === 'set' ? 'set' : 'add', v => set(act => { act.op = v; }), !editing),
          numberField(a.n ?? 1, n => set(act => { act.n = n; }), { disabled: !editing, label: a.op === 'set' ? 'Set to' : 'Add (− takes away)' })));
    }
    const move = d => ctx.set(x => { const to = index + d; if (!x.do || to < 0 || to >= x.do.length) return false; x.do.splice(to, 0, x.do.splice(index, 1)[0]); }, 'Reorder actions');
    const def = L.ACTIONS[a.type] || { icon: '', label: a.type };
    return el('div', { class: `sidescroll-seq-do${L.actionMissing(a) ? ' is-missing' : ''}` },
      el('div', { class: 'sidescroll-seq-do-head' }, el('strong', { text: `${def.icon} ${def.label}` }),
        editing ? el('span', { class: 'sidescroll-seq-do-tools' },
          count > 1 ? btn('↑', () => move(-1), index === 0 ? 'hidden' : '', 'Earlier') : null,
          count > 1 ? btn('↓', () => move(1), index === count - 1 ? 'hidden' : '', 'Later') : null,
          xBtn(() => ctx.set(x => { if (!x.do?.[index]) return false; x.do.splice(index, 1); if (ctx.piece === 'sequence' && !x.do.length) delete x.do; }, 'Remove action'))) : null),
      ...fields);
  }
  function doField(ctx) {
    const list = ctx.line.do || [];
    const kinds = L.actionsFor(ctx.piece);
    const add = ctx.editing && list.length < 12 ? select_([['', '+ Add an action…'], ...Object.entries(kinds).map(([k, d]) => [k, `${d.icon} ${d.label}`])], '', v => {
      if (!v) return;
      ctx.set(x => { (x.do ||= []).push(newAction(v)); }, 'Add action');
    }) : null;
    return field('Do', 'line.do', stack(
      list.length ? null : help(ctx.piece === 'sequence' ? 'Nothing straight away (the event below does the rest).' : 'Nothing happens yet: add what happens.'),
      ...list.map((a, i) => actionRow(ctx, a, i, list.length)), add));
  }

  // ---- Runs ------------------------------------------------------------------------------------
  function runsField(ctx) {
    return field('Runs', 'line.runs', segmented([['once', 'Once per player'], ['every', 'Every time']], ctx.line.once === false ? 'every' : 'once',
      v => ctx.set(x => { if ((x.once === false) === (v === 'every')) return false; if (v === 'every') x.once = false; else if (ctx.piece === 'sequence') x.once = true; else delete x.once; }, 'Change line'),
      !ctx.editing));
  }

  // ---- A whole line's form, in the one order --------------------------------------------------
  // extra: nodes the page adds after Do (a sequence line's event and its placeholders).
  function lineForm(ctx, extra = []) {
    return [whenField(ctx), onlyField(ctx), doField(ctx), ...extra.filter(Boolean), runsField(ctx)];
  }

  // ---- Graph arrows (one SVG under the boxes) ---------------------------------------------------
  // paths from story-flow.js layout(); dashed = "only while" / waits for; clears = red; loops = return arrows.
  let markerSeq = 0;
  function flowArrows(paths, w, h, z) {
    const NS = 'http://www.w3.org/2000/svg';
    const id = `ss-flow-${++markerSeq}`;
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'ss-flow-svg'); svg.setAttribute('width', w * z); svg.setAttribute('height', h * z);
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    const defs = document.createElementNS(NS, 'defs');
    for (const k of ['solid', 'dash', 'clear', 'loop']) {
      const m = document.createElementNS(NS, 'marker');
      Object.entries({ id: `${id}-${k}`, viewBox: '0 0 10 10', refX: '9', refY: '5', markerWidth: '7', markerHeight: '7', orient: 'auto-start-reverse' }).forEach(([a, v]) => m.setAttribute(a, v));
      const path = document.createElementNS(NS, 'path'); path.setAttribute('d', 'M1 1L9 5L1 9z'); path.setAttribute('class', `ss-flow-tip ${k}`);
      m.append(path); defs.append(m);
    }
    svg.append(defs);
    for (const a of paths) {
      const kind = a.kind === 'only' || a.kind === 'waits' ? 'dash' : a.kind === 'clears' ? 'clear' : a.loop ? 'loop' : 'solid';
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('d', a.d); path.setAttribute('class', `ss-flow-edge ${kind} e-${a.kind}`);
      path.setAttribute('data-from', a.from); path.setAttribute('data-to', a.to);
      path.setAttribute('marker-end', `url(#${id}-${kind})`);
      svg.append(path);
    }
    return svg;
  }

  window.SideScrollLogicKit = Object.freeze({
    el, btn, info, help, field, stack, segmented, select_, textField, numberField, flagInput, flagList, xBtn, valueChoices, valueSelect, compareRow,
    sentence, sentenceNodes, conditionField, whenField, onlyField, doField, runsField, lineForm, flowArrows
  });
})();
