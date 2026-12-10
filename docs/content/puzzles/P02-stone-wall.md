# P02 — The stone wall

**Status:** partly · **Place:** 02 Deep forest · **Puzzle group:** `TEMPLATE_STONE_WALL` (Stone Wall)

## What it is
A wide old carved wall seen face-on with three shaped hollows — triangle, hexagon and an
upside-down U arch — and matching flat stones to find and fit. Starts the "find the right
piece" family.

## Steps
1. Find the wall and its three hollows.
2. Find the three stones (`stone-piece-a`, `-b`, `-c`) nearby.
3. Carry each to the wall; it fits only its own hollow (socket).
4. All three in → the puzzle is complete and its reward (the *Forest Key*) appears.

## Mechanics used
Carry, sockets on a host (`stone-wall` is a socket host, set back from the path), Socket
Completion + Completion Reward (old Logic systems).

## Pieces
`stone-wall`, `stone-piece-a/b/c`, ground tiles.

## States, save and reset
Socketed pieces are saved with the puzzle; Reset takes them out.

## Still to do / open
- **Open (design):** what the wall and the Forest Key actually lead to.
- Since 10 Dec converted on load into rules: *Every socket is filled → solved* and *The puzzle is solved → put the Forest
  Key on the ground* (logic stage 6). Save and publish to keep them.
