# P05 — The castle gate (drawbridge and portcullis)

**Status:** planned (agreed 2 Dec 2026; details and art still being decided by the author) ·
**Place:** 03 Settlement, at the end of the village where the keep begins ·
**Design Lab:** *How it plays → Puzzles → P05 — The castle gate*

## What it is
The way into the castle: a raised drawbridge over a moat, and behind it a closed portcullis.
Two halves, each teaching one idea, then combined:
1. **The drawbridge** — winding brings it down a little at a time, but letting go lets it rise
   again. Holding it down takes two: the person keeps winding while the **fox** hooks it.
2. **The portcullis** — a wooden lift beside the gate raises the portcullis when it is heavy
   enough. Weight comes from whoever stands in it and from stones loaded into it.

It is also the first real test of **playing as the fox** (taking turns with Aureli).

## Steps
1. **The climb.** The bridge's winch is high up — in a bridge-keeper's tower on the player's
   side of the moat (a real winch would be inside the gatehouse, out of reach). Getting up
   there is a small climbing challenge of its own.
2. **Winding.** Hold Action at the winch: Aureli winds, the drawbridge lowers bit by bit. Let go
   and it creaks back up.
3. **Realising.** After letting go a couple of times — *"If only I had some help…"*
4. **The fox arrives** (short sequence). It runs to the hook / chain at the bridge's edge and
   looks at it, then at Aureli — *you need to do this*.
5. **Taking turns.** Wind the bridge down, swap to the fox while Aureli keeps holding the winch,
   and the fox hooks the chain to a ring at the bottom: the bridge stays down.
6. **The lever.** The fox crosses the bridge and pulls a lever in front of the gate; a wooden
   lift lowers beside it.
7. **The weighted lift.** Aureli climbs into the lift. Her weight plus enough stones loaded in
   make it sink, and as it sinks the portcullis rises. Stepping out lets it rise and the
   portcullis drop.
8. **The swap.** Aureli can't stand in the lift and walk through the gate at once: swap to the
   fox, put it in the lift, swap back and walk Aureli through. The fox is lighter than Aureli,
   so the lift only comes half down with the fox in — one more stone is needed (the stones
   become part of the thinking, not just fetching).
9. **Parting.** Aureli is through. The fox jumps out, the portcullis drops between them, and the
   fox runs off (sequence; control back to Aureli).

## The moat
Sculpted with **Terrain → Detail** (a section with sub-steps, the points lowered into a dip across the scene) and filled
with a **water** plane (Asset Lab → New water) at the water level. Falling in uses the puzzle's existing **respawn
trigger** zone (back to the edge); a "too steep to walk" rule can come later if needed.

## Mechanics used
Climb paths, carry / stack (stones), Thought; and new: **mechanisms**, **wind**, **second
playable character + swap**, **hook (lock)**, **lever**, **weight on a platform**, a story
trigger on the winch, a *Control* step that chooses who the player is. See
[`MECHANICS.md`](../MECHANICS.md).

## Pieces (art to come)
Drawbridge (hinged deck), chains, the winch (in or on the keeper's tower), the tower / climb,
hook and ring, portcullis (slides up), the gatehouse, a lever, the wooden lift (slides down),
stones (P04's tiles could be reused), the moat. The fox as a playable character (exists in
Character Lab as *Fox*).

## States, save and reset
Remember: the bridge's position and whether it is hooked, the lever, which stones are in the
lift, both characters' positions and which one the player controls. Reset puts all of it back
(bridge up, unhooked, lever off, stones at start, fox gone, control to Aureli). Closing the game
halfway must come back in a playable state (e.g. not "playing as the fox, fox gone").

## Thoughts and story
- *"If only I had some help…"* (after letting go twice).
- The fox's look at the hook (animation / face step).
- The fox's leaving — its own moment.

## Decisions and open questions
- **Agreed:** the fox is player-controlled here — taking turns (swap), not a second joystick.
  The Design Lab's *The fox as a partner* currently says "never a second joystick" and "point
  it at a spot"; that entry needs updating to the new decision (or the swap described as
  *taking turns*, which keeps one joystick).
- Does the player get the swap button only while the fox is with them (shown by the story), or
  whenever the fox is near? Planned: a sequence step turns the fox on as a companion; the swap
  button shows while it is.
