# Items: bag and hand, use, combine, offer (28 Nov 2026; hand button 29 Nov)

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

## 7. Bag items that can be held (29 Nov 2026, later)
- An item marked Into the bag + **Can be held** is picked up **into the hand** (its Hand button
  works straight away); press and hold the hand button → Put in bag. *Picked up into the bag*
  (`hold.toBag`) keeps the old way. Its bag flag and *Says when taken* line count for the hand too.
- Asset Lab: switching *When taken* from In the hand to Into the bag keeps the hand settings (it
  becomes Can be held); unticking and ticking Can be held brings them back in the same visit.
  *Arm pose* says that it loops all the time (Chop belongs in Hand button).

## 9. The Items side panel, one of each, quick bar (30 Nov 2026)
- Items is a full-height panel on the left (the walk control stays usable; walking closes it, except while an
  event waits for an offer). Two columns of whole pictures that scroll; a footer with the chosen item and four
  buttons in fixed places — Look · Hold / Pack · Use… · Combine… — greyed when they don't apply; other modes keep
  Look first, put their verb second and Cancel / Nothing last. Nothing in the panel closes it.
- Cards keep their place: `inventoryState.order` (first had); the held item keeps its card (*In hand*). The choice
  sticks while an item is briefly out of both (Hold takes it from the bag before it is in the hand).
- One of each: picking up an asset already in the bag or hand says "I already have one of those." unless
  `collect.many` (Asset Lab *Can carry more than one*).
- Quick bar: `inventoryState.quick` (up to 3 holdable items, pinned with ☆ Quick in Items); a round button each beside
  Items: tap = Hold (packing what is in the hand) or Pack when it is in the hand. Kept with the inventory (Reset all
  clears it).

## 8. Anything held fits in the bag (29 Nov 2026, later)
- Every asset that can be held is also an item (`inventoryDef` falls back to `hold`), so Put in bag works for
  hold-only things (the lantern); Items → Hold takes it out again. The held item's Items card shows Put in bag and
  Put down. Press and hold is decided by the time held at release (`HAND_HOLD_MS`), not only by a timer.

## 6. The hand button (29 Nov 2026)
Agreed on 29 Nov: Action stays for the world (pick up, talk, inspect, open); what she
holds gets its own button.
- A round **hand button** beside Action, shown only while she holds something, with
  the item's picture and a word.
- **Tap:** the item's own action, set in Asset Lab → Interactions → *Hand button*
  (`hold.action`):
  - *Plays an action* (`{kind:'animate', slot, label}`): her animation for that action
    slot plays once, as an overlay: *Plays on* (`body`) Arms only, Arms and upper body
    (the default: arms, back, neck, head) or Whole body (movement, Jump and Action wait
    for it); the legs keep walking or standing otherwise. Half way through, the
    item is used on whatever in reach has a Use with rule for it (a log pile that
    becomes split logs). With nothing in reach it still swings. A character with no
    animation for the slot just uses the item.
  - *Turns its light on and off* (`{kind:'light'}`): the asset's own light (Interactions
    → Light). Off is remembered: `held.off`, carried onto `dropped[].off` when put
    down and back when picked up.
  - Nothing set: the tap puts it down.
- **Press and hold:** a small menu, **Put down** and **Put in bag** (bag-able items only).
- **Quick swap:** holding something, Action by another thing that can be taken (it
  reads PICK UP) puts the held thing down where she stands and takes the new one.
  Action again by the first swaps back. This replaces "I'm already carrying…".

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
