# Items: bag and hand, use, combine, offer (28 Nov 2026)

Agreed with the author on 28 Nov and built in one go. Everything is authored data
(Asset Lab → Interactions, and one new event step), so the cart puzzle, which
used to be hard-coded, is now built from the same rules.

## 1. Bag and hand
- An asset that goes **Into the bag** can also be marked **Can be held** (it then has
  both `collect` and `hold`). Picked up, it goes in the bag; the Items panel's
  **Hold** takes it out into the hand (the grip from Character Lab → Props), and
  **Put away** puts it back. One thing in the hand at a time.
- Any take (bag, hand, worn) can have a line the player thinks when taking it (`say`).

## 2. The Items panel
- A grid of what is in the bag (and what is in the hand, marked), and a detail pane
  for the chosen item: picture, name, description, and its actions — **Look**,
  **Hold** / **Put away**, **Use…** and **Combine…**.
- Modes: *browse*; *offer* (an event waits for an item: a banner, **Offer**,
  **Nothing**); *combine* (choose the second item); *use* (from an Inspect view's
  **Use an item…**: choose the item to use on that thing).
- It can be opened in the editor's ▶ Play too.

## 3. Ask for an item (event step `ask`)
- A character step: `{actor, want (the banner), label (Action button, default Offer),
  accepts: [{item, reply}], take, flag, no}`.
- The event waits like *Wait for Action*. Action opens the Items panel in offer mode.
  - An accepted item: taken (unless *take* is off), its reply said, `flag` set, and the
    event carries on.
  - Any other item: the character says `no` ("That's no use to me.") and keeps waiting
    ("what else have you got?").
  - **Nothing**: the event stops there, without its *finish* lines, and its line may fire
    again (walk away and come back).
- Skip is not offered while an event waits for an item. *Complete* (Progress) counts
  the offer as accepted, without taking anything.

## 4. Use an item on something
- Asset Lab → Interactions → **Use with**: rules on the asset being used *on*:
  `use: [{item, say, consume, becomes?: {asset, state?}, gives?, flag?, hint?}]`,
  plus `useNo` (the line for any other item).
- How the player uses something:
  - Holding or carrying the item near the asset: Action reads **USE**.
  - From the bag: the Items panel → **Use…**, which acts on the nearest thing in reach.
  - From an Inspect view: **Use an item…**.
- `becomes` swaps the placed copy to another asset (and state). If the new asset can be
  pushed, it is put on the path (the repaired cart). `hint` is what the player thinks on
  inspecting it while having the item.
- **Inspect → Show as a thought**: the inspect text is thought rather than shown in a view.

## 5. Combine in the bag
- Asset Lab → Interactions → **Combines with** (on an item): `combine: [{with, makes,
  say, keep (this item), keepOther}]`. Either item's rule counts.
- Items panel: choose an item → **Combine…** → choose the second → **Combine**.

## The cart, as rules
These are built-in defaults in `asset-interactions.js`, used until the author saves
their own entry for that asset:
- `axle-pin`: into the bag ("A solid metal axle pin…").
- `cart-wheel-loose`: Inspect as a thought. Use with *Axle Pin* → becomes
  `cart-wheel-ready`, the pin is used up ("That fits…"), with a hint when the player
  has the pin.
- `handcart-broken`: Inspect as a thought. Use with *Cart wheel (ready)*, carried →
  becomes `handcart` (repaired, pushable), the wheel is used up ("That did it…").

Picking up a puzzle's own object (the pin) still marks it as taken in the puzzle, so
the puzzle's Reset brings it back and takes the item away, as before.
