# One logic system for puzzles and sequences: plan (agreed 6 Dec 2026)

**Goal:** one general way of saying *what happens when*, shared by puzzles and sequences, that
grows a piece at a time (a new trigger, action, value or component) until a whole game's worth of
puzzles and story can be built **without hard-coded behaviour**. Puzzles and sequences become two
uses of the same system, not two systems.

This plan replaces nothing yet. It builds on `SEQUENCE_SYSTEM_DESIGN.md` (sequences, events, roles,
flags), `PUZZLE_LOGIC_PLAN.md` (spots, rules) and the mechanisms of 2–6 Dec, and says how they join.

---

## 1. Where things stand (honest evaluation)

### What we have
| Area | Pieces | Where |
|---|---|---|
| **Sequences** | Placed with an anchor; components *character, mark, zone, object, barrier*; logic lines **When → (only if) → run event**; WHEN = loads, enter / leave zone, Action in zone, another line finishes, flag set | `sequence-data.js`, `sequence-editor.js`, runtime in `sidescroll.js` |
| **Events** | Reusable timed steps with roles: move, animate, face, say, think, wait, flag, show, control, camera, screen, prompt, item, effect, prop, look, object, wear, ask | same |
| **Puzzles** | Placed with a marker; objects with Start / Solved state; **spots** + **rules** (*spots filled → only if flags → do* think / flag / hide / swap / give / mech / solve); **mechanisms** (value 0–1, behaviours hold / tap / flag / rules, bound objects that turn / slide / ride on each other) | `puzzle-logic.js`, `puzzle-logic-editor.js`, runtime in `sidescroll.js` |
| **Old coded puzzle systems** | Cart Path, Socket Completion, Completion Reward, Entry / Exit; counterweight; river modifier | hard-coded in `sidescroll.js` |
| **Items** | Inspect / collect / hold / wear, use-with, combine, ask; their flags | `asset-interactions.js` + runtime |
| **World nodes** | Thought nodes, Camera nodes, Light nodes (each with its own reach radius) | editor nodes in `sidescroll.js` |
| **Shared state** | Story flags (yes / no, game-wide); puzzle progress; story progress | localStorage progress keys |

### What is good and should be kept
- **Everything is data**, cleaned by small pure modules that both the editor and the game use;
  Save / Undo / Reset / Complete / publishing all already work on it.
- **Sequences have the right shape**: a placed thing with components and *When → run* lines, and
  a reusable library (events with roles). That is the shape the whole system should have.
- **Events + roles** are a strong reusable unit: one *Greet and leave* used anywhere.
- **Flags** already connect everything (steps, rules, items, barriers, conditions).
- **Mechanisms** are a good primitive: a value and things bound to it.
- `seqApplyStepInstant` is already the *one place* a step's lasting result is defined (used by
  Skip, Complete and recovery) — the pattern every action should follow.

### What is wrong for the long term
1. **Two logic languages.** Sequence lines (*When → run event*) and puzzle rules (*spots filled →
   do actions*) are separate: different triggers, different actions, different editors, different
   graphs (`story-flow.js` vs the puzzle graph). A puzzle can't use *walk into a zone*; a sequence
   can't use *spot filled*.
2. **Duplicated ideas.**
   - *Areas*: sequence **zones**, puzzle **spots**, and the radius of thought / camera nodes are all
     "a region that notices something", built three times.
   - *Actions*: think, flag, object hide / swap, give item exist both as event steps and as rule
     actions, implemented twice.
   - *Ways to move a mechanism*: its Tap and Flag behaviours are really *When … → open / close*
     lines living in the wrong place.
3. **Narrow triggers.** Puzzle rules fire only on *spots filled*. Missing everywhere: *value
   reaches …*, *item used on*, *inspected / picked up*, *puzzle solved*, *timer*, *mechanism
   opened / closed*, *character arrives at a mark*.
4. **Only yes / no state.** No numbers: no counters (*wound it twice*), no weights (*enough stones
   in the lift*), no comparisons.
5. **Scope walls.** Puzzle logic only sees its own objects; a sequence only its own components. A
   mechanism can't move scenery; a sequence can't open a puzzle's gate except through a flag.
6. **Hard-coded leftovers.** The old puzzle systems still sit in `sidescroll.js` (~26,000 lines),
   as does all the new runtime. There are no automated tests of any logic.

