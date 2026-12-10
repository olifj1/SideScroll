/* SideScroll · old coded puzzle systems → rules (window.SideScrollPuzzleLegacy) — logic stage 6,
 * docs/LOGIC_SYSTEM_PLAN.md.
 *
 * Until 10 Dec 2026 a puzzle's `logic` array could hold four coded systems besides its rules record:
 *   'entry-exit'        {entryMode, entryEdge, exitMode, exitEdge, entryX, exitX} — solved on crossing the exit line
 *   'socket-completion' {}                         — solved when every socket holds its piece
 *   'completion-reward' {itemId, asset, height, offsetX} — the reward appears when the puzzle is solved
 *   'cart-path'         {targetObjectId}           — the cart rolls along the puzzle's cart path (kept beside the logic,
 *                                                     `cartPath` / `cartPathDraft`) once pushed to its start
 * Their code is gone. Saved data still has them (start states, templates, built-in content, old exports), so each
 * load turns them into areas, rules and a mechanism in the puzzle's rules record, with fixed ids — the same result
 * every time, until the author saves the puzzle and only the rules are kept:
 *   Exit area sp-legexit + rule pr-legexit (walk into it → solved)
 *   rule pr-legsock (every socket filled → solved)
 *   rule pr-legrewd (the puzzle is solved → put the item on the ground)
 *   Cart start area sp-legcart (accepts the cart), mechanism mc-legcart (the cart follows the old path; its Rules
 *   behaviour ct-legcart takes the path's duration), rules pr-legcart (cart in the area → it rolls, "There it goes…")
 *   and pr-legland (fully rolled → the cart is the landed handcart, "That should hold…", solved).
 * Pure: the game hands it what it can't know itself (bounds, the floor at the marker, the cart path, the cart).
 * Tests: node tools/test_logic.js.
 */
