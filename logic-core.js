/* SideScroll logic core (window.SideScrollLogic) — stage 1 of docs/LOGIC_SYSTEM_PLAN.md.
 *
 * The shared vocabulary of puzzles and sequences, so both speak one language:
 * - flags and conditions (`flagName`, `normaliseCondition`, `conditionFlags`, `conditionMet`, `conditionText`);
 * - TRIGGERS — what a line can start from (`labels` per kind of piece that offers it), cleaned by `cleanWhen`,
 *   read by `whenParts`;
 * - ACTIONS — instant things a line can do (`pieces`; `step` = the event step that does the same), cleaned by
 *   `cleanAction`, read by `actionParts`; `actionStep` turns one into that step for a sequence line.
 * Pure: no DOM, no storage, no game state. Loads before sequence-data.js and puzzle-logic.js, which take
 * these from here (their own names for them still work). Tests: `node tools/test_logic.js`.
 * Adding a trigger, condition or action? Define it here, run it in the game, add a test (plan → section 6).
 */
(() => {
  'use strict';
  const flagName = v => String(v || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

  // ---- Conditions ----------------------------------------------------------------------
  // On story flags: {flag, when} (one flag, the original form) or, for several flags,
  // {flags:[…], match 'all'|'any', when}; when 'set' | 'unset'.
  function normaliseCondition(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const when = raw.when === 'unset' ? 'unset' : 'set';
    const list = [...new Set((Array.isArray(raw.flags) ? raw.flags : [raw.flag]).map(flagName).filter(Boolean))].slice(0, 12);
    if (!list.length) return null;
    if (list.length === 1) return { flag: list[0], when };
    return { flags: list, match: raw.match === 'any' ? 'any' : 'all', when };
  }
  const conditionFlags = condition => Array.isArray(condition?.flags) ? condition.flags : (condition?.flag ? [condition.flag] : []);
  // Against a player's flags; no condition is always met.
  function conditionMet(condition, flags) {
    const list = conditionFlags(condition);
    if (!list.length) return true;
    const want = condition.when !== 'unset', ok = f => !!flags?.[f] === want;
    return condition.match === 'any' ? list.some(ok) : list.every(ok);
  }
  // "only while bag-fixed is set", "only until a, b are all set" … ('' = no condition).
  function conditionText(c) {
    const flags = conditionFlags(c).filter(Boolean);
    if (!c || !flags.length) return '';
    const list = flags.join(', ');
    if (flags.length === 1) return `only while ${list} is ${c.when === 'unset' ? 'not set' : 'set'}`;
    if (c.when === 'unset') return c.match === 'all' ? `only until any of ${list} is set` : `only until ${list} are all set`;
    return c.match === 'any' ? `only while any of ${list} is set` : `only while ${list} are all set`;
  }

  // ---- Triggers (When …) ---------------------------------------------------------------------
  // id → {labels: {piece: label}}: which kinds of piece offer it, in their own words. Stage 2 gave
  // puzzles the sequence triggers (their spots are the areas) and both the flag *cleared* variant.
  const TRIGGERS = Object.freeze({
    load:   { labels: { sequence: 'The sequence starts', puzzle: 'The puzzle starts' } },
    enter:  { labels: { sequence: 'The player walks into a zone', puzzle: 'The player walks into a spot' } },
    leave:  { labels: { sequence: 'The player leaves a zone', puzzle: 'The player leaves a spot' } },
    action: { labels: { sequence: 'The player presses Action in a zone', puzzle: 'The player presses Action in a spot' } },
    use:    { labels: { puzzle: 'The player presses Action at an object' } },
    spots:  { labels: { puzzle: 'Spots are filled' } },
    finish: { labels: { sequence: 'Another line has finished', puzzle: 'Another rule has run' } },
    flag:   { labels: { sequence: 'A story flag is set or cleared', puzzle: 'A story flag is set or cleared' } }
  });
  const triggersFor = piece => Object.fromEntries(Object.entries(TRIGGERS).filter(([, t]) => t.labels[piece]).map(([k, t]) => [k, t.labels[piece]]));
  const AREA_FIELD = { sequence: 'zone', puzzle: 'spot' };
  const DEFAULT_WHEN = { sequence: 'enter', puzzle: 'spots' };
  // A line's When, cleaned. refs: {areas: Set (zone / spot ids), spots: Set (puzzle spots), lineId: RegExp,
  // objectOk: id → bool}. Areas are a sequence's zones and a puzzle's spots (field `zone` / `spot`).
  function cleanWhen(raw, piece, refs = {}) {
    const offered = triggersFor(piece);
    const w = raw && typeof raw === 'object' ? raw : {};
    const type = offered[w.type] ? w.type : DEFAULT_WHEN[piece];
    const out = { type };
    const field = AREA_FIELD[piece];
    if (type === 'enter' || type === 'leave' || type === 'action') {
      if (typeof w[field] === 'string' && refs.areas?.has(w[field])) out[field] = w[field];
      if (type === 'action') out.label = cleanLabel(w.label, piece === 'sequence' ? 'Talk' : 'Use');
    } else if (type === 'use') {
      if (typeof w.object === 'string' && (!refs.objectOk || refs.objectOk(w.object))) out.object = w.object;
      out.label = cleanLabel(w.label, 'Use');
    } else if (type === 'spots') {
      out.spots = [...new Set((Array.isArray(w.spots) ? w.spots : []).filter(id => refs.spots?.has(id)))];
      out.match = 'all';
    } else if (type === 'finish') {
      if (typeof w.line === 'string' && (!refs.lineId || refs.lineId.test(w.line))) out.line = w.line;
    } else if (type === 'flag') {
      const f = flagName(w.flag); if (f) out.flag = f;
      if (w.value === false) out.value = false; // cleared (absent = set)
    }
    return out;
  }
  function cleanLabel(v, fallback) {
    const t = typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 14) : '';
    return t || fallback;
  }
  // What a When still needs before it can fire ('' = complete).
  function whenMissing(w, piece) {
    const field = AREA_FIELD[piece];
    if ((w.type === 'enter' || w.type === 'leave' || w.type === 'action') && !w[field]) return piece === 'sequence' ? 'the zone' : 'the spot';
    if (w.type === 'spots' && !(w.spots || []).length) return 'the spots';
    if (w.type === 'finish' && !w.line) return piece === 'sequence' ? 'the line' : 'the rule';
    if (w.type === 'flag' && !w.flag) return 'the flag';
    return '';
  }
  // A When as sentence parts. names: {area(id), object(id), line(id), spots(ids) → label}.
  function whenParts(w, piece, names = {}) {
    const n = (v, fallback) => (v ? { text: v, strong: true } : { text: fallback, missing: true });
    const call = (fn, v) => (typeof fn === 'function' ? fn(v) : '');
    const area = n(call(names.area, w[AREA_FIELD[piece]]), piece === 'sequence' ? 'a zone' : 'a spot');
    switch (w.type) {
      case 'load': return [{ text: piece === 'sequence' ? 'When the sequence starts' : 'When the puzzle starts' }];
      case 'enter': return [{ text: 'When the player enters ' }, area];
      case 'leave': return [{ text: 'When the player leaves ' }, area];
      case 'action': return [{ text: `When the player presses ${w.label || 'Action'} in ` }, area];
      case 'use': return w.object ? [{ text: `When the player presses ${w.label || 'Use'} at ` }, n(call(names.object, w.object), 'an object')]
        : [{ text: `When the player presses ${w.label || 'Use'} in the puzzle` }];
      case 'spots': {
        const list = w.spots || [];
        return list.length ? [{ text: 'When ' }, { text: call(names.spots, list) || `${list.length} spots`, strong: true }, { text: list.length === 1 ? ' is filled' : ' are all filled' }]
          : [{ text: 'When ' }, { text: 'spots', missing: true }, { text: ' are filled' }];
      }
      case 'finish': return [{ text: 'After ' }, n(call(names.line, w.line), piece === 'sequence' ? 'another line' : 'another rule')];
      case 'flag': return [{ text: 'When ' }, n(w.flag, 'a flag'), { text: w.value === false ? ' is cleared' : ' is set' }];
      default: return [{ text: 'When …', missing: true }];
    }
  }

  // ---- Actions (do …) --------------------------------------------------------------------------
  // Instant actions, for both kinds of piece unless `pieces` says otherwise. `step` = the event step
  // that does the same (a sequence line's actions run as those steps, at its start).
  const BOTH = ['sequence', 'puzzle'];
  const ACTIONS = Object.freeze({
    think: { label: 'Think a line', icon: '💭', step: 'think', pieces: BOTH },
    flag:  { label: 'Set / clear a story flag', icon: '⚑', step: 'flag', pieces: BOTH },
    show:  { label: 'An object appears', icon: '◉', step: 'object', pieces: ['sequence'] },
    hide:  { label: 'An object disappears', icon: '⊘', step: 'object', pieces: BOTH },
    swap:  { label: 'An object changes to…', icon: '⇄', step: 'object', pieces: BOTH },
    give:  { label: 'Give an item', icon: '🎒', step: 'item', pieces: BOTH },
    mech:  { label: 'Move a mechanism', icon: '⟳', step: '', pieces: ['puzzle'] },
    solve: { label: 'The puzzle is solved', icon: '★', step: '', pieces: ['puzzle'] }
  });
  const actionsFor = piece => Object.fromEntries(Object.entries(ACTIONS).filter(([, a]) => a.pieces.includes(piece)));
  const MECH_TO = Object.freeze({ open: 'opens', close: 'closes', toggle: 'opens or closes' });
  const NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$/; // asset names, object / component ids, items
  const nameOr = v => (NAME.test(String(v || '')) ? String(v) : '');
  const MECH_ID = /^mc-[a-z0-9]{4,12}$/;
  // One action, cleaned (null = not an action this piece has).
  function cleanAction(raw, piece = 'puzzle') {
    if (!raw || typeof raw !== 'object' || !ACTIONS[raw.type] || !ACTIONS[raw.type].pieces.includes(piece)) return null;
    switch (raw.type) {
      case 'think': return { type: 'think', text: typeof raw.text === 'string' ? raw.text.replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').slice(0, 200) : '' };
      case 'flag': { const flag = flagName(raw.flag); return { type: 'flag', ...(flag ? { flag } : {}), value: raw.value !== false }; }
      case 'show': case 'hide': return { type: raw.type, ...(nameOr(raw.object) ? { object: raw.object } : {}) };
      case 'swap': return { type: 'swap', ...(nameOr(raw.object) ? { object: raw.object } : {}), ...(nameOr(raw.asset) ? { asset: raw.asset } : {}) };
      case 'give': return { type: 'give', ...(nameOr(raw.item) ? { item: raw.item } : {}) };
      case 'mech': return { type: 'mech', ...(typeof raw.mech === 'string' && MECH_ID.test(raw.mech) ? { mech: raw.mech } : {}), to: MECH_TO[raw.to] ? raw.to : 'open' };
      default: return { type: 'solve' };
    }
  }
  function actionMissing(a) {
    if (a.type === 'think' && !String(a.text || '').trim()) return 'the words';
    if (a.type === 'flag' && !a.flag) return 'the flag';
    if ((a.type === 'hide' || a.type === 'show' || a.type === 'swap') && !a.object) return 'the object';
    if (a.type === 'swap' && !a.asset) return 'what it changes to';
    if (a.type === 'give' && !a.item) return 'the item';
    if (a.type === 'mech' && !a.mech) return 'the mechanism';
    return '';
  }
  // A sequence line's action as the event step that does it (roles `do:<component id>`, read by the game).
  function actionStep(a) {
    switch (a.type) {
      case 'think': return { type: 'think', text: a.text || '', seconds: Math.max(2, Math.min(8, Math.round(String(a.text || '').length / 14 * 10) / 10)) };
      case 'flag': return a.flag ? { type: 'flag', flag: a.flag, value: a.value !== false } : null;
      case 'show': case 'hide': return a.object ? { type: 'object', actor: `do:${a.object}`, action: a.type } : null;
      case 'swap': return a.object && a.asset ? { type: 'object', actor: `do:${a.object}`, action: 'swap', asset: a.asset } : null;
      case 'give': return a.item ? { type: 'item', item: a.item, give: true, count: 1 } : null;
      default: return null;
    }
  }
  // An action as sentence parts: [{text, missing?}]. names: {object(id), asset(name), item(id), mech(id)} → label.
  function actionParts(a, names = {}) {
    const n = (v, fallback) => (v ? { text: v, strong: true } : { text: fallback, missing: true });
    const call = (fn, v) => (typeof fn === 'function' ? fn(v) : '');
    switch (a?.type) {
      case 'think': return [{ text: 'think ' }, String(a.text || '').trim() ? { text: `“${a.text.trim()}”` } : { text: '…', missing: true }];
      case 'flag': return [{ text: a.value === false ? 'clear ' : 'set ' }, n(a.flag, 'a flag')];
      case 'show': return [n(call(names.object, a.object), 'an object'), { text: ' appears' }];
      case 'hide': return [n(call(names.object, a.object), 'an object'), { text: ' disappears' }];
      case 'swap': return [n(call(names.object, a.object), 'an object'), { text: ' changes to ' }, n(call(names.asset, a.asset), 'something')];
      case 'give': return [{ text: 'give ' }, n(call(names.item, a.item), 'an item')];
      case 'mech': return [n(call(names.mech, a.mech), 'a mechanism'), { text: ` ${MECH_TO[a.to] || 'opens'}` }];
      default: return [{ text: 'the puzzle is solved' }];
    }
  }

  // ---- A whole line as a sentence (stage 2b: both editors, the list and the graph) ----------------
  // whenParts · condition → actions[, then extra] · every time. names: whenParts' and actionParts' names;
  // extra: parts the piece adds after its actions (a sequence line's event).
  function lineParts(line, piece, names = {}, extra = []) {
    const parts = whenParts(line.when || { type: DEFAULT_WHEN[piece] }, piece, names);
    const cond = conditionText(line.condition);
    if (cond) parts.push({ text: ` · ${cond}` });
    parts.push({ text: ' → ' });
    const acts = line.do || [];
    acts.forEach((a, i) => { if (i) parts.push({ text: ', ' }); parts.push(...actionParts(a, names)); });
    if (extra.length) { if (acts.length) parts.push({ text: ', then ' }); parts.push(...extra); }
    if (!acts.length && !extra.length) parts.push({ text: piece === 'sequence' ? 'choose an event or an action' : 'choose what happens', missing: true });
    if (line.once === false) parts.push({ text: ' · every time' });
    return parts;
  }

  window.SideScrollLogic = Object.freeze({
    lineParts,
    flagName, normaliseCondition, conditionFlags, conditionMet, conditionText,
    TRIGGERS, triggersFor, cleanWhen, whenMissing, whenParts, AREA_FIELD,
    ACTIONS, actionsFor, cleanAction, actionMissing, actionStep, MECH_TO, actionParts
  });
})();