**Verdict:** the pieces are right and most of the data can stay, but adding more components on
top of two languages would multiply the problems. Join them first (stages 1–3 below), then grow.

---

## 2. The model

Five words, used the same way in puzzles and sequences.

### 2.1 Pieces (the placed containers)
A **piece** is anything placed along the journey with its own components, logic and progress:
today's **sequences** and **puzzles**. They keep their own editors and names, but share one core:
- anchor / marker, components placed relative to it, **logic lines**, progress, Reset / Complete,
  unique or template.
- What stays different: puzzles have **objects with Start / Solved states** and *solved*; sequences
  have **characters** and **events**. Both may use each other's components (a puzzle with a
  character in it; a sequence with a mechanism).
- *Open question at the end:* whether puzzles and sequences eventually become one thing.

### 2.2 Components (what logic can name)
Shared kinds, usable in both pieces:
| Kind | What it is | Today |
|---|---|---|
| **Area** | A region that notices *the player*, *objects* (any / a kind / a particular one), or both; counts and weighs what is inside; may be on the floor or stacked on another area | zone (player) + spot (objects) → merged |
| **Mark** | A named place (x, depth, facing) | mark |
| **Object** | An asset in the scene: show / hide / swap / take | sequence object, puzzle object |
| **Character** | A library character placed in the piece | sequence character |
| **Barrier** | Invisible wall while a condition holds | barrier (condition may now use values) |
| **Mechanism** | A value 0–1, the objects bound to it (turn / slide / ride on), and *continuous* controls (Hold Action) | puzzle mechanism |
| **Counter** *(new)* | A named number, local to the piece | — |

### 2.3 Values (what logic can read)
- **Flags** — yes / no, game-wide (unchanged; story flags).
- **Counters** — numbers, local to a piece (later also game-wide, *story numbers*).
- **Built-in readings** — a mechanism's value, an area's count / weight, the number of items held,
  which character is being played.

### 2.4 Lines: *When → only if → do*
One line format for both pieces (sequence lines and puzzle rules become the same thing):
- **When** (one trigger):
  - the piece starts · the player enters / leaves an **area** · presses Action in an area
    (button word set here) · an area becomes **filled** / emptied (all / any / count of areas)
  - a **value** reaches / passes a number (mechanism open / closed / 0.5; counter = 3)
  - a **flag** is set / cleared · another line **finishes**
  - an **item** is used on an object / picked up / inspected · the puzzle is **solved**
  - a **timer** (after *n* s, once or repeating) · a character **arrives** at a mark
- **Only if**: the existing flag conditions + **compare a value** (*weight ≥ 2*, *counter < 3*) +
  *who is being played*.
- **Do** (in order, any number):
  - **instant actions**: set / clear flag · add to / set a counter · mechanism open / close / toggle
    / set to a value · object appear / disappear / change · give / take item · think a line ·
    puzzle solved / reset · barrier on / off (via its condition)
  - **run an event** (timed steps with roles, as today).
- **Once / every time**, as today.

**One action catalogue.** Instant actions and event steps come from one list of definitions: an
event step *is* an action with a time and a role. Each action is implemented once (start,
instant result for Skip / Complete / recovery, undo for Reset) — the `seqApplyStepInstant`
pattern for everything.

### 2.5 Continuous controls stay on the mechanism
Things that happen *while* something is held (Hold Action to wind, falls back when let go) are
not events, so they stay a mechanism control. Everything one-shot moves to lines:
*Tap Action at the lever* = **When** Action in area → **do** toggle mechanism; *flag behaviour* =
**When** flag set → open / **When** cleared → close. (Converted automatically.)

---

## 3. Architecture
- **`logic-core.js`** *(new, pure, shared)*: the trigger / condition / action / value definitions,
  `normalise` for lines, sentences for the list and graph, migration of old records. Replaces the
  duplicated parts of `sequence-data.js` and `puzzle-logic.js` (both keep their own containers).
- **`logic-runtime.js`** *(new, pure)*: evaluates lines each frame against a small **world adapter**
  (where is the player, what is in an area, values, flags) and asks the adapter to apply actions.
  No DOM, no WebGL — so it can be tested.
