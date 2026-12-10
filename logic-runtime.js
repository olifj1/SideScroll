/* SideScroll logic runtime (window.SideScrollLogicRuntime) — stage 5a of docs/LOGIC_SYSTEM_PLAN.md.
 *
 * Runs a piece's lines (a sequence's logic lines, a puzzle's rules): notices when each line's When
 * happens, checks it is ready (not a spent once-line, its Only holds) and asks the game to run it.
 * Pure: no DOM, no WebGL, no game state of its own beyond a small per-piece `state` it is handed, so
 * it is tested by tools/test_logic.js against a fake world. The game (sidescroll.js) is the adapter:
 * it says where the player is, which flags are set, what values read, and does what a line does.
 *
 *   newState()                          a piece's session state: {started, startedAt, inside (area ids the
 *                                       player stands in), latched (flag / value lines already fired for the
 *                                       current setting), timers, ran (line id → story s), filledWas}
 *   step(lines, state, world, opts)     one frame. opts: {spots (check "spots are filled"), finished (ids of
 *                                       lines whose run ended since the last step)}
 *   fire(lines, state, world, line)     run a line now (an Action button press), then what waits for it
 *   ready(line, world)                  could it run now?
 *   actionLine(lines, state, world)     the Action-button line the player can use here, if any
 *   noteInside(lines, state, world)     note the areas the player already stands in (they fire only once she
 *                                       has left them): at the start, and after the editor moves her
 *   noteRan(state, lineId, now)         a line ran (timers "counting from when … runs" read it)
 *
 * world: {
 *   now                       story clock, seconds (stops while the game is paused)
 *   flags                     the player's story flags {name: true}
 *   ctx                       values for Only / value triggers: {read(value) → number, playing}
 *   hasWork(line)             it has something to do (a sequence line: an event or actions; a rule: actions)
 *   fired(line)               a once-line that has already run (kept in progress)
 *   inArea(id)                the player stands in this area (a sequence's zone, a puzzle's spot)
 *   atObject(id)              the player is in reach of this object (When → Action at an object); null = anywhere
 *                             in the piece (inPiece())
 *   filled(spotIds)           every one of these spots is filled (puzzles)
 *   solved()                  the puzzle is solved (puzzles)
 *   socketsFilled()           every socket on the puzzle's socket hosts holds its piece (puzzles; none = false)
 *   run(line)                 do the line: 'done' when it is over at once (a rule: its actions), 'running' when
 *                             it plays on (a sequence's event: the game reports it in opts.finished), false = no
 * }
 */
