# S02 — The eccentric survivor

**Status:** in the game · **Place:** woodland after home · **Placed sequence:** *TheEccentricSurvivor* (anchor x 63)

## What it is
Aureli meets someone else still out here — an odd survivor beside a wagon who trades a hint
for food. First "ask for an item" moment; points the player at the game's idea of looking
closely.

## Steps
1. Walk into the **Approach** zone → event *TheEccentricSurvivor* (once): control taken, bars,
   camera shot on the survivor.
2. Survivor: "Hello there little lady, how have you come to be out here all alone?"
3. Aureli: "I'm looking for my father, something took him. How are you still here?"
4. Survivor: "I have some information, but it will cost you… got anything tasty?"
5. **Ask for an item** (*Offer*): accepts the apple or the bread, taken from the bag.
6. Survivor: "Ooh, lovely, thank you… now, you have quite a journey ahead, just remember to look
   closely at all the weird things."
7. Bars out, camera back, the survivor walks *Aside*; control back.

## Mechanics used
Zone trigger, control, screen bars, camera shot / back, say (player and character), ask for an
item (accepts two items, takes it), move to a mark. A lit *Wagon* object beside them.

## Pieces
*EccentricSurvivor* (library character), *Wagon* (object component, with an asset light), the
food items from S01.

## States, save and reset
Fired once; the food given is recorded and given back by the sequence's Reset. Choosing
*Nothing* ends the event without firing it, so it can be tried again.

## Open
- What if the player ate / has no food — the *Nothing* path currently just ends; a reply line
  could help.
- The text says Father was taken, but in S01 he just goes to town — the Darkness event between
  them is still to be made (TASKS → Intro sequence).
