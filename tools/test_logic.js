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
require(path.join(root, 'logic-runtime.js'));
require(path.join(root, 'logic-areas.js'));
require(path.join(root, 'mechanism-paths.js'));
require(path.join(root, 'puzzle-legacy.js'));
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
  load: 'The sequence starts', enter: 'The player walks into an area', leave: 'The player leaves an area',
  action: 'The player presses Action in an area', finish: 'Another line has finished', flag: 'A story flag is set or cleared',
  value: 'A value reaches a number', timer: 'After some time' });
check('puzzle triggers', Object.keys(L.triggersFor('puzzle')), ['load', 'enter', 'leave', 'action', 'use', 'spots', 'sockets', 'solved', 'finish', 'flag', 'value', 'timer']);
ok('puzzle ACTIONS are the core ACTIONS', PL.ACTIONS === L.ACTIONS);
ok('sequence conditions are the core ones', Seq.normaliseCondition === L.normaliseCondition && Seq.conditionMet === L.conditionMet);
ok('puzzle conditionText is the core one', PL.conditionText === L.conditionText);
for (const [id, t] of Object.entries(L.TRIGGERS)) ok(`trigger ${id} has labels`, Object.keys(t.labels).length);
for (const [id, a] of Object.entries(L.ACTIONS)) {
  ok(`action ${id} has a label and icon`, a.label && a.icon);
  if (a.step) ok(`action ${id}'s event step exists`, Seq.STEPS[a.step] || Seq.LINE_STEPS.includes(a.step));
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

// ---- Stage 3: values, compare conditions, who is played, value / timer triggers, counters -----------
{
  const flags = { a: true };
  const read = v => ({ 'counter:cn-aaaa': 3, 'mech:mc-gate': 40, 'item:apple': 0 })[`${v.type}:${L.valueRef(v)}`];
  const ctx = { read, playing: 'char-3' };
  const c = L.normaliseCondition({ flag: 'a', when: 'set', compare: [{ value: { type: 'counter', counter: 'cn-aaaa' }, op: 'gte', n: 3 }], playing: 'char-3' });
  check('condition keeps flags, compare and playing', c, { flag: 'a', when: 'set', compare: [{ value: { type: 'counter', counter: 'cn-aaaa' }, op: 'gte', n: 3 }], playing: 'char-3' });
  ok('all parts met', L.conditionMet(c, flags, ctx));
  ok('compare fails below', !L.conditionMet({ ...c, compare: [{ ...c.compare[0], n: 4 }] }, flags, ctx));
  ok('played as someone else fails', !L.conditionMet(c, flags, { ...ctx, playing: 'char-1' }));
  ok('values without a ctx are not met', !L.conditionMet(c, flags));
  check('compare-only condition', L.normaliseCondition({ compare: [{ value: { type: 'mech', mech: 'mc-gate' }, op: 'lt', n: 50 }] }),
    { compare: [{ value: { type: 'mech', mech: 'mc-gate' }, op: 'lt', n: 50 }] });
  ok('compare-only met', L.conditionMet({ compare: [{ value: { type: 'mech', mech: 'mc-gate' }, op: 'lt', n: 50 }] }, {}, ctx));
  check('empty condition is none', L.normaliseCondition({ compare: [{ value: { type: 'nope' } }], playing: '' }), null);
  check('condition text', L.conditionText(c, { counter: () => 'Stones', character: () => 'Fox' }), 'only while a is set and Stones is at least 3 and Fox is played');
  check('flag-only text unchanged', L.conditionText({ flag: 'a', when: 'unset' }), 'only while a is not set');
  check('value trigger cleans', L.cleanWhen({ type: 'value', value: { type: 'counter', counter: 'cn-aaaa' }, op: 'eq', n: '2' }, 'puzzle'), { type: 'value', value: { type: 'counter', counter: 'cn-aaaa' }, op: 'eq', n: 2 });
  check('value trigger sentence', text(L.whenParts({ type: 'value', value: { type: 'counter', counter: 'c-aaaa' }, op: 'gte', n: 3 }, 'sequence', { counter: () => 'Rings' })), 'When Rings is at least 3');
  check('timer cleans (min 0.1 s)', L.cleanWhen({ type: 'timer', seconds: 0, repeat: 1 }, 'sequence'), { type: 'timer', seconds: 0.1, repeat: true });
  check('timer sentence', text(L.whenParts({ type: 'timer', seconds: 5 }, 'puzzle')), '5 s after the puzzle starts');
  check('repeating timer after a rule', text(L.whenParts({ type: 'timer', seconds: 2, repeat: true, line: 'pr-x1y2' }, 'puzzle', { line: () => 'Ring' })), 'Every 2 s after Ring');
  check('count action cleans', L.cleanAction({ type: 'count', counter: 'cn-aaaa', op: 'set', n: '7' }, 'puzzle'), { type: 'count', counter: 'cn-aaaa', op: 'set', n: 7 });
  check('count sentence: take', text(L.actionParts({ type: 'count', counter: 'c-aaaa', op: 'add', n: -2 }, { counter: () => 'Rings' })), 'take 2 from Rings');
  check('count as a line step', L.actionStep({ type: 'count', counter: 'c-aaaa', op: 'add', n: 1 }), { type: 'count', actor: 'do:c-aaaa', op: 'add', n: 1 });
  check('mech to a set amount', L.cleanAction({ type: 'mech', mech: 'mc-gate', to: 'set', n: 150 }, 'puzzle'), { type: 'mech', mech: 'mc-gate', to: 'set', n: 100 });
  const body = Seq.normaliseBody({ components: [{ id: 'c-cnt1', kind: 'counter', name: 'Rings', start: 2, scope: 'game' }, { id: 'c-zon1', kind: 'zone', dx: 0 }],
    logic: [{ id: 'l-one1', when: { type: 'value', value: { type: 'mech', mech: 'mc-gate' } } }, { id: 'l-two2', when: { type: 'action', zone: 'c-zon1' }, do: [{ type: 'count', counter: 'c-cnt1', n: 1 }, { type: 'count', counter: 'c-zon1' }] }] });
  check('sequence counter component', body.components[0], { id: 'c-cnt1', kind: 'counter', name: 'Rings', dx: 0, depth: 0, facing: 1, start: 2, scope: 'game' });
  ok('sequence lines read no mechanisms', !body.logic[0].when.value);
  check('sequence count actions only point at counters', body.logic[1].do, [{ type: 'count', counter: 'c-cnt1', op: 'add', n: 1 }]);
  const rec = PL.normalise({ type: PL.TYPE, counters: [{ id: 'cn-bell', name: 'Bell', start: 1, scope: 'game' }, { name: '' }],
    mechanisms: [{ id: 'mc-gate', name: 'Gate', parts: [], controls: [{ id: 'ct-flw1', kind: 'follow', value: { type: 'counter', counter: 'cn-bell' }, from: 0, to: 3 }] }],
    rules: [{ id: 'pr-cnt1', when: { type: 'use' }, do: [{ type: 'count', counter: 'cn-bell' }, { type: 'count', counter: 'cn-gone' }] }] });
  check('puzzle counters', rec.counters.map(c => [c.name, c.start, c.scope]), [['Bell', 1, 'game'], ['Counter 2', 0, 'piece']]);
  check('follow behaviour kept', rec.mechanisms[0].controls[0].kind + ':' + rec.mechanisms[0].controls[0].to, 'follow:3');
  check('count actions to missing counters dropped', rec.rules[0].do, [{ type: 'count', counter: 'cn-bell', op: 'add', n: 1 }]);
  const g = window.SideScrollStoryFlow.puzzleGraph(rec, {});
  ok('graph: rule changes the counter, the counter moves the mechanism', g.edges.some(e => e.from === 'r:pr-cnt1' && e.to === 'n:cn-bell') && g.edges.some(e => e.from === 'n:cn-bell' && e.to === 'm:mc-gate'));
  const progress = (() => { const store = {}; global.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } };
    Seq.saveProgress({ flags: {}, fired: {}, components: { 'sq-abcd:c-cnt1': { value: 4 } }, taken: {}, numbers: { rings: 3 } }); return Seq.loadProgress(); })();
  check('progress keeps numbers and counter values', [progress.numbers, progress.components['sq-abcd:c-cnt1']], [{ rings: 3 }, { value: 4 }]);
}

