/* SideScroll · asset interactions (what the player can do to an asset)
 * Per asset name, in sidescroll.asset-interactions.v1 (content, Assets area):
 *   { [asset name]: { inspect: { title, text, large, flag }, collect: { label, description, flag },
 *                     wear: { holdsInventory, refuse, flag } } }
 * Inspect: Action near any placed copy (or sequence object) of the asset shows
 * the title and text; `large` shows the asset's picture big on screen (a note to
 * read). Collect: it can be picked up (Pick up in the Inspect view, or straight
 * away when it has no Inspect) into the inventory as an item named `label`.
 * Wear: picking it up puts it on the player instead (a character part marked with
 * this asset in Character Lab → Skin → Worn item shows while it is worn); never in
 * the inventory. `holdsInventory`: while any such asset exists, nothing can be
 * collected until one is worn (`refuse` is what she says).
 * `flag`: a story flag set when it is inspected / picked up (sequence lines can
 * react). Later actions (use…) are further keys beside these.
 * Hold (26 Nov): `hold: { flag, layer }` — `layer`: an action slot (slot-…) whose animation, per
 * character, drives her holding arm over whatever else she is doing (the arm pose); she picks it up into her hand (Pick up in the Inspect view, or
 * straight away) and carries it, drawn with her grip from Character Lab → Props; Action puts it down
 * on the floor in front of her. One thing at a time (no box while holding); not the inventory.
 * Light (26 Nov, not an action — what the asset *is*): `light: { color [r,g,b] 0–1, strength 0–3,
 * radius m, flicker 0–1, flickerSpeed, u, v }` makes every copy glow like a placed Light node, from
 * the point (u across, v up, 0–1) on its picture: placed copies, sequence objects, dropped props and
 * props held in a hand.
 * The hand (29 Nov, docs/ITEMS_PLAN.md → The hand button): `hold.action` {kind 'animate' (slot,
 * label) | 'light' (label)} is what tapping the hand button does while it is held.
 * Items (28 Nov, docs/ITEMS_PLAN.md):
 *  - `say` on collect / hold / wear: a line the player thinks when taking it.
 *  - collect + hold together: it goes into the bag and can be held from there (Items → Hold).
 *  - `inspect.thought`: the inspect text is thought, not shown in a view.
 *  - `use: [{item, say, consume, becomes?: {asset, state?}, gives?, flag?, hint?}]` — using an
 *    item (from the bag, the hand or a carried object) on this asset; `useNo` is the line for
 *    any other item. `hint`: thought on inspecting it while having that item.
 *  - `combine: [{with, makes, say, keep, keepOther}]` — on an item: this + `with` → `makes`
 *    (`keep` / `keepOther`: that item is not used up). Either item's rule counts.
 * DEFAULTS: the built-in cart puzzle's rules, used until the author saves an entry for that
 * asset (an entry saved empty, `{}`, means "nothing", not "the default").
 * Asset Lab edits it (Interactions section); the game reads it.
 */
