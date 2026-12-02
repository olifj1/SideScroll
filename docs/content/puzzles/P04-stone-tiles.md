# P04 — Stone tile picture

**Status:** test layout (1 Dec 2026) · **Place:** not placed yet · **Puzzle:** a standalone
puzzle on the author's phone

## What it is
Nine square stone tiles that together make a 3 × 3 picture, upright (no turning). The player
gathers them and builds the picture. A test of the new tools; its final use is open — it may
become the picture on a castle wall, or the stones that weigh down P05's lift.

## Steps (as tested)
1. Tiles lie scattered.
2. Carry and stack them into the 3 × 3 picture (each 1 m stone stacks at its own height).
3. The layout matching the Solved State is the answer.

## Mechanics used
Carry, stack (stack height from the collision box), Start / Solved State. Asset Lab collision
tools (box size, scale handle, copy / paste to the group) were made for these tiles.

## Pieces
Imported assets *StoneTile01*…*StoneTile09* (group PUZZLE), each a puzzle piece.

## Found while testing
- Laid out by hand with Start / Solved State, the spots weren't needed.
- On the path, the tiles become platforms the player walks on and over, and can end up on the
  wrong side of — a picture puzzle wants to be **set back** from the path (a *set back* spot or
  socket), reached from the path.
- Nothing yet tells the game the picture is finished: a rule trigger *"the pieces match the
  Solved State"* was proposed.

## Open
- Final role: its own puzzle (set back on a plinth), or part of P05.
