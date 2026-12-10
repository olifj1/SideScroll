# P03 — The broken bridge

**Status:** partly — **can't be finished in play** (see below) · **Place:** 02 Deep forest ·
**Puzzle group:** `TEMPLATE_BROKEN_BRIDGE`

## What it is
A river cuts the path where a bridge has broken. A longer chain mixing looking, the bag,
combining, repair, pushing and a dramatic change to the world.

## Steps
1. Reach the river — *"I don't think I can jump that."*
2. Find a broken handcart with a missing wheel, and the loose wheel.
3. The wheel can't be used yet — it needs a pin.
4. Find the axle pin; it goes in the bag.
5. Use the pin on the wheel → the wheel is ready.
6. Carry the wheel to the cart; Use repairs it — now pushable.
7. Push the cart to the bridge; it rolls in along its path and lands across the gap.
8. Cross on the cart.

## Mechanics used
Inspect, collect, use with (`asset-interactions.js` DEFAULTS: `axle-pin`, `cart-wheel-loose`,
`handcart-broken`), carry, push, cart path (old Logic system), river world modifier, Thought
node, respawn trigger.

## Pieces
`bridge-left`, `bridge-right`, `axle-pin`, `cart-wheel-loose` → `cart-wheel-ready`,
`handcart-broken` → `handcart`, ground tiles.

## States, save and reset
Reset brings back the pin, the loose wheel and the broken cart, and takes the pin out of the
bag. The river is part of the puzzle (moves with it).

## Still to do
- Since 10 Dec its Cart Path is converted on load into a **Cart start** area, a **Cart roll** mechanism (a curve) and the
  rules *cart in the area → it rolls* and *fully rolled → the landed cart, solved* — so it **can now be solved in play** and its
  Forest Key appears (its old Socket Completion, with no socket left, never fires). Save and publish to keep the rules.
- Polish (design doc): the landed cart's collision, reliable reset and save, push and roll
  speeds that feel continuous.
- Retired earlier: the counterweight plank bridge (weight physics too flaky) — its ideas come
  back in a controlled form as P05's weighted lift.
