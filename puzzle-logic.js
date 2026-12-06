/* SideScroll · puzzle logic: spots and rules (docs/PUZZLE_LOGIC_PLAN.md, 30 Nov 2026).
 * Pure data helpers shared by the game (sidescroll.js) and the editor (puzzle-logic-editor.js).
 * A puzzle's spots and rules are one record in its `logic` array:
 *   {id:'logic-puzzle-rules', type:'puzzle-rules', spots:[spot], rules:[rule]}
 * spot: {id sp-…, name, mode 'floor'|'stack', dx (m from the marker), dz (m off the path),
 *        width, depth, on (stack: the spot it sits on), accepts:{kind 'any'|'asset'|'object',
 *        asset?, object?}, snap}
 * rule: {id pr-…, name, when:{type 'spots', spots:[spot ids], match 'all'}, condition? (flags,
 *        as sequences), do:[action]}
 * action: {type 'think', text} | {type 'flag', flag, value} | {type 'hide', object} |
 *         {type 'swap', object, asset} | {type 'give', item} | {type 'solve'}
 * mechanism (2 Dec, docs/content/puzzles/P05-castle-gate.md → stage 1): a value from 0 (closed) to
 *   1 (open) that moves parts. {id mc-…, name, parts:[{object, start 'placed'|'moved'}],
 *   driver:{kind 'wind', object (the winch), open (s to open fully), back (s to fall shut, 0 = stays),
 *   slot (action slot played while winding, '' = none)}}. How each part moves is its asset's
 *   Asset Lab → Moves; a part with start 'moved' is moved at 0 and as placed at 1.
 *   (5 Dec) A part may carry its own move, set up in the scene from the mechanism page, which wins over
 *   Asset Lab's: move {kind 'turn', px, py (pivot, m from the part's base centre as placed), from, to
 *   (degrees, + clockwise, at closed / open)} or {kind 'slide', fromX, fromY, toX, toY (m, at closed / open)}.
 *   (6 Dec, moving parts) The mechanism is the value; how it moves is its list of behaviours,
 *   `controls: [{id ct-…, kind, at, object?, open, back, close, slot, label, condition?}]` (any number):
 *   kind 'hold' (hold Action: opens over `open` s; let go: back to closed over `back` s, 0 = stays) |
 *   'tap' (tap Action: all the way open over `open` s / back shut over `close` s) | 'flag' (opens when
 *   `condition` becomes true, closes when it stops) | 'rules' (the speeds a rule's action
 *   {type 'mech', mech, to 'open'|'close'|'toggle'} moves it at). Where Action works (hold / tap):
 *   at 'object' (near `object`, any object, moving or not) or 'puzzle' (anywhere in the puzzle area).
 *   `label` is the Action button's word ('' = default). Parts are bound objects; a part may ride on another
 *   part (`parent`: its own move happens on top of the parent's). An older `driver` becomes controls[0].
 */