// ---- Stage 4a: areas count and weigh, in both pieces -------------------------------------------------
check('area values in a sequence', L.valuesFor('sequence'), { counter: 'A counter', item: 'How many of an item the player has', spot: 'How many things are in an area', weight: 'How heavy what is in an area is (kg)' });
check('weight value cleans (zone or spot ids)', [L.cleanValue({ type: 'weight', weight: 'c-zon1' }), L.cleanValue({ type: 'weight', weight: 'sp-abcd' }), L.cleanValue({ type: 'weight', weight: 'x' })],
  [{ type: 'weight', weight: 'c-zon1' }, { type: 'weight', weight: 'sp-abcd' }, { type: 'weight' }]);
check('weight sentence', text(L.whenParts({ type: 'value', value: { type: 'weight', weight: 'c-zon1' }, op: 'gte', n: 60 }, 'sequence', { area: () => 'Scales' })),
  'When the weight in Scales (kg) is at least 60');
{
  const b = Seq.normaliseBody({ components: [{ id: 'c-zon1', kind: 'zone', name: 'Scales', dx: 0, width: 2 }],
    logic: [{ id: 'l-wgt1', when: { type: 'value', value: { type: 'weight', weight: 'c-zon1' }, op: 'gte', n: 60 }, do: [{ type: 'flag', flag: 'heavy' }] }] });
  check('a sequence line can wait for an area’s weight', b.logic[0].when, { type: 'value', value: { type: 'weight', weight: 'c-zon1' }, op: 'gte', n: 60 });
}
check('areas, not zones or spots, in the words', [L.triggersFor('puzzle').spots, L.triggersFor('sequence').enter], ['Areas are filled', 'The player walks into an area']);