(() => {
  'use strict';
  const KEY = 'sidescroll.asset-interactions.v1';
  const ACTIONS = Object.freeze({ inspect: 'Inspect', collect: 'Collect', wear: 'Wear', hold: 'Hold' });
  // Story flags as sequence-data.js names them.
  const flagName = v => String(v || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  const NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$/;
  const text = (v, max) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').slice(0, max) : '');

  function cleanInspect(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const out = { title: text(raw.title, 80).trim(), text: text(raw.text, 2000), large: !!raw.large };
    if (raw.thought) out.thought = true; // thought by the player, not shown in a view
    const flag = flagName(raw.flag); if (flag) out.flag = flag;
    return out;
  }
  const withSay = (out, raw) => { const say = text(raw.say, 200).trim(); if (say) out.say = say; return out; };
  function cleanCollect(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const out = { label: text(raw.label, 60).trim(), description: text(raw.description, 400) };
    const flag = flagName(raw.flag); if (flag) out.flag = flag;
    if (raw.many) out.many = true; // the player may carry more than one (30 Nov); else "I already have one of those."
    return withSay(out, raw);
  }
  function cleanWear(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const out = { holdsInventory: !!raw.holdsInventory, refuse: text(raw.refuse, 120).trim() };
    const flag = flagName(raw.flag); if (flag) out.flag = flag;
    return withSay(out, raw);
  }
  function cleanHold(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const out = {};
    if (/^slot-[a-z0-9-]{3,60}$/.test(String(raw.layer || ''))) out.layer = raw.layer;
    const flag = flagName(raw.flag); if (flag) out.flag = flag;
    // Into the bag + Can be held: picked up into the hand unless `toBag` (29 Nov).
    if (raw.toBag) out.toBag = true;
    // In the hand: what the hand button's tap does (29 Nov). 'animate' plays an action slot
    // (and uses the item on what is in reach: its Use with rules); 'light' turns its light on
    // and off; none = the tap puts it down. `label` is the button's word (e.g. Chop).
    const kind = raw.action?.kind;
    if (kind === 'light') out.action = { kind, ...(text(raw.action.label, 14).trim() ? { label: text(raw.action.label, 14).trim() } : {}) };
    else if (kind === 'animate') {
      const slot = /^(slot-[a-z0-9-]{3,60}|idle|walk|run|jump|climb)$/.test(String(raw.action.slot || '')) ? raw.action.slot : '';
      // body: what the animation drives — 'arms' (both arms, over walking / standing), 'upper'
      // (arms, back, neck and head; the default) or 'whole' (everything; she stands still).
      const body = ['arms', 'whole'].includes(raw.action.body) ? raw.action.body : '';
      out.action = { kind, ...(slot ? { slot } : {}), ...(body ? { body } : {}), ...(text(raw.action.label, 14).trim() ? { label: text(raw.action.label, 14).trim() } : {}) };
    }
    return withSay(out, raw);
  }
  const STATE = /^[a-z0-9][a-z0-9-]{0,39}$/;
  const itemName = v => (NAME.test(String(v || '')) ? String(v) : '');
  // Use with: what happens when the player uses `item` on this asset.
  function cleanUse(raw) {
    if (!Array.isArray(raw)) return null;
    const out = [];
    for (const r of raw.slice(0, 16)) {
      if (!r || typeof r !== 'object') continue;
      const rule = { item: itemName(r.item), consume: r.consume !== false };
      const say = text(r.say, 200).trim(); if (say) rule.say = say;
      const hint = text(r.hint, 200).trim(); if (hint) rule.hint = hint;
      const asset = itemName(r.becomes?.asset), state = STATE.test(String(r.becomes?.state || '')) ? r.becomes.state : '';
      if (asset || state) rule.becomes = { ...(asset ? { asset } : {}), ...(state ? { state } : {}) };
      const gives = itemName(r.gives); if (gives) rule.gives = gives;
      const flag = flagName(r.flag); if (flag) rule.flag = flag;
      out.push(rule);
    }
    return out.length ? out : null;
  }
  // Combines with (on an item): this + `with` → `makes`.
  function cleanCombine(raw) {
    if (!Array.isArray(raw)) return null;
    const out = [];
    for (const r of raw.slice(0, 16)) {
      if (!r || typeof r !== 'object') continue;
      const rule = { with: itemName(r.with), makes: itemName(r.makes) };
      const say = text(r.say, 200).trim(); if (say) rule.say = say;
      if (r.keep) rule.keep = true;
      if (r.keepOther) rule.keepOther = true;
      out.push(rule);
    }
    return out.length ? out : null;
  }
  const LIGHT_DEFAULT = Object.freeze({ color: [1, 0.78, 0.45], strength: 1.2, radius: 4, flicker: 0.15, flickerSpeed: 3, u: 0.5, v: 0.5 });
  function cleanLight(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const n = (x, lo, hi, f) => { const k = Number(x); return Number.isFinite(k) ? Math.min(hi, Math.max(lo, k)) : f; };
    const d = LIGHT_DEFAULT;
    const color = Array.isArray(raw.color) && raw.color.length >= 3 ? raw.color.slice(0, 3).map((c, i) => n(c, 0, 1, d.color[i])) : [...d.color];
    return { color, strength: n(raw.strength, 0, 3, d.strength), radius: n(raw.radius, 0.5, 20, d.radius),
      flicker: n(raw.flicker, 0, 1, d.flicker), flickerSpeed: n(raw.flickerSpeed, 0.2, 8, d.flickerSpeed),
      u: n(raw.u, 0, 1, d.u), v: n(raw.v, 0, 1, d.v) };
  }
  function cleanEntry(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const out = {};
    const inspect = cleanInspect(raw.inspect);
    if (inspect) out.inspect = inspect;
    const collect = cleanCollect(raw.collect);
    if (collect) out.collect = collect;
    const wear = cleanWear(raw.wear);
    if (wear) out.wear = wear;
    const hold = cleanHold(raw.hold);
    if (hold) out.hold = hold;
    const light = cleanLight(raw.light);
    if (light) out.light = light;
    const use = cleanUse(raw.use);
    if (use) out.use = use;
    const useNo = text(raw.useNo, 200).trim();
    if (useNo) out.useNo = useNo;
    const combine = cleanCombine(raw.combine);
    if (combine) out.combine = combine;
    return Object.keys(out).length ? out : null;
  }
  // The built-in cart puzzle (it used to be hard-coded in the game).
  const DEFAULTS = Object.freeze({
    'axle-pin': { collect: { label: 'Axle Pin', description: 'A sturdy pin that looks like it belongs to a wheel.',
      say: 'A solid metal axle pin. This looks like it belongs to a wheel.' } },
    'cart-wheel-loose': { inspect: { title: '', text: 'A loose cart wheel. It looks usable, but it needs a way to attach.', large: false, thought: true },
      use: [{ item: 'axle-pin', consume: true, say: 'That fits. I think I can try this on the cart now.',
        hint: 'I think my axle pin will fit that wheel.', becomes: { asset: 'cart-wheel-ready' } }] },
    'handcart-broken': { inspect: { title: '', text: 'A broken cart. Maybe it would work with a new wheel.', large: false, thought: true },
      use: [{ item: 'cart-wheel-ready', consume: true, say: 'That did it. The cart should move now.',
        hint: 'This repaired wheel looks like it should fit the cart.', becomes: { asset: 'handcart', state: 'repaired' } }] }
  });
  function load() {
    let raw = {};
    try { raw = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (_) { raw = {}; }
    const out = {};
    for (const [name, entry] of Object.entries(DEFAULTS)) if (!Object.prototype.hasOwnProperty.call(raw, name)) out[name] = cleanEntry(entry);
    for (const [name, entry] of Object.entries(raw)) {
      if (!NAME.test(name)) continue;
      const clean = cleanEntry(entry);
      if (clean) out[name] = clean;
    }
    return out;
  }
  function get(name) { return load()[name] || null; }
  // Replace one asset's interactions (null / nothing set removes it). Returns what is stored.
  function set(name, entry) {
    if (!NAME.test(String(name || ''))) return load();
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (_) { saved = {}; }
    const clean = cleanEntry(entry);
    // Only the device's own entries are written (not the defaults). An asset with a default
    // that is emptied is kept as {} so the default does not come back.
    if (clean) saved[name] = clean; else if (DEFAULTS[name]) saved[name] = {}; else delete saved[name];
    try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (_) {}
    return saved; // what is stored (the device's own entries, not the defaults)
  }
  // Reset one asset to its built-in default (or to nothing).
  function reset(name) {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (_) { saved = {}; }
    delete saved[name];
    try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (_) {}
    return saved;
  }
  const hasDefault = name => Object.prototype.hasOwnProperty.call(DEFAULTS, name);
  window.SideScrollInteractions = Object.freeze({ KEY, ACTIONS, LIGHT_DEFAULT, DEFAULTS, load, get, set, reset, hasDefault, cleanEntry, cleanLight, flagName });
})();