(() => {
  'use strict';
  const TYPE = 'puzzle-rules';
  const RECORD_ID = 'logic-puzzle-rules';
  const MAX = { spots: 24, rules: 24, actions: 12, mechanisms: 12, parts: 8, controls: 6 };
  const MODES = Object.freeze({ floor: 'On the floor', stack: 'Stacked on a spot' });
  const ACCEPTS = Object.freeze({ any: 'Any block', asset: 'One kind of block', object: 'One particular block' });
  const ACTIONS = Object.freeze({
    think: { label: 'Think a line', icon: '💭' },
    flag: { label: 'Set a story flag', icon: '⚑' },
    hide: { label: 'An object disappears', icon: '✕' },
    swap: { label: 'An object changes to…', icon: '⇄' },
    give: { label: 'Give an item', icon: '✦' },
    mech: { label: 'Move a mechanism', icon: '⟳' },
    solve: { label: 'The puzzle is solved', icon: '★' }
  });
  const Seq = () => window.SideScrollSequences || null;
  const flagName = v => (Seq()?.flagName ? Seq().flagName(v)
    : String(v || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40));
  const finite = (v, fallback) => { const n = Number(v); return Number.isFinite(n) ? n : fallback; };
  const clamp = (v, lo, hi, fallback) => Math.min(hi, Math.max(lo, finite(v, fallback)));
  const round = v => Math.round(v * 1000) / 1000;
  const text = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').slice(0, max) : '');
  const NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$/; // asset names, object ids, items
  const nameOr = v => (NAME.test(String(v || '')) ? String(v) : '');
  const ID = { spot: /^sp-[a-z0-9]{4,12}$/, rule: /^pr-[a-z0-9]{4,12}$/, mech: /^mc-[a-z0-9]{4,12}$/, control: /^ct-[a-z0-9]{4,12}$/ };
  const DRIVERS = Object.freeze({
    hold: { label: 'Hold Action', icon: '⟳', word: 'HOLD TO WIND' },
    tap: { label: 'Tap Action', icon: '⇅', word: 'USE' },
    flag: { label: 'A story flag', icon: '⚑', word: '' },
    rules: { label: 'Rules', icon: '⚙', word: '' }
  });
  const MECH_TO = Object.freeze({ open: 'opens', close: 'closes', toggle: 'opens or closes' });
  const SLOT = /^[a-z0-9][a-z0-9_-]{0,63}$/;

  function newId(prefix, taken = new Set()) {
    for (;;) {
      const id = `${prefix}-${Math.random().toString(36).slice(2, 10).padEnd(6, '0')}`;
      if (!taken.has(id)) return id;
    }
  }
  const idOr = (raw, pattern, prefix, taken) => {
    const id = typeof raw === 'string' && pattern.test(raw) && !taken.has(raw) ? raw : newId(prefix, taken);
    taken.add(id);
    return id;
  };

  function cleanSpot(raw, index, taken) {
    if (!raw || typeof raw !== 'object') return null;
    const accepts = raw.accepts && typeof raw.accepts === 'object' ? raw.accepts : {};
    const kind = ['asset', 'object'].includes(accepts.kind) ? accepts.kind : 'any';
    return {
      id: idOr(raw.id, ID.spot, 'sp', taken),
      name: text(raw.name, 40).trim() || `Spot ${index + 1}`,
      mode: raw.mode === 'stack' ? 'stack' : 'floor',
      dx: round(clamp(raw.dx, -200, 200, 0)),
      dz: round(clamp(raw.dz, -6, 6, 0)),
      width: round(clamp(raw.width, 0.3, 8, 1.2)),
      depth: round(clamp(raw.depth, 0.3, 6, 1.2)),
      ...(raw.mode === 'stack' && typeof raw.on === 'string' ? { on: raw.on } : {}),
      accepts: { kind, ...(kind === 'asset' && nameOr(accepts.asset) ? { asset: accepts.asset } : {}),
        ...(kind === 'object' && nameOr(accepts.object) ? { object: accepts.object } : {}) },
      snap: raw.snap !== false
    };
  }
  function cleanCondition(raw) {
    const s = Seq();
    if (s?.normaliseCondition) return s.normaliseCondition(raw);
    return null;
  }
  function cleanAction(raw) {
    if (!raw || typeof raw !== 'object' || !ACTIONS[raw.type]) return null;
    switch (raw.type) {
      case 'think': return { type: 'think', text: text(raw.text, 200) };
      case 'flag': { const flag = flagName(raw.flag); return { type: 'flag', ...(flag ? { flag } : {}), value: raw.value !== false }; }
      case 'hide': return { type: 'hide', ...(nameOr(raw.object) ? { object: raw.object } : {}) };
      case 'swap': return { type: 'swap', ...(nameOr(raw.object) ? { object: raw.object } : {}), ...(nameOr(raw.asset) ? { asset: raw.asset } : {}) };
      case 'give': return { type: 'give', ...(nameOr(raw.item) ? { item: raw.item } : {}) };
      case 'mech': return { type: 'mech', ...(typeof raw.mech === 'string' && ID.mech.test(raw.mech) ? { mech: raw.mech } : {}), to: MECH_TO[raw.to] ? raw.to : 'open' };
      default: return { type: 'solve' };
    }
  }
  function cleanRule(raw, index, taken, spotIds) {
    if (!raw || typeof raw !== 'object') return null;
    const when = raw.when && typeof raw.when === 'object' ? raw.when : {};
    const spots = [...new Set((Array.isArray(when.spots) ? when.spots : []).filter(id => spotIds.has(id)))];
    const out = {
      id: idOr(raw.id, ID.rule, 'pr', taken),
      name: text(raw.name, 40).trim() || `Rule ${index + 1}`,
      when: { type: 'spots', spots, match: 'all' },
      do: (Array.isArray(raw.do) ? raw.do : []).slice(0, MAX.actions).map(cleanAction).filter(Boolean)
    };
    const condition = cleanCondition(raw.condition);
    if (condition) out.condition = condition;
    return out;
  }
  function cleanPartMove(raw) {
    if (!raw || typeof raw !== 'object') return {};
    const m = v => round(clamp(v, -40, 40, 0)), a = (v, d) => round(clamp(v, -360, 360, d));
    if (raw.kind === 'turn') return { move: { kind: 'turn', px: m(raw.px), py: m(raw.py), from: a(raw.from, 0), to: a(raw.to, 90) } };
    if (raw.kind === 'slide') return { move: { kind: 'slide', fromX: m(raw.fromX), fromY: m(raw.fromY), toX: m(raw.toX), toY: round(clamp(raw.toY, -40, 40, 2)) } };
    return {};
  }
  function cleanMechanism(raw, index, taken) {
    if (!raw || typeof raw !== 'object') return null;
    const d = raw.driver && typeof raw.driver === 'object' ? raw.driver : {};
    const seen = new Set();
    const parts = (Array.isArray(raw.parts) ? raw.parts : []).map(p => (p && typeof p === 'object' && nameOr(p.object) && !seen.has(p.object)
      ? (seen.add(p.object), { object: p.object, start: p.start === 'moved' ? 'moved' : 'placed', ...cleanPartMove(p.move),
        ...(nameOr(p.parent) && p.parent !== p.object ? { parent: p.parent } : {}) }) : null)).filter(Boolean).slice(0, MAX.parts);
    // A parent must be another part here, and parents may not loop.
    const byObject = new Map(parts.map(p => [p.object, p]));
    for (const p of parts) {
      if (!p.parent) continue;
      if (!byObject.has(p.parent)) { delete p.parent; continue; }
      const chain = new Set([p.object]);
      for (let q = byObject.get(p.parent); q; q = q.parent ? byObject.get(q.parent) : null) {
        if (chain.has(q.object)) { delete p.parent; break; }
        chain.add(q.object);
      }
    }
    // An older single `driver` becomes the first control (its id from the mechanism's, so it stays the same).
    const legacyId = typeof raw.id === 'string' && ID.mech.test(raw.id) ? `ct-${raw.id.slice(3)}` : undefined;
    const rawControls = Array.isArray(raw.controls) ? raw.controls : (raw.driver && typeof raw.driver === 'object' ? [{ ...d, id: legacyId }] : []);
    const ctlTaken = new Set();
    const controls = rawControls.slice(0, MAX.controls).map(c => cleanControl(c, ctlTaken)).filter(Boolean);
    return {
      id: idOr(raw.id, ID.mech, 'mc', taken),
      name: text(raw.name, 40).trim() || `Mechanism ${index + 1}`,
      parts,
      controls
    };
  }
  function cleanControl(c, taken) {
    if (!c || typeof c !== 'object') return null;
    const kind = c.kind === 'wind' || c.kind === 'none' ? (c.kind === 'wind' ? 'hold' : 'rules') : (DRIVERS[c.kind] ? c.kind : 'hold');
    const condition = kind === 'flag' ? cleanCondition(c.condition) : null;
    const usable = kind === 'hold' || kind === 'tap';
    const at = usable ? (c.at === 'puzzle' ? 'puzzle' : 'object') : '';
    return {
      id: idOr(c.id, ID.control, 'ct', taken), kind,
      ...(usable ? { at } : {}),
      ...(at === 'object' && nameOr(c.object) ? { object: c.object } : {}),
      open: round(clamp(c.open, 0.2, 120, 6)), back: round(clamp(c.back, 0, 120, kind === 'hold' ? 4 : 0)),
      close: round(clamp(c.close, 0.2, 120, finite(c.open, 6))),
      slot: usable && typeof c.slot === 'string' && SLOT.test(c.slot) ? c.slot : '',
      label: usable ? text(c.label, 24).trim().toUpperCase() : '',
      ...(condition ? { condition } : {})
    };
  }
  // The puzzle-rules record, clean. Unknown spot references are dropped; a stacked spot whose
  // base is missing (or would loop) keeps no base, so the editor shows it as still to choose.
  function normalise(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const taken = new Set();
    const spots = (Array.isArray(src.spots) ? src.spots : []).slice(0, MAX.spots).map((s, i) => cleanSpot(s, i, taken)).filter(Boolean);
    const byId = new Map(spots.map(s => [s.id, s]));
    for (const s of spots) {
      if (s.mode !== 'stack') { delete s.on; continue; }
      const seen = new Set([s.id]);
      let base = byId.get(s.on), ok = !!base;
      while (ok && base.mode === 'stack') { if (seen.has(base.id)) { ok = false; break; } seen.add(base.id); base = byId.get(base.on); ok = !!base; }
      if (!ok) { s.mode = 'stack'; delete s.on; }
    }
    const spotIds = new Set(spots.map(s => s.id));
    const rules = (Array.isArray(src.rules) ? src.rules : []).slice(0, MAX.rules).map((r, i) => cleanRule(r, i, taken, spotIds)).filter(Boolean);
    const mechanisms = (Array.isArray(src.mechanisms) ? src.mechanisms : []).slice(0, MAX.mechanisms).map((m, i) => cleanMechanism(m, i, taken)).filter(Boolean);
    return { id: RECORD_ID, type: TYPE, spots, rules, mechanisms };
  }
  const empty = () => normalise(null);

  // A stacked spot's base on the floor and how many blocks up it is (1 = on one block).
  function stackBase(record, spot) {
    const byId = new Map(record.spots.map(s => [s.id, s]));
    let cur = spot, level = 0, guard = 0;
    while (cur && cur.mode === 'stack' && guard++ < 30) { cur = byId.get(cur.on); level += 1; }
    return cur && cur.mode !== 'stack' ? { base: cur, level } : { base: null, level };
  }

  // What is still to choose (amber in the editor).
  function spotMissing(record, s) {
    const out = [];
    if (s.mode === 'stack' && !s.on) out.push('the spot it sits on');
    if (s.accepts.kind === 'asset' && !s.accepts.asset) out.push('which kind of block');
    if (s.accepts.kind === 'object' && !s.accepts.object) out.push('which block');
    return out;
  }
  function actionMissing(a) {
    if (a.type === 'think' && !a.text.trim()) return 'the line';
    if (a.type === 'flag' && !a.flag) return 'the flag';
    if ((a.type === 'hide' || a.type === 'swap') && !a.object) return 'the object';
    if (a.type === 'swap' && !a.asset) return 'what it changes to';
    if (a.type === 'give' && !a.item) return 'the item';
    if (a.type === 'mech' && !a.mech) return 'the mechanism';
    return '';
  }
  function ruleMissing(r) {
    const out = [];
    if (!r.when.spots.length) out.push('the spots');
    if (!r.do.length) out.push('what happens');
    for (const a of r.do) { const m = actionMissing(a); if (m) out.push(m); }
    return out;
  }

  // Sentence parts for a rule: [{text, missing?}] — the editor turns them into spans.
  function controlMissing(c) {
    if ((c.kind === 'hold' || c.kind === 'tap') && c.at === 'object' && !c.object) return 'where Action works';
    if (c.kind === 'flag' && !c.condition) return 'the flag';
    return '';
  }
  function mechanismMissing(m) {
    const out = [];
    if (!m.controls.length) out.push('how it moves');
    for (const c of m.controls) { const x = controlMissing(c); if (x) out.push(x); }
    if (!m.parts.length) out.push('an object it moves');
    return out;
  }
  function controlSummary(c, names) {
    const where = c.at === 'puzzle' ? 'in the puzzle' : (c.object ? `at ${names.object(c.object) || '…'}` : 'at …');
    if (c.kind === 'hold') return `hold ${where} · ${c.back > 0 ? `falls back in ${c.back} s` : 'stays'}`;
    if (c.kind === 'tap') return `tap ${where}`;
    if (c.kind === 'flag') return (conditionText(c.condition) || 'when a flag…').replace(/^only while/, 'while');
    return 'from rules';
  }
  function mechanismSummary(m, names) {
    const how = m.controls.length ? m.controls.map(c => controlSummary(c, names)).join(' + ') : 'doesn’t move yet';
    return `${how} · ${m.parts.length} object${m.parts.length === 1 ? '' : 's'}`;
  }
  function conditionText(c) {
    const flags = Seq()?.conditionFlags ? Seq().conditionFlags(c) : [];
    if (!c || !flags.length) return '';
    const list = flags.join(', ');
    if (flags.length === 1) return `only while ${list} is ${c.when === 'unset' ? 'not set' : 'set'}`;
    if (c.when === 'unset') return c.match === 'all' ? `only until any of ${list} is set` : `only until ${list} are all set`;
    return c.match === 'any' ? `only while any of ${list} is set` : `only while ${list} are all set`;
  }
  function actionParts(a, names) {
    const n = (v, fallback) => (v ? { text: v } : { text: fallback, missing: true });
    switch (a.type) {
      case 'think': return [{ text: 'think ' }, a.text.trim() ? { text: `“${a.text.trim()}”` } : { text: '…', missing: true }];
      case 'flag': return [{ text: a.value === false ? 'clear ' : 'set ' }, n(a.flag, 'a flag')];
      case 'hide': return [n(names.object(a.object), 'an object'), { text: ' disappears' }];
      case 'swap': return [n(names.object(a.object), 'an object'), { text: ' changes to ' }, n(names.asset(a.asset), '…')];
      case 'give': return [{ text: 'give ' }, n(names.item(a.item), 'an item')];
      case 'mech': return [n(names.mech?.(a.mech), 'a mechanism'), { text: ` ${MECH_TO[a.to] || 'opens'}` }];
      default: return [{ text: 'the puzzle is solved' }];
    }
  }
  // names: {spot(id), object(id), asset(name), item(id)} → display names ('' when unknown).
  function ruleSentence(record, r, names) {
    const spots = r.when.spots.map(id => record.spots.find(s => s.id === id)?.name).filter(Boolean);
    const parts = [{ text: 'When ' }];
    if (!spots.length) parts.push({ text: 'the spots', missing: true });
    else spots.forEach((s, i) => { if (i) parts.push({ text: i === spots.length - 1 ? ' and ' : ', ' }); parts.push({ text: s, strong: true }); });
    parts.push({ text: spots.length > 1 ? ' are filled' : ' is filled' });
    const cond = conditionText(r.condition);
    if (cond) parts.push({ text: ` · ${cond}` });
    parts.push({ text: ' → ' });
    if (!r.do.length) parts.push({ text: 'choose what happens', missing: true });
    r.do.forEach((a, i) => { if (i) parts.push({ text: ', ' }); parts.push(...actionParts(a, names)); });
    return parts;
  }
  function spotSummary(record, s, names) {
    const where = s.mode === 'stack'
      ? `on ${record.spots.find(x => x.id === s.on)?.name || '…'}`
      : `floor · ${s.width.toFixed(1)} m`;
    const what = s.accepts.kind === 'any' ? 'any block'
      : s.accepts.kind === 'asset' ? (names.asset(s.accepts.asset) || '…') : (names.object(s.accepts.object) || '…');
    return `${where} · ${what}${s.mode === 'floor' && !s.snap ? ' · loose' : ''}`;
  }

  // ---- The graph: columns in order of action -----------------------------------------
  // spots → rules → actions → results (flags, Solved). Nothing about positions is stored.
  function graph(record, names) {
    const nodes = [], edges = [];
    const add = n => { nodes.push(n); return n; };
    const spots = record.spots.slice().sort((a, b) => {
      const ba = stackBase(record, a), bb = stackBase(record, b);
      const xa = ba.base ? ba.base.dx : a.dx, xb = bb.base ? bb.base.dx : b.dx;
      return xa - xb || ba.level - bb.level;
    });
    spots.forEach((s, row) => add({ id: `s:${s.id}`, kind: 'spot', ref: s.id, col: 0, row, title: s.name,
      sub: spotSummary(record, s, names), missing: spotMissing(record, s).length > 0 }));
    for (const s of spots) if (s.mode === 'stack' && s.on) edges.push({ from: `s:${s.on}`, to: `s:${s.id}`, kind: 'stack' });
    (record.mechanisms || []).forEach((m, i) => add({ id: `m:${m.id}`, kind: 'mech', ref: m.id, col: 0, row: spots.length + i, title: m.name,
      sub: mechanismSummary(m, names), icon: (DRIVERS[m.controls[0]?.kind] || DRIVERS.hold).icon, missing: mechanismMissing(m).length > 0 }));
    let actionRow = 0;
    const results = new Map();
    record.rules.forEach((r, row) => {
      const ruleNode = add({ id: `r:${r.id}`, kind: 'rule', ref: r.id, col: 1, row, title: r.name,
        sub: `${r.when.spots.length ? `all ${r.when.spots.length} filled` : 'no spots yet'}${r.condition ? ` · ${conditionText(r.condition)}` : ''}`,
        missing: ruleMissing(r).length > 0 });
      for (const sid of r.when.spots) edges.push({ from: `s:${sid}`, to: ruleNode.id, kind: 'when' });
      const firstRow = actionRow;
      r.do.forEach((a, i) => {
        const id = `a:${r.id}:${i}`;
        add({ id, kind: 'action', ref: r.id, index: i, col: 2, row: actionRow++, title: ACTIONS[a.type].label,
          sub: actionParts(a, names).map(p => p.text).join(''), icon: ACTIONS[a.type].icon, missing: !!actionMissing(a) });
        edges.push({ from: ruleNode.id, to: id, kind: 'do' });
        if (a.type === 'mech' && a.mech && (record.mechanisms || []).some(m => m.id === a.mech)) edges.push({ from: id, to: `m:${a.mech}`, kind: 'sets' });
        const key = a.type === 'flag' && a.flag ? `f:${a.flag}` : a.type === 'solve' ? 'solved' : '';
        if (key) {
          if (!results.has(key)) results.set(key, add({ id: key, kind: a.type === 'solve' ? 'solved' : 'flag', col: 3, row: results.size,
            title: a.type === 'solve' ? 'Solved' : a.flag, sub: a.type === 'solve' ? 'puzzle complete' : 'story flag' }));
          edges.push({ from: id, to: key, kind: a.type === 'flag' && a.value === false ? 'clears' : 'sets' });
        }
      });
      if (actionRow === firstRow) actionRow += 1; // a rule with no actions still takes a row
    });
    // Flags read by a rule's Only if (dashed into the rule).
    record.rules.forEach(r => {
      for (const f of Seq()?.conditionFlags ? Seq().conditionFlags(r.condition) : []) {
        const key = `f:${f}`;
        if (!results.has(key)) results.set(key, add({ id: key, kind: 'flag', col: 3, row: results.size, title: f, sub: 'story flag' }));
        edges.push({ from: key, to: `r:${r.id}`, kind: 'only' });
      }
    });
    return { nodes, edges };
  }

  window.SideScrollPuzzleLogic = Object.freeze({
    TYPE, RECORD_ID, MAX, MODES, ACCEPTS, ACTIONS, DRIVERS, MECH_TO,
    normalise, empty, newId, cleanAction, cleanControl, stackBase, flagName, mechanismMissing, mechanismSummary, controlMissing, controlSummary,
    spotMissing, ruleMissing, actionMissing, ruleSentence, actionParts, spotSummary, conditionText, graph
  });
})();
