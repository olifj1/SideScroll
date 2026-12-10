/* SideScroll · taking turns (window.SideScrollSwap) — logic stage 7, docs/content/puzzles/P05-castle-gate.md.
 *
 * A sequence's character can become the player's **companion** (event step `companion`, action 'join' / 'leave').
 * While it is, a ⇄ button lets the player swap: she plays the companion's character where it stands, and the
 * character she was playing stays behind as that sequence character, where she left it (holding a winch she was
 * winding, say). Swapping again swaps back. One joystick, one character at a time — taking turns.
 *
 * Kept in story progress (so it survives closing the game, and sequence / story Reset undo it):
 *   swap: {companion: 'sq-…:c-…' (component key), home: character id (who the player was when it joined),
 *          playing: true while the player plays the companion's character}
 * The character left behind is the component's progress `character` override (the game draws it like any sequence
 * character). The game hands this module what it needs (create(api)); nothing here touches the scene directly.
 *
 * api: {
 *   progress()                    story progress object (has `components`)
 *   save()                        save story progress
 *   frame(key)                    the companion's frame now: {x, z, facing, id (character drawn), hidden} or null
 *   defaultCharacter(key)         the component's own character id
 *   playerId()                    character the player plays now
 *   player()                      {x, facing}
 *   setPlayer(id, at)             play as id (show, don't save the device's choice); at {x, facing} or null = stay
 *                                 → true when applied (a library character may still be loading → false: tried again)
 *   setComponent(key, patch)      write the component's progress: {character (null = its own), x, depth, facing}
 *   canSwap()                     not editing, not in an event holding control, not jumping / climbing / carrying
 *   nameOf(id)                    a character's display name
 *   onSwap(playingCompanion)      after a swap (the game keeps a winch held, …)
 *   host                          element the button goes in (document.body)
 * }
 */
(() => {
  'use strict';
  function create(api) {
    let button = null, shown = false, label = '', pendingAt = 0;
    const state = () => api.progress()?.swap || null;
    function ensureButton() {
      if (button || !api.host) return button;
      button = document.createElement('button');
      button.type = 'button';
      button.id = 'sidescroll-turns';
      button.className = 'sidescroll-turns';
      button.hidden = true;
      button.setAttribute('aria-label', 'Swap who you play');
      button.addEventListener('pointerdown', e => { e.stopPropagation(); }, { passive: true });
      button.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); swap(); });
      api.host.append(button);
      return button;
    }
    // The companion joins: from now on the player can swap to it (a companion already there is let go first).
    function join(key) {
      if (!key) return;
      const s = state();
      if (s?.companion === key) return;
      if (s) leave(s.companion);
      api.progress().swap = { companion: key, home: api.playerId(), playing: false };
      api.save();
    }
    // It leaves: if the player is playing it, she swaps back first (where it stands).
    function leave(key) {
      const s = state();
      if (!s || (key && s.companion !== key)) return;
      if (s.playing) exchange(s, false, true);
      delete api.progress().swap;
      api.save();
    }
    // Swap places and characters with the companion. force: even when canSwap() says no (leaving, Reset).
    function exchange(s, toCompanion, force = false) {
      const f = api.frame(s.companion);
      if (!f || (!force && f.hidden)) return false;
      const me = api.player(), next = toCompanion ? api.defaultCharacter(s.companion) : s.home;
      if (!next || !api.setPlayer(next, { x: f.x, facing: f.facing })) return false;
      api.setComponent(s.companion, { character: toCompanion ? s.home : null, x: me.x, depth: 0, facing: me.facing });
      s.playing = toCompanion;
      api.save();
      api.onSwap?.(toCompanion);
      return true;
    }
    function swap() {
      const s = state();
      if (!s || !api.canSwap()) return false;
      return exchange(s, !s.playing);
    }
    // Back to how it was before the companion joined (sequence / story Reset): the player plays her own character
    // again where she is; the companion is its own character again (its place is the Reset's business).
    function reset(keyPrefix = '') {
      const s = state();
      if (!s || (keyPrefix && !s.companion.startsWith(keyPrefix))) return;
      if (s.playing) { api.setPlayer(s.home, null); api.setComponent(s.companion, { character: null }); }
      delete api.progress().swap;
      api.save();
    }
    // Each frame: keep playing the companion after a reload (a library character may load late), and the button.
    function update(now = performance.now()) {
      const s = state();
      if (s?.playing) {
        const want = api.defaultCharacter(s.companion);
        if (want && api.playerId() !== want && now - pendingAt > 500) { pendingAt = now; api.setPlayer(want, null); }
      }
      const f = s ? api.frame(s.companion) : null;
      const show = !!(s && f && !f.hidden && api.canSwap());
      const text = show ? `⇄ ${api.nameOf(s.playing ? s.home : api.defaultCharacter(s.companion)) || 'Swap'}` : label;
      if (show !== shown) { shown = show; const b = ensureButton(); if (b) b.hidden = !show; }
      if (text !== label) { label = text; const b = ensureButton(); if (b) b.textContent = text; }
    }
    return Object.freeze({ join, leave, swap, reset, update, state });
  }
  window.SideScrollSwap = Object.freeze({ create });
})();
