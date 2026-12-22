# Mechanics

Every mechanic content can use, whether it is built, and where it is used. **Built** = authored
as data in a lab or editor; **Old** = works, but coded for one puzzle (to be rebuilt on the
general systems); **Planned** = agreed, not built. Engine detail lives in `CLAUDE.md` and the
plan docs named here.

## Moving the player
| Mechanic | Status | How it is authored | Used by |
|---|---|---|---|
| Walk, run, jump | Built | Character Lab (animations, walk start / stop in step) | everything |
| Climb paths | Built | Asset Lab → Climb | P01, P05 (planned climb to the winch) |
| Barrier (invisible wall while a condition holds) | Built | Sequence component | S01 |

## Objects in puzzles
| Mechanic | Status | How it is authored | Used by |
|---|---|---|---|
| Carry, put down, stack | Built | Asset Lab behaviour *Stackable*, collision box (stack height = its top) | P01, P04 |
| Push | Built | Asset Lab behaviour *Pushable* | P03 (cart) |
| Support (stand on it) | Built | Asset Lab behaviour, collision shapes | P01, P03 |
| Sockets | Built | Asset Lab sockets on a host; a rule *When every socket is filled* (10 Dec; was Socket Completion) | P02 |
| Spots and rules | Built (30 Nov) | Puzzle → Logic → Spots / Rules (`docs/PUZZLE_LOGIC_PLAN.md`) | — (P05 lift, planned) |
| Start / Solved state | Built | Puzzle → Set Start / Solved State | all puzzles |
| Entry / Exit completion | Built (10 Dec, converted) | An area + *walks into an area → solved* | P01 |
| Completion reward | Built (10 Dec, converted) | *The puzzle is solved → put an item on the ground* | P02, P03 |
| Cart path (roll into the river) | Built (10 Dec, converted) | A mechanism part following a curve + rules | P03 |
| River / world modifier | Old | Puzzle-owned `worldModifiers` | P03 |
| Terrain detail (sculpted dips and rises) | Built (3 Dec) | Editor → Terrain → Detail | P05 (moat, planned) |
| Water surface (flat water effect) | Built (3 Dec) | Asset Lab → + Add → New water | P05 (moat, planned) |
| Thought nodes | Built | Editor → World objects → Thought | P01, P03 |
| Put an item on the ground (reward to pick up) | Built (10 Dec) | A rule's *Put an item on the ground* | P02, P03 |
| Mechanism part follows a curve | Built (10 Dec) | Puzzle → Logic → a mechanism → a part → **Curve** | P03 |

## Items
| Mechanic | Status | How it is authored | Used by |
|---|---|---|---|
| Inspect, collect, hold, wear | Built | Asset Lab → Interactions | P03, S01 |
| Use with, combine | Built | Asset Lab → Interactions (`docs/ITEMS_PLAN.md`) | P03 |
| Hand button (animate / light) | Built | Asset Lab → Interactions → Hand button | S01 (axe, lantern) |
| Ask for an item | Built | Event step *Ask* | S02 |
| Asset lights | Built | Asset Lab → Light; Light nodes in the editor | home, lamps |

## Story
| Mechanic | Status | How it is authored | Used by |
|---|---|---|---|
| Sequences: components + *When → run event* | Built | Story tab (`docs/SEQUENCE_SYSTEM_DESIGN.md`) | S01, S02 |
| Event steps: control, camera, screen, say / think, move, animate, face, prop, object, wear, item, look, effect, flag, wait for Action | Built | Event timeline | S01, S02 |
| Narration: *Play a voice clip* step (optional caption, take control while it plays) | Built (21 Dec) | Event timeline → Narration row | — |
| Dressing: *Open dressing* action (change clothes on a 3D character; the line waits for ✓) | Built (22 Dec) | Story → *+ Dressing spot here*, or a line's *do* | — |
| Flags and conditions | Built | Flag steps, interactions, rules; Story → Flags | S01, P04 |
| Values: counters (piece / whole game), *value reaches* triggers, compare conditions, *played as* | Built (8 Dec) | Story → + Counter; Puzzle → Logic → Counters; any line's When / Only / Do | — |
| Timers (after / every *n* s, game time) | Built (8 Dec) | Any line's When → After some time | — |
| Mechanism locks (hook): lock where it is / unlock | Built (8 Dec) | A rule's Move a mechanism → Lock / Unlock; value *locked* | — |
| Mechanism follows a value | Built (8 Dec) | Puzzle → Logic → a mechanism → + Follows a value | — |
| Skip, recovery after closing mid-event | Built | automatic | all sequences |

## Planned for the castle gate (P05)
Plan: [`puzzles/P05-castle-gate.md`](puzzles/P05-castle-gate.md) → *Build plan*.
| Mechanic | Status | Notes |
|---|---|---|
| **Mechanisms** — a placed object moves by a value 0–1: turns about a hinge or slides; its collision moves with it | **Built (2 Dec)** | Puzzle → Logic → Mechanisms: a value with any number of behaviours (hold / tap Action at any object or anywhere in the puzzle, a story flag, rules) and the objects bound to it, each turning / sliding (set in the scene with the transform pad), optionally riding on another (6 Dec). Asset Lab → Moves is the per-asset fallback. Reusable for doors, lifts, gates, bridges. |
| **Wind** — hold Action at a winch: the value rises, falls back when let go | **Built (2 Dec)** | ACTION reads HOLD TO WIND; an action slot loops while winding. |
| **Second playable character + swap** — both in the world, swap button, the one left behind keeps holding | **Built (10 Dec)** | Event step *Companion* + the ⇄ button (taking turns). A *Control* step option to choose who is played is still to come. |
| **Hook / lock** — holds a mechanism where it is | **Built (8 Dec)** | A rule's *Move a mechanism → Lock / Unlock*. |
| **Lever** — on / off driver | Planned (stage 3) | |
| **Weight on a platform** — characters and stones each weigh something; a target weight drives a mechanism | Built (8 Dec) | Areas count and weigh what stands in them (assets: Asset Lab → Weight; characters: Character Lab → Weight; the player counts when she stands in it). A mechanism can follow the weight. |
| **Side paths** — leave the path along an authored branch into the scene (round behind something, to a set-back ladder or doorway); collision by her depth | To consider (stage 5) | Not needed for the gate if the winch tower stands on the path. |
| **Mechanism triggers** — "let go of the winch twice" → a thought / an event | Planned (stage 4) | |