(() => {
  'use strict';
  const PL = window.SideScrollPuzzleLogic;
  if (!PL) return;
  const TYPES = Object.freeze(['entry-exit', 'socket-completion', 'completion-reward', 'cart-path']);
  const IDS = Object.freeze({ exitArea: 'sp-legexit', exit: 'pr-legexit', sockets: 'pr-legsock', reward: 'pr-legrewd',
    cartArea: 'sp-legcart', cartMech: 'mc-legcart', cartControl: 'ct-legcart', cartGo: 'pr-legcart', cartLand: 'pr-legland' });
  const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const r2 = v => Math.round(v * 1000) / 1000;
  const isLegacy = record => TYPES.includes(record?.type);

  // Where the old exit line was (m from the marker) and which way the player went through it.
  function exitLine(record, bounds) {
    const at = (mode, edge, manual) => (mode === 'manual' && Number.isFinite(Number(manual)) ? Number(manual)
      : edge === 'max' ? num(bounds?.maxX, 0) : num(bounds?.minX, 0));
    const entry = at(record.entryMode === 'manual' ? 'manual' : 'bounds', record.entryEdge === 'max' ? 'max' : 'min', record.entryX);
    const exit = at(record.exitMode === 'manual' ? 'manual' : 'bounds', record.exitEdge === 'min' ? 'min' : 'max', record.exitX);
    return { x: exit, direction: exit >= entry ? 1 : -1 };
  }

  // records: the puzzle's logic array as saved (any order, raw). ctx: {bounds {minX, maxX} (m from the marker),
  // floorY (the floor at the marker, world y), cartPath (the saved cart path: x from the marker, world y), cartObject
  // (the cart's puzzle object id)}. → {logic: the array without the old systems and with the rules record (or the
  // same array when there was nothing to convert), converted: [rule ids made here]}.
  function convert(records, ctx = {}) {
    const list = Array.isArray(records) ? records : [];
    const legacy = new Map();
    for (const r of list) if (isLegacy(r) && !legacy.has(r.type)) legacy.set(r.type, r);
    if (!legacy.size) return { logic: list, converted: [] };
    const keep = list.filter(r => !isLegacy(r) && r?.type !== PL.TYPE);
    const base = list.find(r => r?.type === PL.TYPE);
    const raw = base ? JSON.parse(JSON.stringify(base)) : { id: PL.RECORD_ID, type: PL.TYPE };
    const spots = raw.spots = Array.isArray(raw.spots) ? raw.spots : [];
    const rules = raw.rules = Array.isArray(raw.rules) ? raw.rules : [];
    const mechanisms = raw.mechanisms = Array.isArray(raw.mechanisms) ? raw.mechanisms : [];
    const has = (arr, id) => arr.some(x => x?.id === id);
    const converted = [];
    const rule = r => { if (!has(rules, r.id)) { rules.push(r); converted.push(r.id); } };
    const solve = { type: 'solve' };

    if (legacy.has('socket-completion')) {
      rule({ id: IDS.sockets, name: 'All pieces fitted', when: { type: 'sockets' }, do: [solve] });
    } else if (legacy.has('entry-exit')) {
      // A 3 m area just past the old line: walking into it is crossing the line.
      const line = exitLine(legacy.get('entry-exit'), ctx.bounds);
      if (!has(spots, IDS.exitArea)) spots.push({ id: IDS.exitArea, name: 'Exit', mode: 'floor', dx: r2(line.x + line.direction * 1.5), dz: 0, width: 3, depth: 6, accepts: { kind: 'any' }, snap: false });
      rule({ id: IDS.exit, name: 'Reach the exit', when: { type: 'enter', spot: IDS.exitArea }, do: [solve] });
    }

    const path = ctx.cartPath, cart = typeof ctx.cartObject === 'string' ? ctx.cartObject : '';
    if (legacy.has('cart-path') && path?.enabled === true && cart && path.start && path.land) {
      const floor = num(ctx.floorY, 0);
      const pt = (p, d) => ({ x: r2(num(p?.x, d.x)), y: r2(num(p?.y, d.y + floor) - floor) });
      const s = pt(path.start, { x: 0, y: 0 }), e = pt(path.land, { x: s.x + 3, y: s.y });
      const c1 = pt(path.c1, { x: s.x + (e.x - s.x) / 3, y: s.y }), c2 = pt(path.c2, { x: s.x + (e.x - s.x) * 2 / 3, y: e.y });
      const direction = Math.sign(e.x - s.x) || 1;
      const seconds = Math.min(8, Math.max(0.75, num(path.duration, 2.75)));
      if (!has(spots, IDS.cartArea)) spots.push({ id: IDS.cartArea, name: 'Cart start', mode: 'floor', dx: r2(s.x + direction * 0.5), dz: r2(num(path.start.z, 0)), width: 1.4, depth: 3, accepts: { kind: 'object', object: cart }, snap: false });
      if (!has(mechanisms, IDS.cartMech)) mechanisms.push({ id: IDS.cartMech, name: 'Cart roll',
        parts: [{ object: cart, start: 'placed', move: { kind: 'path', x0: s.x, y0: s.y, x1: c1.x, y1: c1.y, x2: c2.x, y2: c2.y, x3: e.x, y3: e.y,
          spin: -num(path.finalRotationDeg, 0), speeds: [num(path.speedStart, 1), num(path.speedMid, 1), num(path.speedEnd, 1)] } }],
        controls: [{ id: IDS.cartControl, kind: 'rules', open: seconds, close: seconds }] });
      rule({ id: IDS.cartGo, name: 'Cart reaches the slope', when: { type: 'spots', spots: [IDS.cartArea] }, do: [{ type: 'mech', mech: IDS.cartMech, to: 'open' }, { type: 'think', text: 'There it goes…' }] });
      rule({ id: IDS.cartLand, name: 'Cart lands', when: { type: 'value', value: { type: 'mech', mech: IDS.cartMech }, op: 'gte', n: 100 },
        do: [{ type: 'swap', object: cart, asset: 'handcart', state: 'landed' }, { type: 'think', text: 'That should hold. I can get across now.' }, solve] });
    }

    if (legacy.has('completion-reward')) {
      const r = legacy.get('completion-reward');
      const item = typeof r.itemId === 'string' && r.itemId ? r.itemId : 'forest-key';
      rule({ id: IDS.reward, name: 'Reward', when: { type: 'solved' }, do: [{ type: 'place', item }] });
    }
    return { logic: [...keep, PL.normalise(raw)], converted };
  }

  window.SideScrollPuzzleLegacy = Object.freeze({ TYPES, IDS, isLegacy, convert, exitLine });
})();