// ---- Flags & values: every counter, where it is changed and read ------------------------------------
{
  const Flow = window.SideScrollStoryFlow;
  const story = { placed: [{ id: 'sq-aaaa', body: Seq.normaliseBody({ components: [
      { id: 'c-cnt1', kind: 'counter', name: 'Rings', start: 1, scope: 'game' }, { id: 'c-cnt2', kind: 'counter', name: 'Own' },
      { id: 'c-wal1', kind: 'barrier', dx: 2, active: { compare: [{ value: { type: 'counter', counter: 'c-cnt2' }, op: 'lt', n: 2 }] } }],
    logic: [{ id: 'l-one1', when: { type: 'load' }, do: [{ type: 'count', counter: 'c-cnt1', n: 2 }, { type: 'count', counter: 'c-cnt2', op: 'set', n: 5 }] },
      { id: 'l-two2', when: { type: 'value', value: { type: 'counter', counter: 'c-cnt1' }, op: 'gte', n: 3 }, do: [{ type: 'flag', flag: 'x' }] }] }) }] };
  const puzzles = [{ id: 'marker-1', name: 'Bells', record: PL.normalise({ type: PL.TYPE, counters: [{ id: 'cn-ring', name: 'Rings', scope: 'game' }],
    mechanisms: [{ id: 'mc-gate', name: 'Gate', parts: [], controls: [{ id: 'ct-f001', kind: 'follow', value: { type: 'counter', counter: 'cn-ring' }, from: 0, to: 3 }] }],
    rules: [{ id: 'pr-r001', when: { type: 'use', label: 'Ring' }, do: [{ type: 'count', counter: 'cn-ring' }] }] }) }];
  const idx = Flow.counterIndex(story, puzzles, { bodyOf: p => p.body });
  check('counters: whole-game ones once by name, own ones each', idx.map(v => [v.name, v.scope, v.homes.length]), [['Rings', 'game', 2], ['Own', 'piece', 1]]);
  check('changed by (sequence and puzzle)', idx[0].changes.map(c => `${c.kind}:${c.line || c.rule}:${c.op}${c.n}`), ['sequence:l-one1:add2', 'puzzle:pr-r001:add1']);
  check('read by (a value line, a mechanism; a barrier)', [idx[0].reads.map(r => r.type), idx[1].reads.map(r => r.type)], [['when', 'follow'], ['barrier']]);
}