(() => {
  'use strict';
  const L = window.SideScrollLogic;
  if (!L) return;
  const CHAIN_DEPTH = 8; // "After another line" chains of instant lines, this deep at most

  function newState() {
    return { started: false, startedAt: null, inside: new Set(), latched: new Set(), timers: new Map(), ran: new Map(), filledWas: new Map() };
  }
  const areaOf = w => w?.zone || w?.spot || '';
  function ready(line, world) {
    if (!world.hasWork(line)) return false;
    if (line.once !== false && world.fired(line)) return false;
    return !line.condition || L.conditionMet(line.condition, world.flags, world.ctx);
  }
  function noteRan(state, lineId, now) { state.ran.set(lineId, now); }

  // Run a line (if ready); an instant one ('done') then runs the lines waiting for it (After …).
  function fire(lines, state, world, line, depth = 0) {
    if (!ready(line, world)) return false;
    const result = world.run(line);
    if (!result) return false;
    noteRan(state, line.id, world.now);
    if (result === 'done') finished(lines, state, world, line.id, depth + 1);
    return true;
  }
  function finished(lines, state, world, lineId, depth = 0) {
    if (depth > CHAIN_DEPTH) return;
    for (const l of lines) if (l.when?.type === 'finish' && l.when.line === lineId) fire(lines, state, world, l, depth);
  }

  // Areas used by enter / leave / action lines.
  const areasUsed = lines => [...new Set(lines.filter(l => ['enter', 'leave', 'action'].includes(l.when?.type)).map(l => areaOf(l.when)).filter(Boolean))];
  function noteInside(lines, state, world) {
    for (const id of areasUsed(lines)) if (world.inArea(id)) state.inside.add(id); else state.inside.delete(id);
  }

  // A line that fires when something becomes true (a flag, a value), and at the start if it already is.
  function latch(lines, state, world, line, on) {
    if (!on) { state.latched.delete(line.id); return; }
    if (state.latched.has(line.id)) return;
    state.latched.add(line.id);
    fire(lines, state, world, line);
  }
  function timer(lines, state, world, line) {
    const w = line.when, base = w.line ? state.ran.get(w.line) : state.startedAt;
    if (!Number.isFinite(base)) { state.timers.delete(line.id); return; }
    let t = state.timers.get(line.id);
    if (!t || t.base !== base) state.timers.set(line.id, t = { base, due: base + w.seconds, done: false });
    if (t.done || world.now < t.due) return;
    // Every …: the next one is a period on (or, after a long pause in checking, half a period from now).
    if (w.repeat) t.due = Math.max(t.due + w.seconds, world.now - w.seconds * 0.5); else t.done = true;
    fire(lines, state, world, line);
  }

  function step(lines, state, world, opts = {}) {
    if (!lines?.length) return;
    if (!state.started) {
      state.started = true; state.startedAt = world.now;
      noteInside(lines, state, world); // areas she already stands in fire only once she has left them
      for (const l of lines) if (l.when?.type === 'load') fire(lines, state, world, l);
    }
    // Walk into / out of an area.
    for (const id of areasUsed(lines)) {
      const inside = !!world.inArea(id), was = state.inside.has(id);
      if (inside === was) continue;
      if (inside) state.inside.add(id); else state.inside.delete(id);
      const type = inside ? 'enter' : 'leave';
      for (const l of lines) if (l.when?.type === type && areaOf(l.when) === id) fire(lines, state, world, l);
    }
    for (const l of lines) {
      const w = l.when;
      if (w?.type === 'flag' && w.flag) latch(lines, state, world, l, w.value === false ? !world.flags?.[w.flag] : !!world.flags?.[w.flag]);
      else if (w?.type === 'value') latch(lines, state, world, l, !!w.value && L.compareOp(Number(world.ctx?.read(w.value)), w.op, w.n));
      else if (w?.type === 'timer') timer(lines, state, world, l);
      else if (w?.type === 'solved') latch(lines, state, world, l, !!world.solved?.());
    }
    // Spots (or every socket) filled: once = whenever they all are and it hasn't run; every time = each time they
    // become so.
    if (opts.spots) for (const l of lines) {
      const w = l.when;
      if (w?.type === 'sockets' ? !world.socketsFilled : (w?.type !== 'spots' || !w.spots?.length)) continue;
      const all = w.type === 'sockets' ? !!world.socketsFilled() : !!world.filled(w.spots), was = !!state.filledWas.get(l.id);
      state.filledWas.set(l.id, all);
      if (!all || (l.once === false && was)) continue;
      fire(lines, state, world, l);
    }
    for (const id of opts.finished || []) finished(lines, state, world, id);
  }

  // The first ready Action-button line here: Action in an area, or (puzzles) at an object / anywhere in it.
  function actionLine(lines, state, world) {
    for (const l of lines || []) {
      const w = l.when;
      let here = false;
      if (w?.type === 'action') here = !!areaOf(w) && !!world.inArea(areaOf(w));
      else if (w?.type === 'use') here = w.object ? !!world.atObject(w.object) : !!world.inPiece?.();
      if (here && ready(l, world)) return l;
    }
    return null;
  }

  window.SideScrollLogicRuntime = Object.freeze({ newState, step, fire, ready, actionLine, noteInside, noteRan });
})();