- **`sidescroll.js`** keeps the adapter (drawing, physics, characters, the event-step player) and
  loses the duplicated rule / zone / spot code and, later, the old coded puzzles.
- **Editor**: one shared line editor and sentence builder (`logic-editor-kit.js`) used by the Story
  tab and the Puzzle Logic tab; one graph (`story-flow.js` grows to show puzzle pieces too); the
  Flags page becomes **Flags & values** (*where each is set / read*).
- **Tests**: `tools/test_logic.js` (node, like `test_migrations.js`) runs lines against a fake world:
  every trigger, condition and action has a case; old records migrate the same each time.

## 4. Storage
- **No new storage keys** for content: lines stay in the sequence bodies and the puzzle logic
  record; areas / counters / mechanisms are components in those. Progress keeps its keys, adding
  `counters {id: n}` beside `flags` / `mechanisms`.
- Old shapes are read forever and rewritten on the next Save: zone → area (player), spot → area
  (objects), puzzle rule → line (trigger *areas filled*), mechanism Tap / Flag behaviours → lines,
  mechanism `driver` → Hold control.
- `SIDESCROLL_EXPORT_COVERAGE.md`, the storage catalogue (if a key is added) and the bake tool's
  migrations (`saved_data_migrations.py`, `test_migrations.js`) are updated in the same change as
  any format change.

## 5. Stages (each one usable on its own)
1. **Shared vocabulary** — `logic-core.js` with today's triggers, conditions and actions from both
   sides; both editors read sentences from it; `tools/test_logic.js`. *No behaviour change.*
2. **One line format** — puzzle rules become lines (trigger *areas filled*), puzzles gain the
   sequence triggers (zones, Action, flags, finishes, timers), sequences gain *areas filled* and the
   puzzle actions. Shared line editor; Tap / Flag mechanism behaviours become lines.