- Exact weights (Aureli, fox, a stone) and the lift's target — set in the puzzle.
- Is the winch climb part of this puzzle or the village before it?

## Build plan
Each stage is usable on its own and testable on the phone with placeholder art.

### Stage 1 — Mechanisms and winding (built 2 Dec)
- **Asset Lab → Moves** (per asset, like collision): *how* it moves — *Turn* about a hinge point
  (a point on the picture, angle closed → open) or *Slide* (distance across / up, metres). The
  asset's collision turns / slides with it, so a lowered drawbridge is walked on.
- **Puzzle → Logic → Mechanisms** (per puzzle): a mechanism has a value from 0 (closed) to 1
  (open), the **parts** it moves (puzzle objects; each can run backwards, so a lift going down
  can raise a portcullis) and a **driver**. First driver: **Wind** — a winch object; holding
  Action near it raises the value at a set speed, letting go lets it fall back at another
  (0 = stays where it is). The character plays an action slot while winding.
- **(5 Dec) Moves set up in the scene:** on the mechanism page each part chooses **Turn** (pivot set by
  tapping the hinge in the scene, angle when closed and when open) or **Slide** (offset when closed and
  open). The scene shows the pivot and dashed CLOSED / OPEN outlines; Show closed / Show open / Try it
  preview it. This per-part move wins over Asset Lab → Moves, which stays as the fallback for an asset
  that moves the same way everywhere.
- **(6 Dec) General:** a mechanism has any number of behaviours (Hold / Tap Action at any object or anywhere
  in the puzzle, a story flag, rules) — the cog can be both the control and a moving object — and objects can
  ride on each other (the chain on the bridge). Pivot / closed / open are set with the transform pad.
- Saved in the puzzle's progress, reset by Reset, shown live in the graph.

### Stage 2 — The fox as a second playable character (built 10 Dec as *taking turns*)
- A sequence step brings a **companion** into the world (any character), stood at a mark.
- A **swap** button (while a companion is present) switches who the player controls; the camera
  follows; the one left behind stays and keeps doing what it was (still winding, still in the lift).
- A *Control* step option: make the player control a given character (back to Aureli at the end). *(Not yet: the ⇄
  button and the Companion step's Leaves cover it for now.)*
- **Built:** event step **Companion** (Joins / Leaves), the ⇄ button, the one left behind keeps a winch held and weighs
  down an area, saved in story progress and undone by the sequence's Reset (`character-swap.js`).
- Progress remembers both positions and who is in control; safe recovery if closed halfway.

### Stage 3 — Hook, lever and weight (all buildable as content since 8–10 Dec)
- **Lock:** a mechanism can be held where it is by an interaction (the fox at the hook) or a flag.
- **Lever:** an object the player switches; drives a mechanism to open / closed.
- **Weight:** characters (a weight each, set in Character Lab) and stones (Asset Lab) standing
  in a zone on a part; the mechanism follows *weight ÷ target*.

### Stage 5 (to consider) — Side paths: leaving the path
Not needed for the gate if the winch tower stands **on** the path at the moat's edge (climbed over like the fallen
tree: up its front, wind, back down, over the bridge). Needed if the tower is **set back** behind the path, and worth
having generally — the village especially (alleys behind houses, doorways, a ladder at the back of a yard, sneaking
round behind something).
- **Authored like a climb path:** a route drawn from a junction on the main path into the scene; it rejoins the path
  further along (going round behind something) or ends (the foot of a ladder, a doorway).
- **Taking it:** at the junction Action offers it (*GO ROUND* or the author's label); on the branch left / right move
  along it — still the one slider, never a second control.
- **Collision by depth:** what blocks or supports the player is what is near *her* depth, not the main path's, so set-back
  objects are solid only when she is back there. Climb paths work at the branch's depth (the tower's back ladder).
- **Camera** eases in / out a little so she stays readable further back.
- **Engine:** depth already exists for objects, ground height (`terrainDepthElevationAt`) and lighting, but much game
  code assumes the path's depth — stacking, carrying, puzzle spots, the fox following, saving her position. First version:
  no carrying blocks along a branch; each of those checked one by one.
- **Order:** after stage 2 (the fox), before the village is built.

### Stage 4 — Story hooks
- Mechanism triggers for rules and sequence lines: *opened*, *closed*, *let go N times*,
  *locked*; run an event from a puzzle rule.
- Build P05 itself with the real art.
