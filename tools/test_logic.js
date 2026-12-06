#!/usr/bin/env node
// Tests for the shared logic of puzzles and sequences (docs/LOGIC_SYSTEM_PLAN.md).
// Usage: node tools/test_logic.js   (exits 1 on any failure)
// Loads logic-core.js, sequence-data.js and puzzle-logic.js as the game does, then checks the
// vocabulary, conditions, sentences, the clean-up of saved records (old shapes included) and the
// built-in content: every built-in sequence and puzzle record cleans up the same twice over.
'use strict';
const path = require('path');
const root = path.resolve(__dirname, '..');
const store = new Map();
global.window = global;
global.localStorage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
require(path.join(root, 'logic-core.js'));
require(path.join(root, 'sequence-data.js'));
require(path.join(root, 'puzzle-logic.js'));
const L = window.SideScrollLogic, Seq = window.SideScrollSequences, PL = window.SideScrollPuzzleLogic;

let failed = 0, passed = 0;
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function check(name, got, want) {
  if (eq(got, want)) { passed++; return; }
  failed++;
  console.log(`✗ ${name}\n    got:  ${JSON.stringify(got)}\n    want: ${JSON.stringify(want)}`);
}
const ok = (name, cond) => check(name, !!cond, true);
const text = parts => parts.map(p => p.text).join('');

// ---- The shared vocabulary is the one both sides use ------------------------------------------
check('sequence WHEN list', Seq.WHEN, {
  load: 'The sequence starts', enter: 'The player walks into a zone', leave: 'The player leaves a zone',
  action: 'The player presses Action in a zone', finish: 'Another line’s event finishes', flag: 'A story flag is set' });
ok('puzzle ACTIONS are the core ACTIONS', PL.ACTIONS === L.ACTIONS);
ok('sequence conditions are the core ones', Seq.normaliseCondition === L.normaliseCondition && Seq.conditionMet === L.conditionMet);
ok('puzzle conditionText is the core one', PL.conditionText === L.conditionText);
for (const [id, t] of Object.entries(L.TRIGGERS)) ok(`trigger ${id} has a label and pieces`, t.label && t.pieces.length);
for (const [id, a] of Object.entries(L.ACTIONS)) {
  ok(`action ${id} has a label and icon`, a.label && a.icon);
  if (a.step) ok(`action ${id}'s event step exists`, Seq.STEPS[a.step]);
  ok(`action ${id} cleans up`, PL.cleanAction({ type: id })?.type === id);
}

// ---- Flags and conditions ----------------------------------------------------------------------
check('flagName', L.flagName('  Gate  Open!! '), 'gate-open');
check('one flag', L.normaliseCondition({ flag: 'Bag Fixed' }), { flag: 'bag-fixed', when: 'set' });
check('several flags', L.normaliseCondition({ flags: ['a', 'B', 'a', ''], match: 'any', when: 'unset' }), { flags: ['a', 'b'], match: 'any', when: 'unset' });
check('no flags = no condition', L.normaliseCondition({ flags: [] }), null);
const flags = { a: true, b: false };
check('met: set', L.conditionMet({ flag: 'a', when: 'set' }, flags), true);
check('met: unset', L.conditionMet({ flag: 'b', when: 'unset' }, flags), true);
check('met: all', L.conditionMet({ flags: ['a', 'b'], match: 'all', when: 'set' }, flags), false);
check('met: any', L.conditionMet({ flags: ['a', 'b'], match: 'any', when: 'set' }, flags), true);
check('met: none', L.conditionMet(null, flags), true);
check('text: one', L.conditionText({ flag: 'a', when: 'unset' }), 'only while a is not set');
check('text: until all', L.conditionText({ flags: ['a', 'b'], match: 'any', when: 'unset' }), 'only until a, b are all set');
check('text: any', L.conditionText({ flags: ['a', 'b'], match: 'any', when: 'set' }), 'only while any of a, b is set');