// ---- Areas maths (logic-areas.js) ------------------------------------------------------------------
{
  const A = window.SideScrollLogicAreas;
  const rec = PL.normalise({ type: PL.TYPE, spots: [
    { id: 'sp-flr1', name: 'Pad', mode: 'floor', dx: 2, dz: 0, width: 2, depth: 2 },
    { id: 'sp-top1', name: 'Top', mode: 'stack', on: 'sp-flr1', width: 1 },
    { id: 'sp-log1', name: 'Logs only', mode: 'floor', dx: 6, width: 2, depth: 2, accepts: { kind: 'asset', asset: 'log' } }] });
  const boxOf = sp => A.box(10, 0, rec, sp, PL.stackBase);
  check('a floor area’s box', boxOf(rec.spots[0]), { x: 12, z: 0, level: 0, base: rec.spots[0], minX: 11, maxX: 13, minZ: -1, maxZ: 1 });
  check('a stacked area stands over its base', [boxOf(rec.spots[1]).x, boxOf(rec.spots[1]).level], [12, 1]);
  const box1 = { ref: 'b1', x: 12.2, z: 0, y: 0, top: 0.68, bottom: true, asset: 'crate' };
  const box2 = { ref: 'b2', x: 12.25, z: 0, y: 0.68, top: 1.36, bottom: false, asset: 'crate' };
  const crate = { ref: 'b3', x: 16, z: 0, y: 0, top: 0.68, bottom: true, asset: 'crate' };
  const log = { ref: 'b4', x: 16.3, z: 0.4, y: 0, top: 0.68, bottom: true, asset: 'log' };
  const fill = A.fill(rec, boxOf, [box2, box1, crate, log], { stackBase: PL.stackBase, align: 0.3 });
  check('fill: the stack bottom, the block on it, only the right kind', [...fill].map(([k, v]) => `${k}=${v.ref}`), ['sp-log1=b4', 'sp-flr1=b1', 'sp-top1=b2']);
  check('contents: count and weight with the player', A.contents(boxOf(rec.spots[0]), [{ ...box1, kg: 12 }, { ...box2, kg: 8.5 }, { ...crate, kg: 10 }], { playerKg: 50 }), { count: 2, weight: 70.5 });
  check('counters keep to ±9999', [A.countResult(9998, 'add', 5), A.countResult(3, 'set', -2), A.countResult(1, 'add', -3)], [9999, -2, -2]);
}

// ---- Mechanism locks (stage 5, the hook) -------------------------------------------------------------
check('lock / unlock actions', [L.cleanAction({ type: 'mech', mech: 'mc-gate', to: 'lock' }, 'puzzle'), L.cleanAction({ type: 'mech', mech: 'mc-gate', to: 'unlock', n: 5 }, 'puzzle')],
  [{ type: 'mech', mech: 'mc-gate', to: 'lock' }, { type: 'mech', mech: 'mc-gate', to: 'unlock' }]);
check('lock sentence', text(L.actionParts({ type: 'mech', mech: 'mc-gate', to: 'lock' }, { mech: () => 'Gate' })), 'Gate locks where it is');
check('locked value', [L.cleanValue({ type: 'locked', locked: 'mc-gate' }), text(L.valueParts({ type: 'locked', locked: 'mc-gate' }, { mech: () => 'Gate' }))],
  [{ type: 'locked', locked: 'mc-gate' }, 'Gate locked (1 / 0)']);

// ---- Barriers in puzzles (stage 4b) ------------------------------------------------------------------
{
  const rec = PL.normalise({ type: PL.TYPE, barriers: [{ name: 'Gate wall', dx: 3.25, active: { flag: 'Gate Shut', when: 'set' }, say: '  Not yet.  ' }, { dx: 999 }, 'x'] });
  check('puzzle barriers cleaned', rec.barriers.map(b => ({ ...b, id: b.id.slice(0, 3) })),
    [{ id: 'br-', name: 'Gate wall', dx: 3.25, active: { flag: 'gate-shut', when: 'set' }, say: 'Not yet.' }, { id: 'br-', name: 'Barrier 2', dx: 200 }]);
  const g = window.SideScrollStoryFlow.puzzleGraph(rec, {});
  ok('graph: a barrier waits for its flag', g.edges.some(e => e.from === 'f:gate-shut' && e.to === `b:${rec.barriers[0].id}` && e.kind === 'only'));
}

