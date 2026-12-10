# Puzzle logic: spots, rules, list and graph (agreed 30 Nov 2026)

A visual way to author how a puzzle works — what the player does, what that changes and when
the puzzle counts as solved — so new puzzles stop needing game code. Built the way sequences
are: a **list** (sentence cards, one page per thing) and a **graph** of the same data, edited
from either.

**Scope, agreed with the author:** build the system on a *new* puzzle, starting simple and
building up. The published puzzles (Fallen Tree, Broken Bridge, Stone Wall) and their four old
Logic systems (Entry / Exit, Socket Completion, Completion Reward, Cart Path) were left alone at first; since 10 Dec
(logic stage 6) they are converted into rules on load and their code is gone.
Once the system can express them, list every element of the old puzzles and rebuild them with
it (a later step).

## The first puzzle: blocks into a pattern
Carry blocks onto **spots**; when the chosen spots are all filled, a **rule** fires and
something happens (a wall disappears or changes, a flag is set, the puzzle is solved). A
variation of the Stone Wall that later extends to sockets.

## Spots
A spot is a place in the puzzle where a block has to end up. Part of the puzzle's logic,
placed relative to the puzzle marker (moves with the puzzle).
- **Where:** *On the floor* — a box on the ground (width × depth, along and across the path) —
  or *Stacked on* another spot — the block must sit on top of the block that fills that spot,
  like stacked boxes (a stack spot stands above its base spot; stacks can go several high).
- **Accepts:** any block (anything that can be carried), one kind of asset, or one particular
  puzzle object (for "these three stones in this order").
- **Snap or loose** (a logic option per spot): *Snap* — a block put down near an empty spot
  is put exactly on it; *Loose* — it counts wherever it lands inside the spot. Stacked spots
  always follow the stack they sit on.
- One block fills one spot at most.

## Rules
*When [these spots are filled] · only if [flags] → do [actions]*.
- **When:** a list of spots, *all* filled (later: any, a count, other triggers — Use / Chop on
  an object, a socket, the player in a zone, a path finishing).
- **Only if:** the same flag condition sequences use (`Seq.normaliseCondition`).
- **Do** (in order): *Think* a line · *Set / clear a story flag* · an *object disappears* ·
  an *object changes to* another asset · *give an item* · *the puzzle is solved*.
- **Stays done** (first version): once fired, a rule stays fired even if a block is moved
  again. *Undo when broken* is a later logic option.
- Flags are the game's story flags, so sequences can react to a puzzle (and the flags
  overview / story map can list them). Flags a puzzle's rules set are remembered with the
  puzzle's progress, so the puzzle's **Reset** clears them again.

## Views
- **List** — puzzle editor → **Logic** tab → *Spots* and *Rules* sections above the old
  systems. A spot row opens the spot's page; a rule reads as a sentence card and opens the
  rule's page (‹ Back to the list). Anything still to choose shows in amber.
- **Graph** — **⤢ Graph** on the Logic tab: a layer docked beside the editor panel (Bar /
  Half / Full). Columns in order of action: spots → rules → actions → results (flags, Solved).
  Tap a box to open its page in the list; **+** on a column adds a spot or rule; on a spot,
  *Connect to rule…*; on a rule, *+ Action*. During ▶ Play filled spots and fired rules light
  up live.
- **In the scene** (Logic tab open): every spot is drawn as a box on the ground (stack spots as
  outlines above their base), green when filled; the open spot is highlighted. Move a spot
  with *Move by tap*, the nudges, or *To view centre*.

## Storage and runtime
- **No new storage key.** The puzzle's spots and rules are one record in the puzzle's existing
  `logic` array: `{id:'logic-puzzle-rules', type:'puzzle-rules', spots:[…], rules:[…]}`, so
  Start State, Save, Undo, templates and Project Backup carry it like the old systems.
  - spot `{id sp-…, name, mode 'floor'|'stack', dx, dz, width, depth, on (stack: base spot id),
    accepts:{kind 'any'|'asset'|'object', asset?, object?}, snap}`
  - rule `{id pr-…, name, when:{type 'spots', spots:[ids], match 'all'}, condition?,
    do:[{type 'think', text} | {type 'flag', flag, value} | {type 'hide', object} |
    {type 'swap', object, asset} | {type 'give', item} | {type 'solve'}]}`
- **Progress:** the puzzle's runtime state (`sidescroll.player.puzzle-state.v1`, existing) gets
  `rules: {fired:{rule id:true}, flags:{flag: value before}}`. Reset (and any return to the
  Start State) clears it and restores those flags; ⚑ Progress → Complete fires every rule that
  hasn't fired.
- **When it is checked:** only when something happens to a puzzle object (put down, picked up,
  a stack settles, a reset), never every frame; nothing writes to the page per frame (the graph's
  live view compares before writing).
- Code: `puzzle-logic.js` (`window.SideScrollPuzzleLogic`, pure: clean, sentences; the graph model is `story-flow.js` `puzzleGraph` since logic stage 2b),
  the game (`sidescroll.js`: spot fill, snap in `dropTargetForCarried`, rule firing, the editor
  overlay, `window.SideScrollPuzzleHost`), `puzzle-logic-editor.js` (list and graph).

## Stages (one branch, a pull request each)
1. Spots and rules in the game, and the list editor.
2. The graph, with editing.
3. Next: more triggers and actions (Use / Chop on an object — the axe — sockets, zones,
   objects appearing, run an event), *Undo when broken*, then the old puzzles rebuilt.
