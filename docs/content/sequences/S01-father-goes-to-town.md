# S01 — Father goes to town

**Status:** in the game · **Place:** 01 Home · **Placed sequence:** *FatherGoesToTown* (anchor x −30.6)

## What it is
The game's opening: ordinary life at home. Aureli finds a note, food on the table and her father
chopping wood outside. He has fixed her bag and leaves for town; she packs supplies before
setting off. Teaches inspect, collect and wearing the bag.

## Steps
1. Indoors: *A note from Father* — "Food on the table, and I fixed your bag… I'm outside chopping
   wood." (inspect, collect).
2. Bread, a bottle of drink and an apple on the table (inspect; can't be carried until the bag
   is on — the bag holds the inventory).
3. The shoulder bag hangs up — *"The bag has a broken strap"* until the scene below has run.
4. Walk out into the **StartSequence** zone → the event *FatherGoesToTown* (once):
   control taken, camera shot, bars in; Father chops, then lets go of the axe (it stays in the
   chopping block); the conversation (below); he walks off to *FatherExit* and disappears;
   flag **bag-fixed** set; control back.
5. Put on the bag (now allowed), pack at least one of bread / drink / apple (flags
   **gotbread**, **gotdrink**, **gotapple**).
6. The **NotPackedYet** barrier (x +8.24 from the anchor) — *"I should pack before I go any
   further"* — stays until one of the three is packed.
7. The axe left in the block can be taken (once *bag-fixed* is set); its Hand button is *Chop*.

## Lines
- Father: "Aureli, good morning." — Aureli: "Good morning Father"
- Father: "I have to go into town, I fixed your bag, why don't you test it out, try putting some
  supplies in for later."
- Aureli: "Ok, I'll see you when you get back…" — Father: "Ok, see you later."

## Mechanics used
Sequence (zone → event), control, camera shot, screen bars, animate (idle / woodchop slot),
prop *let go* (axe stays put, player can take it when *bag-fixed*), say, move, show, flag,
barrier with an *any of* condition, object component with *take when* / *not yet*, wear (bag
holds the inventory), collect with flags, hold + Hand button (axe *Chop*, lantern *Light*),
asset lights.

## Pieces
Father (library character), *Axe*, *ChoppingBlock*, *ShoulderBag*, *FathersNote*, *BreadLoaf*,
*BottleDrink*, *Apple*, *CarryLantern*, home furniture and lamps.

## States, save and reset
Story progress (flags, fired line, Father hidden, the axe where it was let go). ⚑ Progress →
Reset on the sequence brings Father back, clears the flags and takes back what it gave.

## Still to do
- The axe's *Chop* has nothing to hit yet (TASKS: Use / Chop on an object).
