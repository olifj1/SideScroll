# Wardrobe: clothes for 3D characters

Agreed 22 Dec 2026. An engine feature for any project, switched by a character having a wardrobe.

## Models
One `.glb` for the body in a plain base layer, one per piece of clothing, made over the body in the same scene and split at
the joints (`3D_MODEL_GUIDE.md` → Clothes).

## Stages
1. **Wardrobe and live swapping — built.** Character Lab → 3D → Wardrobe; the game draws the starting outfit.
   Data and modules: `CLAUDE.md` → 3D bodies → Wardrobe.
2. **Dressing screen and story action — built** (`dressing-screen.js`; Story → *+ Dressing spot here*).
   - Action *Open dressing* in the shared catalogue (`logic-core.js` `ACTIONS`): which rows to show. A ready-made
     *Dressing spot* (an area plus *When: Action in it*). No new kind of node: areas, labels, conditions and flags exist.
   - The screen: camera moves in, she turns to face it, a row per piece from head to feet with big ‹ › either side of her,
     pictures instead of words, ✓ to finish. Each tap swaps at once (`body3dGame().wear`).
   - What the player wears becomes saved progress (new key: catalogue, export coverage, Delete save, Reset all).
3. **"Is wearing" conditions**, so a barrier at the door waits for the coat; a story step that puts clothes on or takes
   them off.
4. **Finding clothes in the world** to unlock them.

## Open questions
- Everything available from the start, or some found later (stage 4)?