// ---- Stage 5a: the runtime (logic-runtime.js) against a fake world ---------------------------------
{
  const R = window.SideScrollLogicRuntime;
  // A fake piece: lines record what ran; the world is plain values the test changes between steps.
  const make = (lines, extra = {}) => {
    const ran = [], fired = new Set();
    const world = { now: 0, flags: {}, area: new Set(), objects: new Set(), filledSpots: new Set(), values: {}, piece: false,
      get ctx() { return { read: v => world.values[L.valueRef(v)], playing: 'char-1' }; },
      hasWork: l => !!l.do?.length, fired: l => fired.has(l.id),
      inArea: id => world.area.has(id), atObject: id => world.objects.has(id), inPiece: () => world.piece,
      filled: ids => ids.every(id => world.filledSpots.has(id)),
      run: l => { ran.push(l.id); if (l.once !== false) fired.add(l.id); return extra.mode || 'done'; } };
    return { lines, state: R.newState(), world, ran, fired };
  };
  const act = [{ type: 'think', text: 'x' }];
  {
    const t = make([{ id: 'l1', when: { type: 'load' }, do: act }, { id: 'l2', when: { type: 'enter', zone: 'z1' }, do: act, once: false },
      { id: 'l3', when: { type: 'leave', zone: 'z1' }, do: act }, { id: 'l4', when: { type: 'finish', line: 'l1' }, do: act }]);
    t.world.area.add('z1'); // she starts inside the zone
    R.step(t.lines, t.state, t.world);
    check('start: load runs, then what waits for it; a zone she stands in waits', t.ran, ['l1', 'l4']);
    t.world.area.delete('z1'); R.step(t.lines, t.state, t.world);
    t.world.area.add('z1'); R.step(t.lines, t.state, t.world);
    t.world.area.delete('z1'); R.step(t.lines, t.state, t.world);
    t.world.area.add('z1'); R.step(t.lines, t.state, t.world);
    check('leave once, enter every time', t.ran, ['l1', 'l4', 'l3', 'l2', 'l2']);
  }
  {
    const t = make([{ id: 'f1', when: { type: 'flag', flag: 'a' }, do: act, once: false }, { id: 'f2', when: { type: 'flag', flag: 'a', value: false }, do: act, once: false },
      { id: 'c1', when: { type: 'load' }, do: act, condition: { flag: 'b', when: 'set' } }]);
    R.step(t.lines, t.state, t.world);                      // a is clear: f2 runs; c1 waits for b and misses its start
    t.world.flags.a = true; R.step(t.lines, t.state, t.world); R.step(t.lines, t.state, t.world);
    delete t.world.flags.a; R.step(t.lines, t.state, t.world);
    check('flag lines fire as it changes, once per change', t.ran, ['f2', 'f1', 'f2']);
  }
  {
    const t = make([{ id: 'v1', when: { type: 'value', value: { type: 'counter', counter: 'cn-aaaa' }, op: 'gte', n: 2 }, do: act, once: false },
      { id: 't1', when: { type: 'timer', seconds: 1 }, do: act }, { id: 't2', when: { type: 'timer', seconds: 0.5, repeat: true }, do: act, once: false },
      { id: 't3', when: { type: 'timer', seconds: 1, line: 'v1' }, do: act }]);
    const tick = (now, n) => { t.world.now = now; if (n !== undefined) t.world.values['cn-aaaa'] = n; R.step(t.lines, t.state, t.world); };
    tick(0, 0); tick(0.4, 1); tick(0.6, 2); tick(0.8, 3); tick(1.0, 1); tick(1.2, 2); tick(2.3);
    check('values fire on reaching, timers on game time, a timer after a line', t.ran, ['v1', 't2', 't1', 't2', 'v1', 't2', 't3']);
  }
  {
    const t = make([{ id: 's1', when: { type: 'spots', spots: ['a', 'b'] }, do: act, once: false }]);
    const tick = (...spots) => { t.world.filledSpots = new Set(spots); R.step(t.lines, t.state, t.world, { spots: true }); };
    tick('a'); tick('a', 'b'); tick('a', 'b'); tick('a'); tick('a', 'b');
    check('every-time spots fire each time they become filled', t.ran, ['s1', 's1']);
  }
  {
    const t = make([{ id: 'u1', when: { type: 'use', object: 'o1', label: 'Ring' }, do: act }, { id: 'u2', when: { type: 'use', label: 'Any' }, do: act },
      { id: 'a1', when: { type: 'action', zone: 'z' }, do: act }, { id: 'after', when: { type: 'finish', line: 'u1' }, do: act }]);
    R.step(t.lines, t.state, t.world);
    check('no Action line out of reach', R.actionLine(t.lines, t.state, t.world), null);
    t.world.piece = true; check('Action anywhere in the piece', R.actionLine(t.lines, t.state, t.world)?.id, 'u2');
    t.world.objects.add('o1'); const l = R.actionLine(t.lines, t.state, t.world);
    check('Action at an object comes first', l?.id, 'u1');
    R.fire(t.lines, t.state, t.world, l);
    check('firing runs what waits for it; a spent once-line is no longer offered', [t.ran, R.actionLine(t.lines, t.state, t.world)?.id], [['u1', 'after'], 'u2']);
  }
  {
    // A sequence: its lines play on ('running'); their After lines run when the game reports them finished.
    const t = make([{ id: 'e1', when: { type: 'load' }, do: act }, { id: 'e2', when: { type: 'finish', line: 'e1' }, do: act }], { mode: 'running' });
    R.step(t.lines, t.state, t.world);
    check('a running line waits for its end', t.ran, ['e1']);
    R.step(t.lines, t.state, t.world, { finished: ['e1'] });
    check('then what follows it runs', t.ran, ['e1', 'e2']);
  }
  {
    const t = make([{ id: 'p1', when: { type: 'load' }, do: act, condition: { playing: 'char-3' } }, { id: 'p2', when: { type: 'load' }, do: act, condition: { playing: 'char-1' } }]);
    R.step(t.lines, t.state, t.world);
    check('played as', t.ran, ['p2']);
  }
}

