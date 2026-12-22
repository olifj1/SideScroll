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

  // ---- Values (stage 3) ------------------------------------------------------------------
  // What logic can read as a number. A value reference is {type, …}:
  //   counter {counter: id}  — one of the piece's counters (a sequence's counter component c-…, a puzzle's cn-…)
  //   mech    {mech: id}     — how open a puzzle mechanism is, 0–100 %
  //   spot    {spot: id}     — how many things stand in a puzzle spot
  //   item    {item: id}     — how many of an item the player has
  const BOTH_PIECES = ['sequence', 'puzzle'];
  const VALUES = Object.freeze({
    counter: { label: 'A counter', pieces: BOTH_PIECES },
    item:    { label: 'How many of an item the player has', pieces: BOTH_PIECES },
    mech:    { label: 'How open a mechanism is (%)', pieces: ['puzzle'] },
    // Areas (stage 4): a puzzle's areas (spots, sp-…) and a sequence's areas (zones, c-…) both count and weigh the
    // things standing in them (blocks, things the player put down); weight adds the player when she stands in it.
    // 1 while a mechanism is locked (a rule's Move a mechanism → Lock), else 0 (stage 5: the hook).
    locked:  { label: 'Whether a mechanism is locked (1 = locked)', pieces: ['puzzle'] },
    spot:    { label: 'How many things are in an area', pieces: BOTH_PIECES },
    weight:  { label: 'How heavy what is in an area is (kg)', pieces: BOTH_PIECES }
  });
  const valuesFor = piece => Object.fromEntries(Object.entries(VALUES).filter(([, v]) => v.pieces.includes(piece)).map(([k, v]) => [k, v.label]));
  const VALUE_REF = { counter: /^(c|cn)-[a-z0-9]{4,12}$/, mech: /^mc-[a-z0-9]{4,12}$/, locked: /^mc-[a-z0-9]{4,12}$/, spot: /^(sp|c)-[a-z0-9]{4,12}$/, weight: /^(sp|c)-[a-z0-9]{4,12}$/, item: /^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$/ };
  function cleanValue(raw) {
    if (!raw || typeof raw !== 'object' || !VALUES[raw.type]) return null;
    const id = raw[raw.type];
    return { type: raw.type, ...(typeof id === 'string' && VALUE_REF[raw.type].test(id) ? { [raw.type]: id } : {}) };
  }
  const valueRef = v => (v && v[v.type]) || '';
  // Comparisons: id → [symbol, words]. Words read "Stones is at least 3".
  const OPS = Object.freeze({ gte: ['≥', 'is at least'], lte: ['≤', 'is at most'], eq: ['=', 'is'], ne: ['≠', 'is not'], gt: ['>', 'is more than'], lt: ['<', 'is less than'] });
  const cleanOp = op => (OPS[op] ? op : 'gte');
  const cleanNumber = (v, lo = -9999, hi = 9999) => { const n = Number(v); return Number.isFinite(n) ? Math.round(Math.max(lo, Math.min(hi, n)) * 100) / 100 : 0; };
  function compareOp(v, op, n) {
    if (!Number.isFinite(v)) return false;
    switch (op) { case 'lte': return v <= n; case 'eq': return Math.abs(v - n) < 1e-6; case 'ne': return Math.abs(v - n) >= 1e-6; case 'gt': return v > n; case 'lt': return v < n; default: return v >= n; }
  }
  // A value as sentence parts. names: {counter(id), mech(id), spot(id), item(id)} → label.
  function valueParts(v, names = {}) {
    const n = (x, fallback) => (x ? { text: x, strong: true } : { text: fallback, missing: true });
    const call = (fn, x) => (typeof fn === 'function' && x ? fn(x) : '');
    switch (v?.type) {
      case 'counter': return [n(call(names.counter, v.counter), 'a counter')];
      case 'mech': return [n(call(names.mech, v.mech), 'a mechanism'), { text: ' (% open)' }];
      case 'locked': return [n(call(names.mech, v.locked), 'a mechanism'), { text: ' locked (1 / 0)' }];
      case 'spot': return [{ text: 'things in ' }, n(call(names.spot || names.area, v.spot), 'an area')];
      case 'weight': return [{ text: 'the weight in ' }, n(call(names.spot || names.area, v.weight), 'an area'), { text: ' (kg)' }];
      case 'item': return [{ text: 'the player’s ' }, n(call(names.item, v.item), 'item'), { text: ' count' }];
      default: return [{ text: 'a value', missing: true }];
    }
  }
  const valueMissing = v => (!v ? 'the value' : !valueRef(v) ? ({ counter: 'the counter', mech: 'the mechanism', locked: 'the mechanism', spot: 'the area', weight: 'the area', item: 'the item' })[v.type] : '');
  const PLAYING = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/; // a character id

  // ---- Conditions ----------------------------------------------------------------------
  // On story flags: {flag, when} (one flag, the original form) or, for several flags,
  // {flags:[…], match 'all'|'any', when}; when 'set' | 'unset'. Stage 3 adds (each optional, all must
  // hold): compare:[{value, op, n}] — values against numbers — and playing: character id (who is played).
  function normaliseCondition(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const out = {};
    const list = [...new Set((Array.isArray(raw.flags) ? raw.flags : [raw.flag]).map(flagName).filter(Boolean))].slice(0, 12);
    if (list.length === 1) Object.assign(out, { flag: list[0], when: raw.when === 'unset' ? 'unset' : 'set' });
    else if (list.length) Object.assign(out, { flags: list, match: raw.match === 'any' ? 'any' : 'all', when: raw.when === 'unset' ? 'unset' : 'set' });
    const compare = (Array.isArray(raw.compare) ? raw.compare : []).slice(0, 6)
      .map(c => ({ value: cleanValue(c?.value), op: cleanOp(c?.op), n: cleanNumber(c?.n) })).filter(c => c.value);
    if (compare.length) out.compare = compare;
    if (typeof raw.playing === 'string' && PLAYING.test(raw.playing)) out.playing = raw.playing;
    return Object.keys(out).length ? out : null;
  }
  const conditionFlags = condition => Array.isArray(condition?.flags) ? condition.flags : (condition?.flag ? [condition.flag] : []);
  // Against a player's flags and, for values and who is played, ctx {read(value) → number, playing (character id)};
  // without ctx those parts are not met. No condition is always met.
  function conditionMet(condition, flags, ctx = null) {
    if (!condition) return true;
    const list = conditionFlags(condition);
    if (list.length) {
      const want = condition.when !== 'unset', ok = f => !!flags?.[f] === want;
      if (!(condition.match === 'any' ? list.some(ok) : list.every(ok))) return false;
    }
    for (const c of condition.compare || []) if (!ctx?.read || !compareOp(Number(ctx.read(c.value)), c.op, c.n)) return false;
    if (condition.playing && ctx?.playing !== condition.playing) return false;
    return true;
  }
  // "only while bag-fixed is set", "only until a, b are all set", "only while x is set and Stones is at least 3
  // and Fox is played" … ('' = no condition). names: valueParts' names + character(id).
  function conditionText(c, names = {}) {
    if (!c) return '';
    const phrases = [];
    const flags = conditionFlags(c).filter(Boolean);
    if (flags.length) {
      const list = flags.join(', ');
      if (flags.length === 1) phrases.push(`while ${list} is ${c.when === 'unset' ? 'not set' : 'set'}`);
      else if (c.when === 'unset') phrases.push(c.match === 'all' ? `until any of ${list} is set` : `until ${list} are all set`);
      else phrases.push(c.match === 'any' ? `while any of ${list} is set` : `while ${list} are all set`);
    }
    for (const x of c.compare || []) phrases.push(`while ${valueParts(x.value, names).map(p => p.text).join('')} ${OPS[x.op]?.[1] || 'is'} ${x.n}`);
    if (c.playing) phrases.push(`while ${(typeof names.character === 'function' && names.character(c.playing)) || c.playing} is played`);
    if (!phrases.length) return '';
    return `only ${phrases.map((p, i) => (i ? p.replace(/^while /, '') : p)).join(' and ')}`;
  }

  // ---- Triggers (When …) ---------------------------------------------------------------------
  // id → {labels: {piece: label}}: which kinds of piece offer it, in their own words. Stage 2 gave
  // puzzles the sequence triggers (their spots are the areas) and both the flag *cleared* variant.
  const TRIGGERS = Object.freeze({
    load:   { labels: { sequence: 'The sequence starts', puzzle: 'The puzzle starts' } },
    enter:  { labels: { sequence: 'The player walks into an area', puzzle: 'The player walks into an area' } },
    leave:  { labels: { sequence: 'The player leaves an area', puzzle: 'The player leaves an area' } },
    action: { labels: { sequence: 'The player presses Action in an area', puzzle: 'The player presses Action in an area' } },
    use:    { labels: { puzzle: 'The player presses Action at an object' } },
    spots:  { labels: { puzzle: 'Areas are filled' } },
    // Every socket on the puzzle's socket hosts holds its own piece (stage 6: was Socket Completion).
    sockets: { labels: { puzzle: 'Every socket is filled' } },
    // The puzzle has been solved (a rule's "The puzzle is solved", or ⚑ Progress → Complete): its reward, say.
    solved: { labels: { puzzle: 'The puzzle is solved' } },
    finish: { labels: { sequence: 'Another line has finished', puzzle: 'Another rule has run' } },
    flag:   { labels: { sequence: 'A story flag is set or cleared', puzzle: 'A story flag is set or cleared' } },
    value:  { labels: { sequence: 'A value reaches a number', puzzle: 'A value reaches a number' } },
    timer:  { labels: { sequence: 'After some time', puzzle: 'After some time' } }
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
    } else if (type === 'value') {
      // Fires when the comparison becomes true (and at the start if it already is).
      const v = cleanValue(w.value); if (v) out.value = v;
      out.op = cleanOp(w.op); out.n = cleanNumber(w.n);
    } else if (type === 'timer') {
      // Game time (stops while the game is paused), from the piece starting or from another line running.
      out.seconds = Math.max(0.1, cleanNumber(w.seconds ?? 5, 0.1, 3600));
      if (w.repeat) out.repeat = true;
      if (typeof w.line === 'string' && (!refs.lineId || refs.lineId.test(w.line))) out.line = w.line;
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
    if (w.type === 'spots' && !(w.spots || []).length) return 'the areas';
    if (w.type === 'finish' && !w.line) return piece === 'sequence' ? 'the line' : 'the rule';
    if (w.type === 'flag' && !w.flag) return 'the flag';
    if (w.type === 'value') return valueMissing(w.value);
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
      case 'sockets': return [{ text: 'When every socket is filled' }];
      case 'solved': return [{ text: 'When the puzzle is solved' }];
      case 'finish': return [{ text: 'After ' }, n(call(names.line, w.line), piece === 'sequence' ? 'another line' : 'another rule')];
      case 'flag': return [{ text: 'When ' }, n(w.flag, 'a flag'), { text: w.value === false ? ' is cleared' : ' is set' }];
      case 'value': return [{ text: 'When ' }, ...valueParts(w.value, names), { text: ` ${OPS[w.op]?.[1] || 'is at least'} ${w.n ?? 0}` }];
      case 'timer': {
        const after = w.line ? [{ text: ' after ' }, n(call(names.line, w.line), piece === 'sequence' ? 'another line' : 'another rule')]
          : [{ text: piece === 'sequence' ? ' after the sequence starts' : ' after the puzzle starts' }];
        return w.repeat ? [{ text: `Every ${w.seconds} s` }, ...after] : [{ text: `${w.seconds} s` }, ...after];
      }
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
    // Stage 6 (was Completion Reward): the item lies on the ground for the player to pick up — `dx` m from the
    // puzzle's marker, or (no dx) just ahead of the player. One per puzzle at a time.
    place: { label: 'Put an item on the ground', icon: '✦', step: '', pieces: ['puzzle'] },
    count: { label: 'Change a counter', icon: '#', step: 'count', pieces: BOTH },
    dress: { label: 'Open dressing (change clothes)', icon: '👕', step: 'dress', pieces: ['sequence'] },
    mech:  { label: 'Move a mechanism', icon: '⟳', step: '', pieces: ['puzzle'] },
    solve: { label: 'The puzzle is solved', icon: '★', step: '', pieces: ['puzzle'] }
  });
  const actionsFor = piece => Object.fromEntries(Object.entries(ACTIONS).filter(([, a]) => a.pieces.includes(piece)));
  const MECH_TO = Object.freeze({ open: 'opens', close: 'closes', toggle: 'opens or closes', set: 'moves to', lock: 'locks where it is', unlock: 'unlocks' });
  const NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$/; // asset names, object / component ids, items
  const nameOr = v => (NAME.test(String(v || '')) ? String(v) : '');
  const MECH_ID = /^mc-[a-z0-9]{4,12}$/;
  const STATE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/; // an asset state (Asset Lab → States)
  // One action, cleaned (null = not an action this piece has).
  function cleanAction(raw, piece = 'puzzle') {
    if (!raw || typeof raw !== 'object' || !ACTIONS[raw.type] || !ACTIONS[raw.type].pieces.includes(piece)) return null;
    switch (raw.type) {
      case 'think': return { type: 'think', text: typeof raw.text === 'string' ? raw.text.replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').slice(0, 200) : '' };
      case 'flag': { const flag = flagName(raw.flag); return { type: 'flag', ...(flag ? { flag } : {}), value: raw.value !== false }; }
      case 'show': case 'hide': return { type: raw.type, ...(nameOr(raw.object) ? { object: raw.object } : {}) };
      case 'swap': return { type: 'swap', ...(nameOr(raw.object) ? { object: raw.object } : {}), ...(nameOr(raw.asset) ? { asset: raw.asset } : {}),
        ...(STATE.test(String(raw.state || '')) && raw.state !== 'base' ? { state: raw.state } : {}) };
      case 'give': return { type: 'give', ...(nameOr(raw.item) ? { item: raw.item } : {}) };
      case 'place': return { type: 'place', ...(nameOr(raw.item) ? { item: raw.item } : {}),
        ...(raw.dx !== undefined && raw.dx !== null && Number.isFinite(Number(raw.dx)) ? { dx: cleanNumber(raw.dx, -200, 200) } : {}) };
      case 'mech': {
        const to = MECH_TO[raw.to] ? raw.to : 'open';
        return { type: 'mech', ...(typeof raw.mech === 'string' && MECH_ID.test(raw.mech) ? { mech: raw.mech } : {}), to, ...(to === 'set' ? { n: cleanNumber(raw.n, 0, 100) } : {}) };
      }
      case 'count': return { type: 'count', ...(typeof raw.counter === 'string' && VALUE_REF.counter.test(raw.counter) ? { counter: raw.counter } : {}),
        op: raw.op === 'set' ? 'set' : 'add', n: cleanNumber(raw.n ?? 1) };
      // The wardrobe rows to offer (wardrobe.js row ids; none = every row with a choice).
      case 'dress': {
        const rows = [...new Set((Array.isArray(raw.rows) ? raw.rows : []).filter(r => /^[a-z][a-z0-9-]{0,30}$/.test(String(r))))].slice(0, 12);
        return { type: 'dress', ...(rows.length ? { rows } : {}) };
      }
      default: return { type: 'solve' };
    }
  }
  function actionMissing(a) {
    if (a.type === 'think' && !String(a.text || '').trim()) return 'the words';
    if (a.type === 'flag' && !a.flag) return 'the flag';
    if ((a.type === 'hide' || a.type === 'show' || a.type === 'swap') && !a.object) return 'the object';
    if (a.type === 'swap' && !a.asset) return 'what it changes to';
    if ((a.type === 'give' || a.type === 'place') && !a.item) return 'the item';
    if (a.type === 'mech' && !a.mech) return 'the mechanism';
    if (a.type === 'count' && !a.counter) return 'the counter';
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
      case 'count': return a.counter ? { type: 'count', actor: `do:${a.counter}`, op: a.op, n: a.n } : null;
      case 'dress': return { type: 'dress', rows: a.rows || [] };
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
      case 'swap': return [n(call(names.object, a.object), 'an object'), { text: ' changes to ' }, n(call(names.asset, a.asset), 'something'),
        ...(a.state ? [{ text: ` (${a.state})` }] : [])];
      case 'give': return [{ text: 'give ' }, n(call(names.item, a.item), 'an item')];
      case 'place': return [{ text: 'put ' }, n(call(names.item, a.item), 'an item'),
        { text: Number.isFinite(a.dx) ? ` on the ground (${a.dx} m from the marker)` : ' on the ground ahead of the player' }];
      case 'mech': return [n(call(names.mech, a.mech), 'a mechanism'), { text: ` ${MECH_TO[a.to] || 'opens'}${a.to === 'set' ? ` ${a.n ?? 0} %` : ''}` }];
      case 'count': {
        const c = n(call(names.counter, a.counter), 'a counter');
        if (a.op === 'set') return [{ text: 'set ' }, c, { text: ` to ${a.n}` }];
        return a.n < 0 ? [{ text: `take ${-a.n} from ` }, c] : [{ text: `add ${a.n} to ` }, c];
      }
      case 'dress': return [{ text: 'open dressing' }, ...(a.rows?.length ? [{ text: ` (${a.rows.map(r => call(names.dressRow, r) || r).join(', ')})` }] : [])];
      default: return [{ text: 'the puzzle is solved' }];
    }
  }

  // ---- A whole line as a sentence (stage 2b: both editors, the list and the graph) ----------------
  // whenParts · condition → actions[, then extra] · every time. names: whenParts' and actionParts' names;
  // extra: parts the piece adds after its actions (a sequence line's event).
  function lineParts(line, piece, names = {}, extra = []) {
    const parts = whenParts(line.when || { type: DEFAULT_WHEN[piece] }, piece, names);
    const cond = conditionText(line.condition, names);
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
    VALUES, valuesFor, cleanValue, valueRef, valueParts, valueMissing, OPS, compareOp, cleanNumber,
    lineParts,
    flagName, normaliseCondition, conditionFlags, conditionMet, conditionText,
    TRIGGERS, triggersFor, cleanWhen, whenMissing, whenParts, AREA_FIELD,
    ACTIONS, actionsFor, cleanAction, actionMissing, actionStep, MECH_TO, actionParts
  });
})();