// ---- Action sentences ------------------------------------------------------------------------------
const names = { object: id => ({ o1: 'Log' }[id] || ''), asset: n => n, item: id => id, mech: id => ({ 'mc-aaaa': 'Bridge' }[id] || '') };
check('think', text(L.actionParts({ type: 'think', text: ' Hmm ' }, names)), 'think “Hmm”');
check('clear flag', text(L.actionParts({ type: 'flag', flag: 'x', value: false }, names)), 'clear x');
check('swap', text(L.actionParts({ type: 'swap', object: 'o1', asset: 'log-b' }, names)), 'Log changes to log-b');
check('mech toggle', text(L.actionParts({ type: 'mech', mech: 'mc-aaaa', to: 'toggle' }, names)), 'Bridge opens or closes');
check('missing marked', L.actionParts({ type: 'hide' }, names)[0], { text: 'an object', missing: true });

// ---- Saved puzzle records, old shapes included -------------------------------------------------------
const rec = PL.normalise({
  rules: [{ id: 'pr-abcd', when: { spots: [] }, condition: { flag: 'Lift Down' }, do: [{ type: 'mech', mech: 'mc-abcd12', to: 'close' }, { type: 'nope' }] }],
  mechanisms: [
    { id: 'mc-abcd12', driver: { kind: 'wind', object: 'w', open: 3, back: 0 }, parts: [{ object: 'a', parent: 'b' }, { object: 'b', parent: 'a' }, { object: 'c', parent: 'zz' }] },
    { controls: [{ kind: 'none' }, { kind: 'tap', at: 'puzzle', label: 'pull' }] }
  ]
});
check('rule condition', rec.rules[0].condition, { flag: 'lift-down', when: 'set' });
check('rule actions (unknown dropped)', rec.rules[0].do, [{ type: 'mech', mech: 'mc-abcd12', to: 'close' }]);
check('old driver → one Hold control, same id every time', rec.mechanisms[0].controls,
  [{ id: 'ct-abcd12', kind: 'hold', at: 'object', object: 'w', open: 3, back: 0, close: 3, slot: '', label: '' }]);
check('parent loop broken, unknown parent dropped', rec.mechanisms[0].parts.map(p => p.parent || ''), ['', 'a', '']);
check('none → rules, tap anywhere', rec.mechanisms[1].controls.map(c => [c.kind, c.at || '', c.label]), [['rules', '', ''], ['tap', 'puzzle', 'PULL']]);
check('clean-up is stable', PL.normalise(rec), rec);

// ---- Built-in content cleans up the same twice over ---------------------------------------------------
require(path.join(root, 'project-defaults-data.js'));
const builtIn = window.SIDESCROLL_PROJECT_DEFAULTS?.storage || {};
let seqCount = 0, puzzleCount = 0;
const parse = v => { try { return JSON.parse(v); } catch (_) { return null; } };
for (const [key, raw] of Object.entries(builtIn)) {
  const value = parse(raw);
  // Puzzle logic records live in puzzle groups / markers: find every {type:'puzzle-rules'} anywhere.
  const walk = v => {
    if (!v || typeof v !== 'object') return;
    if (v.type === PL.TYPE) { puzzleCount++; const once = PL.normalise(v); check(`built-in puzzle record (${key}) stable`, PL.normalise(once), once); return; }
    for (const x of Array.isArray(v) ? v : Object.values(v)) walk(x);
  };
  walk(value);
}
{
  const rawEvents = parse(builtIn[Seq.EVENTS_KEY]), rawSeqs = parse(builtIn[Seq.SEQUENCES_KEY]);
  const e1 = Seq.normaliseEvents(rawEvents), s1 = Seq.normaliseSequences(rawSeqs, e1);
  seqCount = (s1?.placed || []).length;
  check('built-in events stable', Seq.normaliseEvents({ events: JSON.parse(JSON.stringify(e1)) }), e1);
  check('built-in sequences stable', Seq.normaliseSequences(JSON.parse(JSON.stringify(s1)), e1), s1);
}

console.log(`${failed ? '✗' : '✓'} logic: ${passed} passed, ${failed} failed (built-in: ${seqCount} placed sequences, ${puzzleCount} puzzle records)`);
process.exit(failed ? 1 : 0);