3. **Values** — counters, *value reaches* triggers, *compare* conditions, mechanism value / area
   count / weight readings; barriers and mechanisms can follow values. *(The castle gate's weight.)*
4. **Areas and components everywhere** — zone + spot → area; mechanisms, objects, barriers usable in
   sequences, characters in puzzles; thought nodes become areas with a *think* line.
5. **Runtime out of `sidescroll.js`** — `logic-runtime.js` + adapter; the player is carried by
   moving parts; mechanism notches / locks (*hook*).
6. **Rebuild the old puzzles as content** (Fallen Tree, Stone Wall, Broken Bridge with its cart and
   river) and delete Cart Path, Socket Completion, Completion Reward, Entry / Exit and the
   counterweight from the code. *(After this nothing puzzle-specific is hard-coded.)*
7. **Castle gate stages 2–4** on top: playing as the fox and swapping, hook (a mechanism lock
   action), lever (a line), weight (area weight value), story hooks.

Stages 1–2 are the important ones; together about two sessions. 3–4 one or two more; 5–6 can run
alongside new content.

## 6. Adding something new later (the checklist)
A new mechanic should only ever be one of:
- a **trigger** (when), a **condition**, an **action** (with its instant / undo result), a **value**
  reading, or a **component kind** —
- defined once in `logic-core.js`, run in `logic-runtime.js` (+ the adapter if it touches the world),
  a test in `tools/test_logic.js`, a row in `docs/content/MECHANICS.md`, an ⓘ text.
If it can't be expressed as one of those, the model is missing a word — discuss before coding it in.

## 7. Decisions (6 Dec)
1. **Puzzles and sequences** — aim for **one placed piece** that can hold story parts, puzzle parts
   or both (mixing story and puzzles), with Story and Puzzle views in the editor. Stages 1–4 make
   them identical underneath; the final merge is decided after stage 4.
2. **Counters** — both scopes, chosen when a counter is made: *this piece* or *whole game*.
3. **Who is playing** — a condition (*only while the fox / Aureli is played*) and a trigger filter,
   added with the values in stage 3, ready for the swap.
4. **Timers** — game time: they stop whenever the game is paused (the editor's pause, an open Inspect view since 8 Dec
   — `logicNow()` / `holdLogicTime` — and a pause menu when there is one), like the story clock.

## 8. Progress
- **Stage 1 — done (6 Dec):** `logic-core.js` (`window.SideScrollLogic`: flags and conditions,
  TRIGGERS, ACTIONS, `actionParts`, `conditionText`); `sequence-data.js`, `puzzle-logic.js` and the
  story editor take them from there; `tools/test_logic.js` (also run by the publish Action). Checked
  that built-in and sample records clean up exactly as before.
- **Stage 2a — done (6 Dec): one line format.** `logic-core.js` now cleans and reads *When* (`cleanWhen`,
  `whenParts`, `whenMissing`; `triggersFor(piece)` with each piece's own wording) and actions
  (`cleanAction`, `actionsFor`, `actionMissing`, `actionStep`). **Puzzle rules** take every sequence
  trigger — the puzzle starts, walk into / out of / press Action in a **spot** (spots are the puzzle's
  areas), press Action **at an object** or anywhere in the puzzle, another rule has run, a flag set or
  **cleared** — besides spots filled, and *Once / Every time*. **Sequence lines** can *do* the instant
  actions themselves (think, flag, an object appears / disappears / changes, give an item), with or
  without an event: they run as the matching event steps at the line's start, so Skip, Complete,
  recovery and Reset treat them like any step. Mechanism **Tap** and **Flag** behaviours became rules
  (same ids every time; their speeds stay as the mechanism's *Rules* behaviour); only **Hold** stays a
  behaviour. Tests: 81.
- **Stage 2b — done (7 Dec): one editor, one graph.** `logic-editor-kit.js` (`window.SideScrollLogicKit`) builds a
  line's page for both pieces from one context (`piece`, `line`, `set(fn)` — each editor keeps its own way of saving —
  areas, objects, lines, flags, items, mechanisms): `whenField`, `onlyField` / `conditionField` (also barriers and objects),
  `doField`, `runsField`, `lineForm`; ⓘ cards `line.*`. Sentences: logic-core `lineParts` (names bold, gaps amber). One
  graph model: `story-flow.js` `puzzleGraph` (spots, Action-at-object and start triggers → rules → flags, mechanisms,
  Solved), laid out by the same `layout` and drawn with the kit's `flowArrows`; the old fixed four-column `PL.graph` is gone.
  Tests: 92.
- **Stage 3 — done (8 Dec): values.** logic-core `VALUES` (counter, item; puzzles also mech % open, things in a spot),
  `cleanValue` / `valueParts` / `OPS` / `compareOp`; conditions gain `compare: [{value, op, n}]` and `playing` (character
  id) — `conditionMet(c, flags, ctx {read, playing})`; triggers `value` (fires when the comparison becomes true, latched like
  flags) and `timer` (`seconds`, `repeat`, `line`: game time, `storyNow`); actions `count` {counter, op add|set, n} and mech
  `to: 'set'` {n %}. Counters: a sequence's component kind `counter` / a puzzle record's `counters`, scope piece | game (game =
  story progress `numbers` by name). Mechanism behaviour `follow` {value, from, to}. Runtime: `checkLogicValuesAndTimers`
  (shared), `puzzleValueCtx` / `seqValueCtx`. Editors: kit `numberField` (±), `valueSelect`, `compareRow`, conditions with
  values and *Played as*. Graphs: counter boxes. Not yet: weights (with stage 4 areas), Flags & values page.
- **Stage 5a — done (8 Dec), moved ahead of stage 4: the runtime out of `sidescroll.js`.** `logic-runtime.js`
  (`window.SideScrollLogicRuntime`, pure): `newState`, `step(lines, state, world, {spots, finished})`, `fire`, `ready`,
  `actionLine`, `noteInside`, `noteRan`. One loop now runs both pieces' lines (start, enter / leave, flags, values, timers,
  spots filled, *After* chains — instant lines chain at once, running ones when the game reports them finished); the game
  only supplies a **world** per piece (`puzzleWorld(instance)`, `seqWorld(p, body)`) and does the lines. The duplicated
  puzzle and sequence trigger code is gone; `tools/test_logic.js` runs the runtime against a fake world (137 checks).
  Still in the game (the adapter): what each action does, the event-step player, mechanisms' movement. Stage 5's other
  parts (carrying the player on moving parts, mechanism locks) come later.
- **Stage 4a — done (8 Dec): areas.** Zones and spots are one idea, called *areas* in both editors (data keeps `zone` /
  `spot`). Values `spot` (how many things) and `weight` (kg) read any area in either piece (`VALUE_REF` takes `sp-…` and
  `c-…` ids). Things = carryable / stackable blocks not being carried + things the player put down; weight adds the player
  when she stands in it. Weights: asset layout `weight` (Asset Lab → Collision → Weight; 10 kg default) and the character
  registry's `weight` (Character Lab → ••• → Weight; 50 kg default). Runtime `areaContents` / `puzzleAreaContents` /
  `looseThings` (once a frame).
- **Flags & values page — done (8 Dec):** `story-flow.js` `counterIndex`, Story → Flags & values → *Every counter*.
- **Stage 5 — mechanism locks done (8 Dec):** action mech `to: 'lock' | 'unlock'`, value `locked` {locked: mech id} (1 / 0);
  progress `mechLocks {id: true}`; a locked mechanism keeps its value (`updatePuzzleMechanisms`) and `nearestWinch` skips it.
  Carrying the player on moving parts done (10 Dec): `mechRideStart` / `mechRideApply` with `moveSteps` / `unmoveSteps`
  (mechanism-paths.js).
- **Stage 4b — barriers in puzzles done (8 Dec):** record `barriers: [{id br-…, name, dx, active?, say?}]`; runtime
  `barriersNear(x)` gathers sequence and puzzle barriers for `resolveSequenceBarriers`; editor `barrierPage`; graph kind
  `barrier`; overlay `drawPuzzleBarriersGuide`.
- **Stage 4b — next:** every component kind in both pieces; thought nodes as areas.
- **Stage 6a — done (10 Dec): pieces for the old puzzles.** Trigger `sockets` (puzzle; runtime asks `world.socketsFilled()`,
  checked with spots); action `place` {item, dx?} (one item on the ground per puzzle at a time: the puzzle's `reward` in its
  progress, `byRule`, the same pick-up / Reset / Complete paths as the old reward); `swap` gains `state`. Mechanism part
  move `{kind 'path', x0…y3, spin, speeds}` — `mechanism-paths.js` (`window.SideScrollMechPaths`, pure: `at`, `timed`,
  `sample`, `starter`); x from the marker, y above the floor there; the part starts where it stands and eases on. Editor:
  Curve with *Set … by tap* (`host.pointByTap`), drawn by `drawMechPathGuide`; pad CLOSED / OPEN move start / end. Pushed
  things count in areas. Tests: 174.
- **Stage 6b — done (10 Dec): the old puzzles converted, the coded systems deleted.** `puzzle-legacy.js` (pure) converts
  saved Entry / Exit, Socket Completion, Completion Reward and Cart Path records into rules on load (fixed ids; already
  solved puzzles get them marked fired); new trigger `solved`. Deleted from `sidescroll.js`: the four systems' runtime and
  Logic-tab UI, the Cart Path editor / preview / rail, Entry / Exit handles, `checkPuzzleCompletion`, and the counterweight
  plank's physics (~1,400 lines). Nothing puzzle-specific is hard-coded any more except the handcart's wheels drawing.
  Tests: 191.

## 9. Breaking up `sidescroll.js` (agreed 8 Dec)
`sidescroll.js` is one function of about 26,600 lines: every system can reach every other's variables, each session has
to search it, and nearly every pull request edits it. It is taken apart **one area at a time**, each in its own pull
request that moves code without changing what the game does, in this order:
1. **The logic runtime** — done (stage 5a above).
2. **Areas** — done (8 Dec): `logic-areas.js` (`window.SideScrollLogicAreas`, pure): `box`, `accepts`, `fill`, `contents`,
   `countResult`. The value readers (`puzzleValueCtx` / `seqValueCtx`) stay as the adapter.
3. **Items** (inventory, Items panel, hold / wear / use / combine, quick bar).
4. **Sequence playback** (the event-step player, story camera, speech, effects on characters).
5. **The editor** (transform pad, scene undo, panels, the TEST bar).
6. **Rendering and lights.**
How: each new file is a pure module where it can be (tested in node, like `logic-runtime.js`), otherwise a
`create(game)` module that is handed only what it needs. **Rule from now on: a new system gets its own file, never
`sidescroll.js`.** `style.css`'s ~10,000 lines of leftover GameHub styles are removed separately (TASKS.md).
