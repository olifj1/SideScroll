# Game content catalogue

One place that says **what is in the game**: every puzzle and every story sequence, what the
player does, which mechanics it uses and what it still needs. Started 2 Dec 2026.

- Game design (story, places, why) stays in the Design Lab (`design-doc.json`).
- Engine and editor detail stays in the other `docs/` files and `CLAUDE.md`.
- This catalogue sits between them: one page per piece of content, written as it is built, so
  common mechanics are easy to spot and nothing is forgotten.

**Keep it current:** when a puzzle or sequence is added or changed — in a session or from what
the author describes — update its page and the tables below in the same change. New pages
start from [`TEMPLATE.md`](TEMPLATE.md). Mechanics have their own list:
[`MECHANICS.md`](MECHANICS.md).

## Puzzles

| # | Puzzle | Place | Status | Main mechanics |
|---|---|---|---|---|
| P01 | [The fallen tree](puzzles/P01-fallen-tree.md) | 02 Deep forest | In the game | carry, stack, climb over, entry / exit |
| P02 | [The stone wall](puzzles/P02-stone-wall.md) | 02 Deep forest | Partly (rules, 10 Dec) | sockets, completion reward |
| P03 | [The broken bridge](puzzles/P03-broken-bridge.md) | 02 Deep forest | In the game (rules, 10 Dec) | inspect, bag, use, combine, push, cart path, river |
| P04 | [Stone tile picture](puzzles/P04-stone-tiles.md) | not placed | Test layout | carry, stack height, start / solved state |
| P05 | [The castle gate](puzzles/P05-castle-gate.md) | 03 Settlement → keep | Planned | climb, wind, mechanisms, the fox (taking turns), hook, lever, weighted lift |

## Sequences

| # | Sequence | Place | Status | Main mechanics |
|---|---|---|---|---|
| S01 | [Father goes to town](sequences/S01-father-goes-to-town.md) | 01 Home | In the game | control, camera, bars, say, animate, prop *let go*, flags, barrier, wear the bag, collect |
| S02 | [The eccentric survivor](sequences/S02-eccentric-survivor.md) | woodland (x 63) | In the game | control, camera, bars, say, ask for an item, move |

## Mechanics at a glance

Which content uses what (✓ uses it, ◐ planned). Full descriptions and status in
[`MECHANICS.md`](MECHANICS.md).

| Mechanic | P01 | P02 | P03 | P04 | P05 | S01 | S02 |
|---|---|---|---|---|---|---|---|
| Carry / put down | ✓ | ✓ | ✓ | ✓ | ◐ | | |
| Stack (stack height) | ✓ | | | ✓ | ◐ | | |
| Climb paths | ✓ | | | | ◐ | | |
| Push | | | ✓ | | | | |
| Sockets (old) | | ✓ | (✓) | | | | |
| Spots and rules (new) | | | | | ◐ | | |
| Start / solved state | ✓ | ✓ | ✓ | ✓ | ◐ | | |
| Inspect / collect / hold / wear | | | ✓ | | | ✓ | |
| Use with / combine | | | ✓ | | | | |
| Ask for an item | | | | | | | ✓ |
| Thoughts (nodes, rules) | ✓ | | ✓ | | ◐ | ✓ | |
| Flags and conditions | | | | | ◐ | ✓ | |
| Barrier | | | | | | ✓ | |
| Story control, camera, bars, say | | | | | ◐ | ✓ | ✓ |
| Character moves / animates | | | | | ◐ | ✓ | ✓ |
| Mechanisms (moving parts) | | | | | ◐ | | |
| Wind (hold Action) | | | | | ◐ | | |
| Lever | | | | | ◐ | | |
| Weight on a platform | | | | | ◐ | | |
| Second playable character, swap | | | | | ◐ | | |
| River / world change | | | ✓ | | | | |
| Lights, held lantern | | | | | | (✓) | |

## Common threads worth noticing
- **Something heavy changes the world** — the retired counterweight plank, the cart rolling
  into the river, the castle lift. A shared *weight* driver (P05) can serve all three.
- **"Opens a bit at a time"** — the castle drawbridge and portcullis; later doors, lifts,
  water levels. One *mechanism* system (a value 0–1 moving parts) covers them.
- **Find the right piece** — the stone wall sockets, the stone tiles, items asked for in S02.
  Spots that accept one asset already express it; the old sockets still need rebuilding on it.
- **Items given in a sequence are taken back by its Reset** — S01's bag, S02's food; keep it
  that way for anything new.
