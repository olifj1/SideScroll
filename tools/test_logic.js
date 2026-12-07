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
require(path.join(root, 'story-flow.js'));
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
  action: 'The player presses Action in a zone', finish: 'Another line has finished', flag: 'A story flag is set or cleared' });
check('puzzle triggers', Object.keys(L.triggersFor('puzzle')), ['load', 'enter', 'leave', 'action', 'use', 'spots', 'finish', 'flag']);
ok('puzzle ACTIONS are the core ACTIONS', PL.ACTIONS === L.ACTIONS);
ok('sequence conditions are the core ones', Seq.normaliseCondition === L.normaliseCondition && Seq.conditionMet === L.conditionMet);
ok('puzzle conditionText is the core one', PL.conditionText === L.conditionText);
for (const [id, t] of Object.entries(L.TRIGGERS)) ok(`trigger ${id} has labels`, Object.keys(t.labels).length);
for (const [id, a] of Object.entries(L.ACTIONS)) {
  ok(`action ${id} has a label and icon`, a.label && a.icon);
  if (a.step) ok(`action ${id}'s event step exists`, Seq.STEPS[a.step]);
  for (const piece of a.pieces) ok(`action ${id} cleans up for ${piece}`, L.cleanAction({ type: id }, piece)?.type === id);
}
check('mech is puzzle-only', L.cleanAction({ type: 'mech' }, 'sequence'), null);

// ---- Whens ----------------------------------------------------------------------------------------
check('when: unknown type → default', L.cleanWhen({ type: 'nope' }, 'puzzle', {}), { type: 'spots', spots: [], match: 'all' });
check('when: enter a spot', L.cleanWhen({ type: 'enter', spot: 'sp-aaaa' }, 'puzzle', { areas: new Set(['sp-aaaa']) }), { type: 'enter', spot: 'sp-aaaa' });
check('when: zone not in this sequence dropped', L.cleanWhen({ type: 'action', zone: 'c-zz', label: ' Open ' }, 'sequence', { areas: new Set() }), { type: 'action', label: 'Open' });
check('when: flag cleared', L.cleanWhen({ type: 'flag', flag: 'Gate Up', value: false }, 'sequence'), { type: 'flag', flag: 'gate-up', value: false });
check('when: use anywhere', L.cleanWhen({ type: 'use' }, 'puzzle'), { type: 'use', label: 'Use' });
check('when sentence', text(L.whenParts({ type: 'flag', flag: 'x', value: false }, 'puzzle')), 'When x is cleared');
check('when missing', L.whenMissing({ type: 'enter' }, 'puzzle'), 'the spot');
check('action step: swap', L.actionStep({ type: 'swap', object: 'c-a1', asset: 'log' }), { type: 'object', actor: 'do:c-a1', action: 'swap', asset: 'log' });
check('action step: give', L.actionStep({ type: 'give', item: 'key' }), { type: 'item', item: 'key', give: true, count: 1 });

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
check('none → rules; a tap anywhere becomes a rule', [rec.mechanisms[1].controls.map(c => c.kind), rec.rules.slice(1).map(r => [r.when.type, r.when.object || '', r.when.label])],
  [['rules'], [['use', '', 'PULL']]]);
check('clean-up is stable', PL.normalise(rec), rec);

// Stage 2: a mechanism's Tap / Flag behaviours become rules (same ids each time), its speeds a Rules behaviour.
const mig = PL.normalise({ mechanisms: [{ id: 'mc-gate01', name: 'Gate', parts: [{ object: 'a' }], controls: [
  { id: 'ct-tap001', kind: 'tap', at: 'object', object: 'lever', label: 'pull', open: 2, close: 3 },
  { id: 'ct-flg001', kind: 'flag', condition: { flag: 'Bell' } }, { id: 'ct-hld001', kind: 'hold', at: 'puzzle' }] }] });
check('tap/flag → rules', mig.rules.map(r => [r.id, r.when.type, r.when.value === false ? 'cleared' : '', r.do[0].to, r.once]),
  [['pr-tap001t', 'use', '', 'toggle', false], ['pr-flg001o', 'flag', '', 'open', false], ['pr-flg001c', 'flag', 'cleared', 'close', false]]);
check('behaviours left: hold + rules speeds', mig.mechanisms[0].controls.map(c => [c.kind, c.open, c.close]), [['hold', 6, 6], ['rules', 2, 3]]);
check('migration is stable', PL.normalise(mig), mig);
check('rule sentence', text(PL.ruleSentence(mig, mig.rules[0], { object: id => id, mech: () => 'Gate' })), 'When the player presses PULL at lever → Gate opens or closes · every time');

