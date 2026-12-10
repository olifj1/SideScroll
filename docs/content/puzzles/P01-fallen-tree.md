# P01 — The fallen tree

**Status:** in the game · **Place:** 02 Deep forest · **Puzzle group:** `TEMPLATE_FALLEN_TREE` (Fallen Tree)

## What it is
A fallen tree blocks the path, too high to jump. Logs lie nearby. Teaches carrying, putting down
and stacking with a believable obstacle: the problem reads before the player knows the answer.

## Steps
1. Walk up to the tree — *"That fallen tree is too high. I need something I can climb on."*
2. Near a log — *"That log looks light enough to carry. I think I can pick it up."*
3. Carry logs (A, B, C; D in the placed copy) to the tree and stack them.
4. Climb the stack and jump over the tree.
5. Crossing the exit line finishes the puzzle.

## Mechanics used
Carry / put down / stack, support, Thought nodes, Start State, Entry / Exit completion (old
system; was `cross-x` at x 5.18 from the marker). See [`MECHANICS.md`](../MECHANICS.md).

## Pieces
Assets `fallen-tree`, `puzzle-log-a`…`d`, `tree-stump` (removed), ground tiles; Thought nodes.
Also a hint going backwards: *"I think I'm going the wrong way."*

## States, save and reset
Logs' positions are saved per placed puzzle; Reset puts them back to the Start State. Solved
once the exit is crossed.

## Still to do
- Since 10 Dec its Entry / Exit is converted on load into an **Exit** area just past the old line and a rule *Reach the
  exit → solved* (logic stage 6). Open it in the editor and Save to keep the rules; then publish.
