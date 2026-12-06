/* SideScroll logic core (window.SideScrollLogic) — stage 1 of docs/LOGIC_SYSTEM_PLAN.md.
 *
 * The shared vocabulary of puzzles and sequences, so both speak one language:
 * - flags and conditions (`flagName`, `normaliseCondition`, `conditionFlags`, `conditionMet`, `conditionText`);
 * - TRIGGERS — what a line can start from (`pieces` says which kind of piece offers it today);
 * - ACTIONS — instant things a line can do (`step` = the event step that does the same in a timed event),
 *   with `actionParts` to read one as a sentence.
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
  // id → {label, pieces}. Sequences' WHEN list and puzzle rules' "spots filled" are the same family;
  // stage 2 lets every piece use every trigger.
  const SEQ = ['sequence'], PUZ = ['puzzle'];
  const TRIGGERS = Object.freeze({
    load:   { label: 'The sequence starts', pieces: SEQ },
    enter:  { label: 'The player walks into a zone', pieces: SEQ },
    leave:  { label: 'The player leaves a zone', pieces: SEQ },
    action: { label: 'The player presses Action in a zone', pieces: SEQ },
    finish: { label: 'Another line’s event finishes', pieces: SEQ },
    flag:   { label: 'A story flag is set', pieces: SEQ },
    filled: { label: 'Spots are filled', pieces: PUZ }
  });
  const triggersFor = piece => Object.fromEntries(Object.entries(TRIGGERS).filter(([, t]) => t.pieces.includes(piece)).map(([k, t]) => [k, t.label]));

  // ---- Actions (do …) --------------------------------------------------------------------------
  // Instant actions. `step` = the event step type that does the same inside a timed event.
  const ACTIONS = Object.freeze({
    think: { label: 'Think a line', icon: '💭', step: 'think', pieces: PUZ },
    flag:  { label: 'Set / clear a story flag', icon: '⚑', step: 'flag', pieces: PUZ },
    hide:  { label: 'An object disappears', icon: '⊘', step: 'object', pieces: PUZ },
    swap:  { label: 'An object changes to…', icon: '⇄', step: 'object', pieces: PUZ },
    give:  { label: 'Give an item', icon: '🎒', step: 'item', pieces: PUZ },
    mech:  { label: 'Move a mechanism', icon: '⟳', step: '', pieces: PUZ },
    solve: { label: 'The puzzle is solved', icon: '★', step: '', pieces: PUZ }
  });
  const MECH_TO = Object.freeze({ open: 'opens', close: 'closes', toggle: 'opens or closes' });
  // An action as sentence parts: [{text, missing?}]. names: {object(id), asset(name), item(id), mech(id)} → label.
  function actionParts(a, names = {}) {
    const n = (v, fallback) => (v ? { text: v } : { text: fallback, missing: true });
    const call = (fn, v) => (typeof fn === 'function' ? fn(v) : '');
    switch (a?.type) {
      case 'think': return [{ text: 'think ' }, String(a.text || '').trim() ? { text: `“${a.text.trim()}”` } : { text: '…', missing: true }];
      case 'flag': return [{ text: a.value === false ? 'clear ' : 'set ' }, n(a.flag, 'a flag')];
      case 'hide': return [n(call(names.object, a.object), 'an object'), { text: ' disappears' }];
      case 'swap': return [n(call(names.object, a.object), 'an object'), { text: ' changes to ' }, n(call(names.asset, a.asset), 'something')];
      case 'give': return [{ text: 'give ' }, n(call(names.item, a.item), 'an item')];
      case 'mech': return [n(call(names.mech, a.mech), 'a mechanism'), { text: ` ${MECH_TO[a.to] || 'opens'}` }];
      default: return [{ text: 'the puzzle is solved' }];
    }
  }

  window.SideScrollLogic = Object.freeze({
    flagName, normaliseCondition, conditionFlags, conditionMet, conditionText,
    TRIGGERS, triggersFor, ACTIONS, MECH_TO, actionParts
  });
})();
