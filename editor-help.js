// editor-help.js — the ⓘ Info system (docs/STORY_EDITOR_UX_PLAN.md → Info).
// Every explanation in the editors lives here, in one dictionary, in neutral wording
// ("the player", never she / her / a character's name). Editors place a small ⓘ next to
// a section title or field label with SideScrollHelp.button(id); tapping it opens a card
// under that row (inside the panel, so nothing is cut off at a panel edge). One card is
// open at a time; tapping ⓘ again, the card's ×, or anywhere else closes it.
// Labels and placeholders stay short; empty states keep one short inline line.
(() => {
  'use strict';

  const TEXTS = {
    'terrain.front': { title: 'Front ground', text: 'Swaps the Path and Near bands of this 10 m section for one 3D piece (import the model in Asset Lab first). A piece is scaled evenly to 10 m across, its back edge sits 3.5 m behind the walking line where the far ground starts, and the model’s own origin is the level the player walks on. Make it about 10 m deep; in front of a shallower one the ground carries on. Under a piece the path is level and the automatic grass in front is left out. Height and Towards the camera nudge the piece. Far ground, objects and collision stay as they are.' },
    // ---- Logic lines: a sequence's lines and a puzzle's rules (logic-editor-kit.js, one editor for both) ----
    'line.when': { title: 'When', text: 'What sets this line off. In a sequence: the sequence starting, the player walking into or out of an area, pressing Action in an area (the button shows the word you give it), another line finishing, a story flag being set or cleared, a value reaching a number (a counter, how many of an item the player has) or some time passing. In a puzzle the same, with its areas as the areas, plus pressing Action at an object (or anywhere in the puzzle), areas all being filled, every socket being filled (each shaped hollow holding its piece), how open a mechanism is and how many things are in an area. Time is game time: it stops while the game is paused. After another rule = straight after that rule runs.' },
    'line.only': { title: 'Only', text: 'What must also be true when the When happens. Story flags: while a flag is set, or while it isn’t (with several, all or any of them). Compare a value: a counter, an item count (and in puzzles how open a mechanism is or how many things are in an area) against a number. Played as: only while a particular character is being played. Everything chosen must hold. Barriers and objects in sequences use the same choices.' },
    'line.do': { title: 'Do', text: 'What happens the moment the line runs, in order: the player thinks a line, a story flag is set or cleared, a counter is changed (add, take away with a minus number, or set), an object appears, disappears or changes into another asset (and, if that asset has looks in Asset Lab → States, which look), the player is given an item. Puzzles can also put an item on the ground for the player to pick up (ahead of the player, or at a place measured from the puzzle’s marker; one at a time), move a mechanism (open, shut, toggle, to a set amount, or lock it where it is and unlock it again) and mark the puzzle solved. They are the same actions in sequences and puzzles, and the piece’s Reset undoes them. \u201cOpen dressing\u201d opens the dressing screen; what follows waits until the player is done.' },
    'line.event': { title: 'Then run an event', text: 'A sequence line can also run an event (a chain of timed steps, made on its timeline) after its actions. A line needs an event, an action, or both.' },
    'logic.counters': { title: 'Counters', text: 'A number the logic can change and read: how many times a bell was rung, how many stones are on the scales. Lines change it (Do → Change a counter), wait for it (When → A value reaches a number) or check it (Only → Compare a value). This puzzle / This sequence: its own number, back to its start on Reset. Whole game: one number shared by every whole-game counter with the same name, in any puzzle or sequence, like a story flag.' },
    'logic.follow': { title: 'Follows a value', text: 'The mechanism moves with a value: shut while the value is at “Closed at”, fully open at “Open at”, and in between in proportion (a gate that rises a third for each of three stones on the scales). It moves there at this behaviour’s speeds.' },
    'line.runs': { title: 'Runs', text: 'Once per player: it runs a single time, and stays done after the game is closed (Reset brings it back). Every time: it runs each time its When happens.' },

    // ---- Puzzle editor → Logic: spots and rules (puzzle-logic-editor.js) ----
    'pzl.mechanisms': { title: 'Mechanisms', text: 'A value from closed (0) to open (1) and everything bound to it. How it moves is its list of behaviours (hold Action, tap Action, a story flag, rules — as many as you like); the objects it moves each turn or slide between their closed and open positions, and can ride on each other. Nothing about it is tied to a particular asset.' },
    'pzl.controls': { title: 'How it moves', text: 'Behaviours that move the value. Hold Action: opens while held, and when let go shuts again over the time set (0 = stays). Tap Action: one tap opens it all the way, the next shuts it. A story flag: opens when the flag is set, shuts when it is cleared. Rules: a rule’s “Move a mechanism” action opens or shuts it at these speeds. Several can work together (a lever to open, a rule to shut).' },
    'pzl.controlWhere': { title: 'Where Action works', text: 'Where the player stands to use it: next to any object in the puzzle (moving or not — a winch, a lever, a cog that also turns), or anywhere in the puzzle’s area.' },
    'pzl.controlFlag': { title: 'Opens while', text: 'The mechanism opens when this story flag becomes set (or cleared) and shuts again when it changes back. A rule, a sequence or an item can set the flag.' },
    'pzl.partParent': { title: 'Rides on', text: 'This object is carried by another moving object as well as doing its own move — a chain hooked to the end of a drawbridge swings down with it. Its closed / open positions are relative to the object it rides on.' },
    'pzl.windBack': { title: 'Letting go', text: 'How many seconds it takes to go from fully open to shut when the player lets go. 0 = it stays where it was left.' },
    'pzl.windSlot': { title: 'Animation', text: 'The action slot played, looping, while the player holds Action here. Each character plays its own animation for the slot (Character Lab → Animate); none = she stands still.' },
    'pzl.mechParts': { title: 'Objects it moves', text: 'The objects bound to this mechanism. Each turns about a pivot or slides, from where it is when closed to where it is when open. Select one to set its PIVOT, CLOSED and OPEN with the transform pad (or type the numbers); the scene shows the pivot and dashed CLOSED / OPEN outlines while this page is open. Asset Lab uses the asset’s own Moves instead. Collision moves with it.' },
    'pzl.pathPoints': { title: 'Following a curve', text: 'The part goes along one smooth curve from Start to End; the two bends pull the curve towards them (like a drawing program’s curve handles). Across is metres from the puzzle’s marker, up is metres above the floor at the marker, for the bottom middle of the part. It starts from wherever it stands (a cart the player pushed to the start, say) and eases onto the curve. Tap “Set … by tap” and then the scene to place a point; with the part selected, the transform pad’s CLOSED and OPEN move the start and the end.' },
    'pzl.pathSpeeds': { title: 'Speed along the curve', text: 'How the time it takes (the mechanism’s Opens in) is shared out along the curve: 1 is even, below 1 slower there, above 1 faster. A cart that creeps off the bank and drops fast: 0.7, 2.5, 3. It can also turn as it goes (Turns by the end, + is clockwise).' },
    'pzl.turnAngles': { title: 'Closed and open angles', text: 'How far the part is turned about its pivot, in degrees from how you placed it (+ is clockwise). Closed is where it starts; winding takes it to Open. A drawbridge placed upright: Closed 0, Open 90 (or −90 to fall the other way).' },
    'pzl.slideOffsets': { title: 'Closed and open positions', text: 'How far the part is moved from where you placed it, in metres (across = along the path, up = higher). Closed is where it starts; winding takes it to Open. A portcullis placed down: Closed 0 / 0, Open 0 / 2.5.' },
    'pzl.tryIt': { title: 'Try it', text: 'Shows the parts at this much open while you edit (nothing is saved); Show closed / Show open jump to the ends. In play the mechanism starts closed.' },
    'pzl.spots': { title: 'Areas', text: 'Places in this puzzle where a block has to end up. A floor area is a box on the ground; a stacked area sits on top of another area, like stacked boxes (the block must rest on the block filling that area). In the view they show green when filled. Tap one to edit it.' },
    'pzl.rules': { title: 'Rules', text: 'Each rule reads as a sentence: when its areas are all filled (and any flag it waits for) → what happens, in order. Anything still to choose shows in amber. A rule fires once and stays done, even if a block is moved again. Tap one to edit it.' },
    'pzl.graph': { title: 'Graph', text: 'This puzzle’s logic in the order things happen, laid out like a sequence’s Flow: what the player does (areas, Action at an object, the puzzle starting) → the rules it sets off (each box says what the rule does) → flags, mechanisms and Solved. Dashed arrows are “only while” a flag; arrows that go back run under the boxes. Tap a box for its choices (open it, connect an area to a rule, add an action, remove it); + Area and + Rule are in the bar. While playing, filled areas, fired rules and set flags light up.' },
    'pzl.where': { title: 'Where', text: 'On the floor: a box on the ground; a block anywhere inside counts. Stacked: on top of the block that fills another area, like stacked boxes; it stands over that area and can go several high.' },
    'pzl.place': { title: 'Position', text: 'Metres along the path from the puzzle’s marker (the area moves with the puzzle). Move by tap: tap the ground in the view where it goes. To view centre: where the view is centred now.' },
    'pzl.accepts': { title: 'Accepts', text: 'Any block: anything that can be carried or stacked. One kind: only that asset (any copy of it). One particular block: only that object in this puzzle, for patterns where each block has its own place.' },
    'pzl.snap': { title: 'Snap or loose', text: 'Snap: a block put down near an empty area is put exactly on it. Loose: it counts wherever it lands inside the area, so the player has to aim. Stacked areas always follow the stack.' },
    'pzl.editFirst': { title: 'Editing', text: 'Areas and rules are part of the puzzle: open it with Edit Puzzle to change them (Save keeps them, like the puzzle’s contents). While playing they can be watched but not changed.' },

    // ---- Story tab: lists ----
    'list.sequences': { title: 'Sequences', text: 'Sequences placed in the world, in journey order. Tap one here, or its post in the view, to open it.' },
    'list.events': { title: 'Events', text: 'Reusable chains of steps, written with placeholders (Actor, Exit…) that each sequence fills in. Any sequence can run any event.' },
    'list.flags': { title: 'Flags', text: 'Every story flag: what sets it (a Flag step in an event, and which sequences run that event; or inspecting / taking an asset) and what waits for it (lines, barriers, objects). Tap one to go there. “set now” is this device’s progress.' },
    'list.counters': { title: 'Counters', text: 'Every counter in the story and the puzzles: where it lives (a sequence or a puzzle; whole-game ones once by name, however many pieces have one), its number now in this game, the lines and rules that change it and those that read it (waiting for it to reach a number, Only comparisons, barriers, mechanisms that follow it). Tap a sequence line to open it.' },
    'flow.view': { title: 'Flow', text: 'This sequence in the order things happen: what the player does (left) sets off events (one box per logic line), which set flags, which set off more. Arrows that go back are loops; dashed ones are “only while” and things waiting for a flag. Tap an event to open its timeline (✎ edits its line), a trigger for its area, a flag for where else it’s used. + adds a line that runs after it. While playing, the running event glows and set flags light up.' },
    'flow.map': { title: 'Story map', text: 'Every sequence along the journey, left to right. An arrow is a flag one sequence sets and another waits for: above when it leads further along the path, below when it leads back. Tap a sequence for its flow.' },
    'story.progress': { title: 'Story progress', text: 'Reset story (TEST bar, top right) clears flags, fired lines and what events changed, as for a new player.' },

    // ---- Sequence page ----
    'seq.more': { title: 'More', text: 'Moving the sequence (by tap, by the numbers or to the view’s centre), Show, saving it as a template and deleting it.' },
    'seq.template': { title: 'Template', text: 'This sequence is a placed copy of a template: changes to its components and logic change every placed copy. Make unique gives this one its own.' },
    'seq.components': { title: 'Components', text: 'What this sequence uses: characters, marks (spots to walk to), areas (where the player sets things off), objects (any asset: a note, the food, a chopping block) and barriers (invisible walls that hold the player back until a flag is set). Tap one to edit it.' },
    'seq.logic': { title: 'Logic', text: 'Each line reads as a sentence: when something happens → the event it runs, with its placeholders filled by this sequence’s components (in brackets). Anything still to choose shows in amber. Tap a line to edit it.' },
    'seq.fill': { title: 'Fill in the event’s placeholders', text: 'Which of this sequence’s components each of the event’s placeholders means here. An empty placeholder fills itself with the component of the same name (Actor ↔ a character called Actor), or with the only component of its kind; a choice you made is never changed.' },

    // ---- Components ----
    'comp.barrier': { title: 'Barrier', text: 'An invisible wall across the path: the player can’t walk past it while this holds, e.g. “While flag packed is not set”. In the editor it shows as a red dashed wall (faint when it isn’t blocking now).' },
    'comp.object': { title: 'Object', text: 'Events change it with an Object step: give the event an object placeholder and fill it with this object in a logic line.' },
    'comp.takeWhen': { title: 'Can be taken', text: 'For an asset the player can pick up or put on (Asset Lab → Interactions). Until the condition holds, Inspect still shows it but without Pick up, and adds the line below; without Inspect the player just thinks it.' },
    'comp.standing': { title: 'Standing animation', text: 'The action slot it plays while it stands. It loops until an event moves or animates it.' },
    'comp.blocks': { title: 'Blocks the player', text: 'Auto: it blocks while it stands on the path. A blocking character can’t be walked or jumped past.' },
    'comp.holds': { title: 'Holds', text: 'Props held from the start (a Prop step can change this while playing). Hand, place, angle and size are set per character in Character Lab → Props.' },

    // ---- Steps (timeline side sheet) ----
    'step.move': { title: 'Using', text: 'An action slot: each character plays its own animation for it.' },
    'step.companion': { title: 'Companion', text: 'Joins: while this character is with the player, a ⇄ button lets the player swap — play this character where it stands, while the one she was playing stays behind where she left it (still holding a winch she was winding). Swap again to swap back; one character at a time. Leaves: the player swaps back first if she is playing it. The swap is kept if the game is closed, and the sequence’s Reset (or Reset story) puts everyone back. Rules and lines can check who is played with Only → Played as.' },
    'step.control': { title: 'Control', text: 'Control always comes back to the player when the event ends.' },
    'step.camera.shot': { title: 'Camera shot', text: 'The camera holds the shot until the next Camera step; it goes back to the player when the event ends.' },
    'step.camera.keep': { title: 'Camera shot (kept)', text: 'The shot stays when the event ends: bring it back with a Camera “Back to the player” step, e.g. on a line When the player leaves a zone.' },
    'step.camera.back': { title: 'Camera back', text: 'Blends back to following the player.' },
    'area.floor': { title: 'Only on one floor', text: 'An area reaches right across the scene, so it also counts the player upstairs, downstairs or on another path at the same place along the journey. \u201cOnly on one floor\u201d counts the player only on the floor (and path) she was standing on when you set it: walk her there first with \u25b6 Play.' },
    'step.narrate': { title: 'Narration', text: 'Plays a voice clip you import (m4a, mp3 or wav). Its length is the step\u2019s length. Tick \u201cTake control\u201d to hold the player until it ends; Skip (hold) cuts it short, and the music dips while it plays. The clip is saved with this project, and Publish Lab sends it with the story. Narration only sounds once the game has had a first tap.' },
    'step.wear': { title: 'Wear', text: 'The player shows the parts marked with this item (Character Lab → Skin → Worn item). Progress → Reset on this sequence takes it off again.' },
    'step.item': { title: 'Item', text: 'Progress → Reset on this sequence takes back what it gave and gives back what it took.' },
    'step.effect': { title: 'Effect on a character', text: 'The effect starts invisible and blends to each state in turn; it follows the character (a hidden character keeps moving, so the dust travels on), then disappears when the last state is done. Run this step at the same time as a Move step to catch a running animal. For a long, low animal widen the effect (Asset Lab → Shape) or raise the size.' },
    'step.effect.character': { title: 'Character effect', text: 'A character effect works on the character itself: it starts whole and blends through its states; if it ends fully dissolved (Gone, or Dissolve at 1) the character stays hidden. It keeps moving while it dissolves.' },
    'step.prop.give': { title: 'Hold it', text: 'The character takes it in hand, held as its grip in Character Lab → Props says (it follows the hand in every animation).' },
    'step.prop.take': { title: 'Put it away', text: 'The character stops holding it (it is put away).' },
    'step.prop.drop': { title: 'Drop it', text: 'It falls from the hand and lies on the ground there. Progress → Reset on this sequence puts it back.' },
    'step.prop.takeWhen': { title: 'Player can take it', text: 'What it was dropped or left as can be picked up by the player when the asset has Pick up, Hold or Put on (Asset Lab → Interactions); with none it just stays there. Choose a flag to allow it only once the story is ready — until then Inspect still works, without Pick up, and the player thinks the line below. Picked up, it leaves the scene for good; Progress → Reset on this sequence puts it back (and takes it from the player).' },
    'step.prop.release': { title: 'Let go', text: 'The character lets go and it stays exactly where the hand left it, at the same height and angle: an axe left in a chopping block, a lantern hung on a hook. Time it with the animation so the hand is where the thing should stay. Progress → Reset on this sequence puts it back.' },
    'step.object.show': { title: 'Appears', text: 'It appears. Set “Hidden at the start” on the object for things that appear later.' },
    'step.object.hide': { title: 'Disappears', text: 'It disappears (the note picked up, the food eaten). Progress → Reset on the sequence brings it back.' },
    'step.object.swap': { title: 'Changes to', text: 'It shows another asset in its place (a full plate → an empty one, a log → split logs).' },
    'step.look': { title: 'Look', text: 'Fog and colour change to the look and stay until another Look step changes them (kept when the game is reopened).' },
    'step.ask': { title: 'Ask for an item', text: 'The character waits for the player to offer something, like Wait for Action (even while control is taken). Action opens the Items panel with what they want shown above it. An item it accepts: taken (unless the player keeps it), its reply said, the flag set, and the event carries on. Anything else: the character says its “no” line and keeps waiting. Nothing: the event stops there (what follows it does not run) and its line can play again, e.g. when the player walks back into the zone; use a Barrier that blocks until the flag is set to keep the way shut. Skip is not offered while it waits.' },
    'step.ask.accepts': { title: 'Accepts', text: 'The items this character takes, each with its own reply. Items are what can go into the bag (Asset Lab → Interactions → Into the bag).' },
    'asset.hold.action': { title: 'Hand button', text: 'While the player holds this, a round button beside Action shows it. A tap does this: puts it down; plays an action (the character’s animation for that action slot, e.g. Chop — on the arms only, on the arms and upper body while the legs keep walking or standing, or on the whole body, which holds the player still) and uses the item on whatever is in reach that has a Use with rule for it (e.g. a log pile that becomes split logs); or turns its light on and off (Interactions → Light; the state is kept when it is put down). Press and hold the button for Put down and Put in bag.' },
    'asset.take.holdable': { title: 'Can be held', text: 'It can be held as well as kept in the bag. Picked up, it goes into the player’s hand (drawn with the grip from Character Lab → Props, with the Hand button below); press and hold the hand button → Put in bag, and Items → Hold takes it out again. Holding it, the player can use it on things nearby (Action reads USE). Picked up into the bag: picking it up puts it straight in the bag instead.' },
    'asset.take.say': { title: 'Says when taken', text: 'A line the player thinks on picking it up (instead of the short “Picked up …” note).' },
    'asset.inspect.thought': { title: 'Show as a thought', text: 'Inspecting it, the player thinks the text instead of opening a view. If the player has an item from one of its Use with rules, that rule’s hint is thought instead. If it can be taken, it is then taken.' },
    'asset.use': { title: 'Use with', text: 'What happens when the player uses an item on this: holding or carrying the item near it (Action reads USE), Items → Use… near it, or Use an item… in its Inspect view. Each rule: the item; what the player thinks; whether the item is used up; what this becomes (another asset or state — something that becomes pushable is put on the path); an item it gives; a flag it sets; and a hint (thought on inspecting it while having the item). Any other item gets the line below.' },
    'asset.combine': { title: 'Combines with', text: 'For an item in the bag: Items → Combine… → the other item makes a new one. Either item’s rule counts. Each item is used up unless Keep is on.' },
    'step.prompt': { title: 'Wait for Action', text: 'The event pauses here until the player presses Action, even while control is taken. The button lights up with this label.' },
    'step.screen': { title: 'Screen', text: 'A fade or letterbox bars still on when the event ends are cleared.' },
    'step.at': { title: 'Starts at', text: 'It starts at this time, whatever else is running.' },
    'step.at.prompt': { title: 'Starts at', text: 'The clock stops here until the player presses Action; everything after it waits.' },

    // ---- Asset Lab ----
    'asset.interactions': { title: 'Interactions', text: 'Placed copies with an action show the little dot when the player is near; Action does it. Every copy of this asset behaves the same.' },
    'asset.inspect': { title: 'Inspect', text: 'Action opens a view with the title and text. If it can also be taken, the view has Pick up (or Put on) as well as Leave. Without Inspect, Action takes it straight away.' },
    'asset.inspect.large': { title: 'Show large on screen', text: 'Puts the picture big on screen, sized to fit, with the text underneath: for a note to read or a thing to look at closely.' },
    'asset.take': { title: 'When taken', text: 'One choice: it can’t be taken; it goes into the bag (the inventory; tap it there to look again); the player carries it in hand (the grip from Character Lab → Props; Action puts it down; one thing at a time); or the player puts it on (the part marked with it in Character Lab → Skin → Worn item shows; it never goes in the bag). Taken, it leaves the world. In the hand: Arm pose is an action slot whose animation drives the holding arm.' },
    'asset.wear.holds': { title: 'Holds the inventory', text: 'Until the player wears it (or another asset with this on), nothing can be picked up and the Items button stays hidden; trying says the line below.' },
    'asset.light': { title: 'Gives light', text: 'Every copy of this asset glows like a placed Light: hanging on a wall, in a story, dropped on the floor or held in a hand. The cross on the picture is where the light comes from; the dashed circle is how far it reaches.' },

    // ---- Event page ----
    'event.placeholders': { title: 'Placeholders', text: 'Placeholders stand for the characters, marks and objects this event acts on; you don’t choose real ones here. Give each a name (Actor, Exit…) and use it in the steps. Each sequence that runs this event fills them in with its own components, on its logic line.' },
    'event.timeline': { title: 'Timeline', text: 'The steps in time order. Tap one to open the timeline on it. Wait for Action stops the clock until it is pressed.' }
  };

  let open = null; // {id, btn, card}
  let wantOpen = null; // id to reopen after the panel re-renders

  function close() {
    if (!open) return;
    open.card.remove();
    open.btn.classList.remove('on');
    open.btn.setAttribute('aria-expanded', 'false');
    open = null;
  }
  // The row a card drops in under: a marked anchor, else the field / heading it sits in.
  const anchorOf = btn => btn.closest('[data-help-anchor]') || btn.closest('label, .sidescroll-story-field, h4') || btn.parentElement;

  function show(id, btn) {
    close();
    const entry = TEXTS[id];
    if (!entry || !btn.isConnected) return;
    const x = document.createElement('button');
    x.type = 'button'; x.className = 'ss-help-x'; x.setAttribute('aria-label', 'Close'); x.textContent = '×';
    x.addEventListener('click', ev => { ev.preventDefault(); ev.stopPropagation(); wantOpen = null; close(); });
    const head = document.createElement('div'); head.className = 'ss-help-head';
    const title = document.createElement('strong'); title.textContent = entry.title;
    head.append(title, x);
    const text = document.createElement('p'); text.textContent = entry.text;
    const card = document.createElement('div');
    card.className = 'ss-help-card'; card.setAttribute('role', 'note'); card.dataset.help = id;
    card.append(head, text);
    anchorOf(btn).after(card);
    btn.classList.add('on'); btn.setAttribute('aria-expanded', 'true');
    open = { id, btn, card };
    wantOpen = id;
  }

  function button(id) {
    const entry = TEXTS[id];
    if (!entry) { console.warn('[editor-help] no text for', id); return null; }
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'ss-help-btn'; b.dataset.help = id;
    b.setAttribute('aria-label', `About: ${entry.title}`); b.setAttribute('aria-expanded', 'false');
    b.textContent = 'i';
    b.addEventListener('click', ev => {
      // Inside a <label>, don't let the tap reach its control.
      ev.preventDefault(); ev.stopPropagation();
      if (open && open.btn === b) { wantOpen = null; close(); } else show(id, b);
    });
    // The editors re-render whole panels after a change: a card that was open (and not
    // closed by the user) reopens under the new copy of its button.
    if (wantOpen === id) queueMicrotask(() => { if (b.isConnected && (!open || !open.card.isConnected)) show(id, b); });
    return b;
  }

  // A tap anywhere else closes the open card.
  document.addEventListener('pointerdown', ev => {
    if (!open) return;
    if (open.card.contains(ev.target) || open.btn.contains(ev.target)) return;
    wantOpen = null; close();
  }, true);

  window.SideScrollHelp = Object.freeze({
    button,
    close: () => { wantOpen = null; close(); },
    text: id => (TEXTS[id] ? { ...TEXTS[id] } : null),
    ids: () => Object.keys(TEXTS),
    openId: () => open?.id || null
  });
})();