// ---- Stage 6: the pieces the old coded puzzles are rebuilt from -----------------------------------------
{
  const PZ = 'puzzle', R = window.SideScrollLogicRuntime;
  check('sockets trigger offered to puzzles only', [!!L.triggersFor(PZ).sockets, !!L.triggersFor('sequence').sockets], [true, false]);
  check('sockets trigger cleans to itself', L.cleanWhen({ type: 'sockets', junk: 1 }, PZ), { type: 'sockets' });
  check('sockets trigger sentence', L.whenParts({ type: 'sockets' }, PZ).map(p => p.text).join(''), 'When every socket is filled');
  check('place action', L.cleanAction({ type: 'place', item: 'forest-key', dx: '2.5' }), { type: 'place', item: 'forest-key', dx: 2.5 });
  check('place action: no dx = ahead of the player', L.cleanAction({ type: 'place', item: 'forest-key', dx: null }), { type: 'place', item: 'forest-key' });
  check('place is a puzzle action', L.cleanAction({ type: 'place', item: 'x' }, 'sequence'), null);
  check('place needs its item', L.actionMissing({ type: 'place' }), 'the item');
  check('place sentence', L.actionParts({ type: 'place', item: 'forest-key' }, { item: () => 'Forest Key' }).map(p => p.text).join(''), 'put Forest Key on the ground ahead of the player');
  check('swap keeps a look (state)', L.cleanAction({ type: 'swap', object: 'o1', asset: 'handcart', state: 'landed' }), { type: 'swap', object: 'o1', asset: 'handcart', state: 'landed' });
  check('swap drops the base look', L.cleanAction({ type: 'swap', object: 'o1', asset: 'handcart', state: 'base' }), { type: 'swap', object: 'o1', asset: 'handcart' });
  // The runtime: Every socket is filled, once and every time.
  const ran = [];
  let socketsOn = false;
  const lines = [{ id: 'k1', when: { type: 'sockets' }, do: [{ type: 'solve' }] }, { id: 'k2', when: { type: 'sockets' }, do: [{ type: 'solve' }], once: false }];
  const fired = new Set();
  const world = { now: 0, flags: {}, ctx: { read: () => NaN }, hasWork: () => true, fired: l => fired.has(l.id), inArea: () => false, atObject: () => false,
    filled: () => false, socketsFilled: () => socketsOn, run: l => { ran.push(l.id); if (l.once !== false) fired.add(l.id); return 'done'; } };
  const st = R.newState();
  R.step(lines, st, world, { spots: true });
  socketsOn = true; R.step(lines, st, world, { spots: true });
  R.step(lines, st, world, { spots: true });
  socketsOn = false; R.step(lines, st, world, { spots: true });
  socketsOn = true; R.step(lines, st, world, { spots: true });
  check('every socket filled: once, and every time it becomes so', ran, ['k1', 'k2', 'k2']);
  // Curves (mechanism-paths.js).
  const MP = window.SideScrollMechPaths;
  const mv = PL.normalise({ mechanisms: [{ id: 'mc-curve1', parts: [{ object: 'cart', move: { kind: 'path', x0: -2.4, y0: 0, x1: -0.5, y1: 0.15, x2: 1.4, y2: 0.33, x3: 1.17, y3: -1.66, spin: 0, speeds: [0.7, 2.5, 9] } }] }] }).mechanisms[0].parts[0].move;
  check('a curve move cleans (speeds kept in range)', mv, { kind: 'path', x0: -2.4, y0: 0, x1: -0.5, y1: 0.15, x2: 1.4, y2: 0.33, x3: 1.17, y3: -1.66, spin: 0, speeds: [0.7, 2.5, 3] });
  const near = (a, b) => Math.abs(a - b) < 1e-6;
  check('curve: 0 is the start, 1 the end', [near(MP.at(mv, 0).x, -2.4), near(MP.at(mv, 1).x, 1.17), near(MP.at(mv, 1).y, -1.66)], [true, true, true]);
  check('curve: eases on from where it stands', Math.abs(MP.at(mv, 0.0001, { x: -3, y: 0 }).x + 3) < 1e-3, true);
  const half = MP.timed(mv, 0.5), even = MP.timed({ ...mv, speeds: [1, 1, 1] }, 0.5);
  check('curve: slow start, fast end — half the time covers less than half the way', half.along < even.along, true);
  check('curve: spins by the end', MP.at({ ...mv, spin: -8 }, 1).spin, -8);
  const steps = [{ angle: 0.6, hx: 1, hy: 0, dx: 0.5, dy: -0.2 }, { angle: -0.3, hx: -2, hy: 1, dx: 0, dy: 0 }];
  const moved = MP.moveSteps(steps, 3, 2, 10, 5), back = MP.unmoveSteps(steps, moved.x, moved.y, 10, 5);
  check('riding: a point moved with a part and back again', [Math.abs(back.x - 3) < 1e-9, Math.abs(back.y - 2) < 1e-9], [true, true]);
}

