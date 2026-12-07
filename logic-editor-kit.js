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
 *     items [{id, label}], mechs [{id, name}], chooseAsset(key, title, onPick), assetName(name),
 *     names (for logic-core sentences) }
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

  // ---- Only (a condition on story flags) ---------------------------------------------------
  // Always / while set / while not set, one or more flags, and with several: all or any.
  // write(condition | null) saves it. Also used for barriers and objects (Blocks, Can be taken).
  function conditionField(c, write, { title = 'Only', labels = ['Always', 'While flag is set', 'While flag is not set'], helpId = 'line.only', flags = [], editing = true } = {}) {
    const list = c ? L.conditionFlags(c) : [];
    const put = (fl, when, match) => {
      if (!when) return write(null);
      // Several flags: "set" defaults to all of them; "not set" to *any* not set (= until all are set).
      write(fl.length > 1 ? { flags: fl, match: match === 'any' || match === 'all' ? match : (when === 'unset' ? 'any' : 'all'), when } : { flag: fl[0] || '', when });
    };
    const parts = [el('span', { class: 'sidescroll-seq-label', 'data-help-anchor': '' }, title, helpId ? info(helpId) : null),
      segmented([['none', labels[0]], ['set', labels[1]], ['unset', labels[2]]], c ? c.when : 'none', v => {
        if (v === 'none') put([], null); else put(list.length ? list : [flags[0] || ''], v, c?.match);
      }, !editing)];
    if (c) {
      list.forEach((f, i) => parts.push(el('div', { class: 'sidescroll-seq-flagrow' },
        flagInput(f, v => { const next = [...list]; next[i] = v; put(next, c.when, c.match); }, flags, !editing),
        list.length > 1 && editing ? xBtn(() => put(list.filter((_, j) => j !== i), c.when, c.match), 'Remove this flag') : null)));
      // Worded by what it means: with "not set", any-not-set = until all of them are set.
      if (list.length > 1) parts.push(c.when === 'unset'
        ? segmented([['any', 'Until all of them are set'], ['all', 'Until any of them is set']], c.match === 'all' ? 'all' : 'any', v => put(list, c.when, v), !editing)
        : segmented([['all', 'All of them'], ['any', 'Any of them']], c.match === 'any' ? 'any' : 'all', v => put(list, c.when, v), !editing));
      if (list.length < 12 && editing) parts.push(btn('+ Another flag', () => put([...list, ''], c.when, c.match)));
    }
    return el('div', { class: 'sidescroll-story-field sidescroll-seq-condition' }, ...parts);
  }

  // ---- When ---------------------------------------------------------------------------------
  const defaultLabel = piece => (piece === 'sequence' ? 'Talk' : 'Use');
  function whenField(ctx) {
    const { piece, line, editing } = ctx;
    const w = line.when || { type: L.cleanWhen(null, piece).type };
    const field_ = L.AREA_FIELD[piece], areaWord = piece === 'sequence' ? 'zone' : 'spot';
    const set = (fn, label = 'Change line') => ctx.set(fn, label);
    const rows = [select_(Object.entries(L.triggersFor(piece)), w.type, v => set(x => {
      if (x.when?.type === v) return false;
      x.when = { type: v, ...(piece === 'puzzle' ? { spots: x.when?.spots || [] } : {}) };
      if (v === 'action' || v === 'use') x.when.label = defaultLabel(piece);
    }), !editing)];
    const none = text => el('div', {}, help(text), ctx.addArea && editing ? btn(`+ ${piece === 'sequence' ? 'Zone' : 'Floor spot'}`, ctx.addArea) : null);
    const areaSelect = () => ((ctx.areas || []).length
      ? select_([['', `Choose a ${areaWord}…`], ...ctx.areas.map(a => [a.id, `${piece === 'sequence' ? '⚑' : '▭'} ${a.name}`])], w[field_] || '',
        v => set(x => { if (v) x.when[field_] = v; else delete x.when[field_]; }), !editing)
      : none(piece === 'sequence' ? 'Add a zone to this sequence first (Components).' : 'No spots yet: a spot is also an area the player can walk into.'));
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
          : none('No spots yet.'));
        break;
      case 'finish':
        rows.push(select_([['', piece === 'sequence' ? 'Choose a line…' : 'Choose a rule…'], ...(ctx.lines || []).map(x => [x.id, x.name])], w.line || '',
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
    return conditionField(c, write, { flags: ctx.flags?.() || [], editing: ctx.editing });
  }

  // ---- Do (the line's own instant actions, logic-core ACTIONS) ------------------------------
  function newAction(type) {
    return type === 'flag' ? { type: 'flag', value: true } : type === 'think' ? { type: 'think', text: '' } : type === 'mech' ? { type: 'mech', to: 'open' } : { type };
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
        editing ? btn(a.asset ? 'Change…' : 'Choose…', () => ctx.chooseAsset(`line-do-${index}`, 'Changes to which asset?', name => set(act => { act.asset = name; }))) : null));
    } else if (a.type === 'give') {
      const items = ctx.items || [];
      fields.push(items.length ? select_([['', 'Choose an item…'], ...items.map(i => [i.id, i.label])], a.item, v => set(act => { if (v) act.item = v; else delete act.item; }), !editing)
        : help('No items yet (Asset Lab → Interactions → Into the bag).'));
    } else if (a.type === 'mech') {
      const mechs = ctx.mechs || [];
      fields.push(mechs.length ? select_([['', 'Choose a mechanism…'], ...mechs.map(m => [m.id, m.name])], a.mech, v => set(act => { if (v) act.mech = v; else delete act.mech; }), !editing)
        : help('No mechanisms yet (Mechanisms below the rules).'),
        segmented([['open', 'Open'], ['close', 'Close'], ['toggle', 'Open ⇄ close']], a.to || 'open', v => set(act => { act.to = v; }), !editing));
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
    el, btn, info, help, field, stack, segmented, select_, textField, flagInput, flagList, xBtn,
    sentence, sentenceNodes, conditionField, whenField, onlyField, doField, runsField, lineForm, flowArrows
  });
})();