// Stage 2: sequence lines can do things themselves (with or without an event).
const body = Seq.normaliseBody({ components: [{ id: 'c-obj1', kind: 'object', name: 'Note', asset: 'note' }, { id: 'c-zone1', kind: 'zone', name: 'Door', dx: 0, width: 2 }],
  logic: [{ id: 'l-aaaa', when: { type: 'enter', zone: 'c-zone1' }, event: null, do: [{ type: 'hide', object: 'c-obj1' }, { type: 'flag', flag: 'Note Gone' }, { type: 'mech' }, { type: 'hide', object: 'c-zone1' }] }] });
check('line actions cleaned (mech / non-object dropped)', body.logic[0].do, [{ type: 'hide', object: 'c-obj1' }, { type: 'flag', flag: 'note-gone', value: true }]);
check('line body stable', Seq.normaliseBody(JSON.parse(JSON.stringify(body))), body);

// ---- Stage 2b: one sentence for a line, one graph model ------------------------------------------
check('sequence line sentence (action, then event, every time)', text(L.lineParts(
  { when: { type: 'enter', zone: 'c-z' }, condition: { flag: 'met', when: 'set' }, do: [{ type: 'flag', flag: 'seen', value: true }], once: false },
  'sequence', { area: () => 'Gate' }, [{ text: 'Father leaves', strong: true }])),
  'When the player enters Gate · only while met is set → set seen, then Father leaves · every time');
check('sequence line with nothing to do', text(L.lineParts({ when: { type: 'load' } }, 'sequence')), 'When the sequence starts → choose an event or an action');
check('names are bold, gaps amber', L.lineParts({ when: { type: 'enter' }, do: [{ type: 'hide' }] }, 'puzzle').map(p => (p.missing ? 'm' : p.strong ? 's' : '-')).join(''), '-m-m-');
{
  const Flow = window.SideScrollStoryFlow;
  const rec = PL.normalise({ type: PL.TYPE, spots: [{ id: 'sp-aaaa', name: 'Pad', mode: 'floor', dx: 1 }, { id: 'sp-bbbb', name: 'Top', mode: 'stack', on: 'sp-aaaa' }],
    mechanisms: [{ id: 'mc-gate', name: 'Gate', parts: [], controls: [] }],
    rules: [
      { id: 'pr-one1', name: 'Filled', when: { type: 'spots', spots: ['sp-aaaa', 'sp-bbbb'] }, do: [{ type: 'flag', flag: 'done' }, { type: 'mech', mech: 'mc-gate', to: 'open' }] },
      { id: 'pr-two2', name: 'Ring', when: { type: 'use', label: 'RING' }, condition: { flag: 'done', when: 'set' }, do: [{ type: 'solve' }] },
      { id: 'pr-thr3', name: 'After', when: { type: 'finish', line: 'pr-two2' }, do: [{ type: 'think', text: 'Hm' }] }] });
  const g = Flow.puzzleGraph(rec, { object: id => id });
  const has = (from, to, kind) => g.edges.some(e => e.from === from && e.to === to && e.kind === kind);
  check('puzzle graph nodes', g.nodes.map(n => n.id).sort(), ['f:done', 'm:mc-gate', 'pr', 'r:pr-one1', 'r:pr-thr3', 'r:pr-two2', 's:sp-aaaa', 's:sp-bbbb', 'solved', 't:use:-:RING'].filter(x => x !== 'pr').sort());
  ok('spots set off the rule', has('s:sp-aaaa', 'r:pr-one1', 'run') && has('s:sp-bbbb', 'r:pr-one1', 'run'));
  ok('stacked spot after its base', has('s:sp-aaaa', 's:sp-bbbb', 'stack'));
  ok('rule sets flag and moves the mechanism', has('r:pr-one1', 'f:done', 'sets') && has('r:pr-one1', 'm:mc-gate', 'sets'));
  ok('Only is a dashed read, Action a trigger', has('f:done', 'r:pr-two2', 'only') && has('t:use:-:RING', 'r:pr-two2', 'run'));
  ok('After = finish edge, solve → Solved', has('r:pr-two2', 'r:pr-thr3', 'finish') && has('r:pr-two2', 'solved', 'sets'));
  const lay = Flow.layout(g);
  ok('layout: rules after spots, results after rules', lay.pos.get('r:pr-one1').col > lay.pos.get('s:sp-bbbb').col && lay.pos.get('f:done').col > lay.pos.get('r:pr-one1').col);
  ok('layout: every edge has a path', lay.paths.length === g.edges.length);
}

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