// ---- Stage 6b: the old coded systems become rules ------------------------------------------------------
{
  const LG = window.SideScrollPuzzleLegacy;
  check('solved trigger', [L.cleanWhen({ type: 'solved' }, 'puzzle'), L.whenParts({ type: 'solved' }, 'puzzle').map(p => p.text).join('')], [{ type: 'solved' }, 'When the puzzle is solved']);
  const same = [{ type: PL.TYPE, id: PL.RECORD_ID, spots: [], rules: [] }];
  check('nothing old: unchanged', LG.convert(same).logic, same);
  // The fallen tree: Entry / Exit, exit line 5.18 m from the marker, going right.
  const tree = LG.convert([{ type: 'entry-exit', entryMode: 'bounds', entryEdge: 'min', exitMode: 'manual', exitEdge: 'max', exitX: 5.18 }], { bounds: { minX: -7, maxX: 11 } });
  const tr = tree.logic.find(r => r.type === PL.TYPE);
  check('exit: an area just past the line', tr.spots.map(sp => [sp.id, sp.dx, sp.width]), [['sp-legexit', 6.68, 3]]);
  check('exit: walking into it solves', tr.rules.map(r => [r.id, r.when.type, r.when.spot, r.do.map(a => a.type)]), [['pr-legexit', 'enter', 'sp-legexit', ['solve']]]);
  check('exit: only the rules record is left', tree.logic.length, 1);
  // The stone wall: sockets + the Forest Key, beside an existing rules record (kept).
  const wall = LG.convert([{ type: 'socket-completion' }, { type: 'completion-reward', itemId: 'forest-key' }, { type: PL.TYPE, id: PL.RECORD_ID, rules: [{ id: 'pr-mine01', when: { type: 'load' }, do: [{ type: 'think', text: 'hi' }] }] }]);
  const wr = wall.logic.find(r => r.type === PL.TYPE);
  check('sockets + reward: rules added after the author\'s own', wr.rules.map(r => [r.id, r.when.type, r.do.map(a => a.type).join()]), [['pr-mine01', 'load', 'think'], ['pr-legsock', 'sockets', 'solve'], ['pr-legrewd', 'solved', 'place']]);
  check('converted ids reported', wall.converted, ['pr-legsock', 'pr-legrewd']);
  check('sockets win over entry / exit (as before)', LG.convert([{ type: 'socket-completion' }, { type: 'entry-exit' }]).logic[0].spots, []);
  // The broken bridge: the cart path (world y → above the floor at the marker).
  const cp = { enabled: true, duration: 1.25, speedStart: 0.7, speedMid: 2.5, speedEnd: 3, finalRotationDeg: 0,
    start: { x: -2.4, y: -4.57, z: 0 }, c1: { x: -0.49, y: -4.43, z: 0 }, c2: { x: 1.42, y: -4.24, z: 0 }, land: { x: 1.17, y: -6.23, z: 0 } };
  const bridge = LG.convert([{ type: 'cart-path', targetObjectId: 'cart-1' }], { cartPath: cp, cartObject: 'cart-1', floorY: -4.5 });
  const br = bridge.logic[0];
  check('cart: an area at the start that takes only the cart', br.spots.map(sp => [sp.id, sp.dx, sp.accepts]), [['sp-legcart', -1.9, { kind: 'object', object: 'cart-1' }]]);
  check('cart: the path as a curve mechanism', br.mechanisms[0].parts[0].move, { kind: 'path', x0: -2.4, y0: -0.07, x1: -0.49, y1: 0.07, x2: 1.42, y2: 0.26, x3: 1.17, y3: -1.73, spin: 0, speeds: [0.7, 2.5, 3] });
  check('cart: its Rules behaviour takes the duration', [br.mechanisms[0].controls[0].kind, br.mechanisms[0].controls[0].open], ['rules', 1.25]);
  check('cart: two rules (rolls, lands → landed cart, solved)', br.rules.map(r => [r.id, r.when.type, r.do.map(a => a.type).join()]), [['pr-legcart', 'spots', 'mech,think'], ['pr-legland', 'value', 'swap,think,solve']]);
  check('cart: a path that was never switched on stays off', LG.convert([{ type: 'cart-path' }], { cartPath: { ...cp, enabled: false }, cartObject: 'cart-1' }).logic[0].mechanisms, []);
  check('converting twice gives the same', LG.convert(bridge.logic, { cartPath: cp, cartObject: 'cart-1', floorY: -4.5 }).logic, bridge.logic);
  check('converted records clean up stable', PL.normalise(JSON.parse(JSON.stringify(br))), br);
  // Built-in content: every puzzle state's old logic converts.
  require(path.join(root, 'project-defaults-data.js'));
  const st = (() => { try { return JSON.parse(window.SIDESCROLL_PROJECT_DEFAULTS?.storage?.['sidescroll.puzzle-groups.state.v1'] || 'null'); } catch (_) { return null; } })();
  let n = 0;
  for (const v of Object.values(st || {})) if (Array.isArray(v?.logicDraft) && v.logicDraft.some(LG.isLegacy)) { n++; LG.convert(v.logicDraft, { bounds: { minX: -5, maxX: 5 }, cartPath: v.cartPathDraft, cartObject: 'x' }); }
  check('built-in old logic seen', n > 0 || !st, true);
}

// ---- Stage 7: taking turns --------------------------------------------------------------------------------
{
  const ev = Seq.normaliseEvents({ events: [{ id: 'ev-turns1', name: 'T', roles: [{ id: 'r-fox001', name: 'Fox', kind: 'character' }],
    steps: [{ type: 'companion', actor: 'r-fox001', action: 'leave' }, { type: 'companion', actor: 'r-fox001', action: 'weird' }] }] });
  check('companion step: join / leave', ev[0].steps.map(st => [st.type, st.actor, st.action]), [['companion', 'r-fox001', 'leave'], ['companion', 'r-fox001', 'join']]);
  localStorage.setItem(Seq.PROGRESS_KEY, JSON.stringify({ swap: { companion: 'sq-abc123:c-def456', home: 'char-1', playing: 1 },
    components: { 'sq-abc123:c-def456': { x: 3, character: 'char-1' } } }));
  const pr = Seq.loadProgress();
  check('progress keeps the swap and the stand-in', [pr.swap, pr.components['sq-abc123:c-def456'].character], [{ companion: 'sq-abc123:c-def456', home: 'char-1', playing: true }, 'char-1']);
  Seq.saveProgress(pr);
  check('and saves them', Seq.loadProgress().swap?.playing, true);
  localStorage.removeItem(Seq.PROGRESS_KEY);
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
