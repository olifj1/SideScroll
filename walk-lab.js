(() => {
  'use strict';

  const BipedRig = window.GameHubWalkRig || null;
  // Jump height (world metres; character setting). 1.49 m is the game's original
  // jump (launch 5.24 m/s against gravity 9.2).
  const DEFAULT_JUMP_HEIGHT = 5.24 * 5.24 / (2 * 9.20), JUMP_HEIGHT_MIN = .3, JUMP_HEIGHT_MAX = 2.5;
  // Where a held item is drawn among the character's parts (Quick Play → Held
  // item; the game reads it too): 'auto' | 'front' | 'back' | 'part:<id>'.
  // Stride (m per walk / run cycle): 0 = not set, so the game keeps its built-in 1.45 / 2.05.
  const cleanStride = v => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.min(6, Math.max(.2, Math.round(n*100)/100)) : 0; };
  const normaliseHeldItemLayer = value => {
    const v = String(value || 'auto');
    return ['auto','front','back'].includes(v) || /^part:[A-Za-z0-9_.-]{1,80}$/.test(v) ? v : 'auto';
  };
  const QuadrupedRig = window.SideScrollQuadrupedRig || null;
  const canvas = document.getElementById('animlab-canvas');
  if (!BipedRig || !QuadrupedRig || !canvas) {
    console.error('[Anim Lab] Required rig family or canvas is missing.', { biped: !!BipedRig, quadruped: !!QuadrupedRig, canvas: !!canvas });
    return;
  }

  const ctx = canvas.getContext('2d');
  const $ = id => document.getElementById(id);
  const contextEl = $('animlab-context');
  const saveStateEl = $('animlab-save-state');
  const readout = $('animlab-readout');
  const hint = $('animlab-hint');
  const dirtyBadge = $('animlab-dirty');
  const scopeEl = $('animlab-scope');
  const scrub = $('animlab-scrub');
  const timelineDock = $('animlab-timeline-dock');
  const prevBtn = $('animlab-prev');
  const nextBtn = $('animlab-next');
  const playBtn = $('animlab-play');
  const fitBtn = $('animlab-fit');
  const undoBtn = $('animlab-undo');
  const redoBtn = $('animlab-redo');
  const discardBtn = $('animlab-discard');
  const saveBtn = $('animlab-save');
  const guard = $('animlab-guard');
  const guardSave = $('animlab-guard-save');
  const guardDiscard = $('animlab-guard-discard');
  const guardCancel = $('animlab-guard-cancel');
  const characterButtons = [...document.querySelectorAll('[data-character]')];
  const clipButtons = [...document.querySelectorAll('[data-clip]')];
  const modeButtons = [...document.querySelectorAll('[data-mode]')];
  const viewButtons = [...document.querySelectorAll('[data-view]')];

  const clone = value => JSON.parse(JSON.stringify(value));
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const QUADRUPED_CLIPS_KEY = 'sidescroll.animlab.quadruped.clips.v1';
  const SETUP_KEY = 'sidescroll.animlab.setup.v1';
  const EDITOR_SELECTION_KEY = 'sidescroll.animlab.editor.selection.v1';
  const BIPED_CLIPS_KEY = 'gamehub.walklab.anim.v6';
  const BIPED_WALK_KEY = 'gamehub.walklab.anim.v4';
  const BIPED_PREVIOUS_KEY = 'gamehub.walklab.anim.v5';
  const SPARSE_CLIPS_KEY = 'sidescroll.animlab.sparse.clips.v1';
  // Original characters' own clips and animation-template links (C3a). The
  // shared family banks above are now only where built-in templates start from.
  const CHARACTER_CLIPS_KEY = 'sidescroll.animlab.character-clips.v1';
  const LEGACY_BACKUP_KEY = 'sidescroll.animlab.legacy.samples.backup.v1';
  const SPARSE_SCHEMA = 'animlab.sparse.v1';
  const ART_LAYOUT_SCHEMA = 'animlab.art-layout.v1';
  const SETUP_SCALE_MIN = 0.55;
  const SETUP_SCALE_MAX = 8.0;
  const MOVE_WALK_SPEED_MIN = 0.45;
  const MOVE_WALK_SPEED_MAX = 3.25;
  const MOVE_RUN_SPEED_MIN = 1.00;
  const MOVE_RUN_SPEED_MAX = 5.75;
  const COLLAPSE_STATE_KEY = 'sidescroll.editor.section-collapse.v1';
  const STATIC_REFERENCE_KEY = 'sidescroll.animlab.static-reference.v1';
  // v199: new library entries are private character documents, not aliases for
  // built-in original gameplay storage. Never copy arbitrary atlas paths from
  // localStorage into an image URL.
  const CHARACTER_LIBRARY_KEY = 'sidescroll.animlab.character-library.v1';
  const CHARACTER_LIBRARY_SCHEMA = 'animlab.character-library.v1';
  const STARTERS = Object.freeze({
    quadruped:{family:'quadruped',rigFamily:'quadruped',label:'Quadruped',atlas:'quadruped-parts-atlas-v3.png?v=1.0.163'},
    biped:{family:'biped',rigFamily:'biped',label:'Biped',atlas:'walklab-rig-v4.png'}
  });
  // A biped library character draws with one of the original bipeds' artwork
  // (a copy of Hero 2 keeps Hero 2's art). Saved as a bare file name; old file
  // names are accepted through the asset rename map.
  const BIPED_ART = Object.freeze(['walklab-rig-v4.png','walklab-rig-v4-alt-b.png']);
  const characterArt = (starter, name) => {
    if (starter !== 'biped' || !name) return null;
    const file = (window.SideScrollAssetRename || (n => n))(String(name).split('?')[0]);
    return BIPED_ART.includes(file) ? file : null;
  };
  const safeCharacterName = input => String(input||'').trim().replace(/[\u0000-\u001f\u007f<>]/g,'').slice(0,42);
  function loadCharacterLibrary() {
    try {
      const raw=JSON.parse(localStorage.getItem(CHARACTER_LIBRARY_KEY)||'null');
      if(raw?.schema!==CHARACTER_LIBRARY_SCHEMA || !Array.isArray(raw.entries))return [];
      const seen=new Set();
      return raw.entries.slice(0,24).filter(entry=>{
        if(!entry || typeof entry!=='object' || !/^user-[a-z0-9-]{5,40}$/.test(entry.id)
           || seen.has(entry.id) || !STARTERS[entry.starter] || !safeCharacterName(entry.name))return false;
        seen.add(entry.id); return true;
      }).map(entry=>({
        id:entry.id,name:safeCharacterName(entry.name),starter:entry.starter,
        family:STARTERS[entry.starter].family,
        rigFamily:STARTERS[entry.starter].rigFamily,setup:entry.setup&&typeof entry.setup==='object'?entry.setup:{},
        sparseClips:entry.sparseClips&&typeof entry.sparseClips==='object'?entry.sparseClips:{},
        legacyAtlasSource:entry.legacyAtlasSource?.schema==='animlab.legacy-atlas-sources.v1'?entry.legacyAtlasSource:null,
        ...(characterArt(entry.starter,entry.art)?{art:characterArt(entry.starter,entry.art)}:{}),
        ...(entry.animationLinks&&typeof entry.animationLinks==='object'?{animationLinks:entry.animationLinks}:{}),
        ...(entry.animationNames&&typeof entry.animationNames==='object'?{animationNames:entry.animationNames}:{}),
        ...(entry.extraClips&&typeof entry.extraClips==='object'?{extraClips:entry.extraClips}:{}),
        ...(entry.slotAnimations&&typeof entry.slotAnimations==='object'?{slotAnimations:entry.slotAnimations}:{}),
        ...(Array.isArray(entry.hiddenAnimations)&&entry.hiddenAnimations.length?{hiddenAnimations:entry.hiddenAnimations.filter(k=>typeof k==='string').slice(0,8)}:{}),
        createdAt:String(entry.createdAt||''),updatedAt:String(entry.updatedAt||'')
      }));
    }catch(err){console.warn('[Anim Lab] Character library read failed; existing data not overwritten.',err);return [];}
  }
  let libraryEntries=loadCharacterLibrary();
  const libraryEntry = id => libraryEntries.find(entry=>entry.id===id) || null;
  function storeLibrary(entries) {
    localStorage.setItem(CHARACTER_LIBRARY_KEY,JSON.stringify({schema:CHARACTER_LIBRARY_SCHEMA,entries}));
    libraryEntries=entries;
  }

  const BIPED_CLIP_NAMES = Object.freeze(['idle','walk','run','jump']);
  const QUADRUPED_CLIP_NAMES = Object.freeze(['idle','walk','run','jump']);
  const clipNamesForFamily = family => family === 'quadruped' ? QUADRUPED_CLIP_NAMES : BIPED_CLIP_NAMES;

  function loadCollapseState() {
    try { return JSON.parse(localStorage.getItem(COLLAPSE_STATE_KEY) || '{}') || {}; }
    catch (_) { return {}; }
  }
  const collapseState = loadCollapseState();
  // On first use, prioritise the working inspector. Display stays one tap away;
  // advanced diagnostics open only when requested. Respect saved user choices.
  for (const key of ['animlab-unified-display','animlab-static-reference-section',
                     'animlab-motion-reference-title']) {
    if (!Object.prototype.hasOwnProperty.call(collapseState,key)) collapseState[key] = true;
  }

  function collapseKeyFor(section, title) {
    return section.dataset.collapseKey || section.id || section.getAttribute('aria-labelledby') || title.id || String(title.textContent || '').trim().toLowerCase().replace(/[^a-z0-9]+/g,'-');
  }

  function persistCollapseState() {
    try { localStorage.setItem(COLLAPSE_STATE_KEY, JSON.stringify(collapseState)); }
    catch (_) {}
  }

  function decorateCollapsibleSection(section) {
    if (!section || section.dataset.collapsibleReady === 'true') return;
    const title = [...section.children].find(child => child.classList?.contains('animlab-section-title'));
    if (!title) return;
    const key = collapseKeyFor(section,title);
    if (!key) return;
    section.dataset.collapsibleReady = 'true';
    section.dataset.collapseKey = key;
    title.classList.add('animlab-collapse-toggle');
    title.setAttribute('role','button');
    title.setAttribute('tabindex','0');
    const apply = collapsed => {
      section.classList.toggle('animlab-section-collapsed',!!collapsed);
      title.setAttribute('aria-expanded',String(!collapsed));
      title.setAttribute('aria-label',`${collapsed ? 'Expand' : 'Collapse'} ${String(title.textContent || 'section').trim()}`);
    };
    apply(!!collapseState[key]);
    const toggle = () => {
      const collapsed = !section.classList.contains('animlab-section-collapsed');
      collapseState[key] = collapsed;
      persistCollapseState();
      apply(collapsed);
    };
    title.addEventListener('click',toggle);
    title.addEventListener('keydown',event=>{
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      toggle();
    });
  }

  function decorateCollapsibleSections(root = document) {
    if (root.matches?.('.animlab-section')) decorateCollapsibleSection(root);
    root.querySelectorAll?.('.animlab-drawer .animlab-section').forEach(decorateCollapsibleSection);
  }

  decorateCollapsibleSections(document);
  const collapseObserver = new MutationObserver(records => {
    for (const record of records) for (const node of record.addedNodes) if (node.nodeType === 1) decorateCollapsibleSections(node);
  });
  collapseObserver.observe(document.querySelector('.animlab-drawer'), {childList:true,subtree:true});

  const CHARACTERS = [
    { id:'char-1', label:'Hero 1', family:'biped', atlas:'walklab-rig-v4.png' },
    { id:'char-2', label:'Hero 2', family:'biped', atlas:'walklab-rig-v4-alt-b.png' },
    { id:'char-3', label:'Fox', family:'quadruped', atlas:'quadruped-parts-atlas-v3.png?v=1.0.163' }
  ];
  for(const entry of libraryEntries) CHARACTERS.push({id:entry.id,label:entry.name,family:entry.family,
    atlas:entry.art||STARTERS[entry.starter].atlas,starter:entry.starter,library:true});
  // Display names, categories and roles come from the character registry.
  const Registry = window.SideScrollCharacters || null;
  for (const c of CHARACTERS) { const name = Registry?.name(c.id); if (name) c.label = name; }
  const characterVisible = id => CHARACTERS.some(c => c.id === id) && !Registry?.find(id)?.hidden;
  const characterById = id => CHARACTERS.find(c => c.id === id) || CHARACTERS[0];
  // The original quadruped character, whose setup shares the quadruped slots.
  const ORIGINAL_QUADRUPED_ID = CHARACTERS.find(c => !c.library && c.family === 'quadruped')?.id || null;

  function defaultBank(rig, family='biped') {
    const bank = {
      walk: rig.DEFAULT_FRAMES.map(rig.clone),
      run: rig.RUN_FRAMES.map(rig.clone),
      jump: rig.JUMP_FRAMES.map(rig.clone)
    };
    if (family === 'quadruped') bank.idle = (rig.IDLE_FRAMES || Array.from({length:16},()=>rig.IDLE_POSE)).map(rig.clone);
    else bank.idle = bipedIdleFrames(rig, bank.walk);
    return bank;
  }
  // A biped's default Idle is what the game has always shown standing still:
  // the walk pose 2% into the cycle, held (C3b made Idle editable for bipeds).
  function bipedIdleFrames(rig, walk) {
    const still = rig.sampleFrames(walk, .02);
    return Array.from({length:16}, (_, i) => rig.normalizedPose({...still}, i));
  }

  function loadBipedBank() {
    const bank = defaultBank(BipedRig,'biped');
    try {
      const saved = JSON.parse(localStorage.getItem(BIPED_CLIPS_KEY) || 'null');
      if (saved) {
        for (const name of ['walk','run','jump']) {
          if (Array.isArray(saved[name]) && saved[name].length === 16) bank[name] = saved[name].map((p,i) => BipedRig.normalizedPose(p,i));
        }
        bank.idle = bipedIdleFrames(BipedRig, bank.walk);
      } else {
        const previous = JSON.parse(localStorage.getItem(BIPED_PREVIOUS_KEY) || 'null');
        if (Array.isArray(previous?.walk) && previous.walk.length === 16) bank.walk = previous.walk.map((p,i) => BipedRig.normalizedPose(p,i));
        else {
          const old = JSON.parse(localStorage.getItem(BIPED_WALK_KEY) || 'null');
          if (Array.isArray(old?.frames) && old.frames.length === 16) bank.walk = old.frames.map((p,i) => BipedRig.normalizedPose(p,i));
        }
      }
    } catch (err) {
      console.warn('[Anim Lab] Biped clip read failed; using current rig defaults.', err);
    }
    return bank;
  }

  function saveBipedBank(bank) {
    const safe = {};
    for (const name of ['walk','run','jump']) safe[name] = bank[name].map((p,i) => BipedRig.normalizedPose(p,i));
    localStorage.setItem(BIPED_CLIPS_KEY, JSON.stringify({version:14, ...safe}));
    localStorage.setItem(BIPED_WALK_KEY, JSON.stringify({version:12, frames:safe.walk}));
  }

  function quadrupedExampleStrideLocal() {
    const saved = setupMap?.[ORIGINAL_QUADRUPED_ID] || {};
    const raw = QuadrupedRig.isCurrentBaseline(saved.baselineId) ? Number(saved.scale) : NaN;
    const scale = clamp(Number.isFinite(raw) ? raw : (Number(QuadrupedRig.DEFAULT_SCALE) || 1.71), SETUP_SCALE_MIN, SETUP_SCALE_MAX);
    return (Number(QuadrupedRig.WALK_STRIDE_WORLD) || 0) / Math.max(.001, 2.31 * scale);
  }

  function quadrupedExampleFrames() {
    if (typeof QuadrupedRig.buildExampleWalkFrames === 'function') {
      return QuadrupedRig.buildExampleWalkFrames(QuadrupedRig.loadRestRig?.(), quadrupedExampleStrideLocal()).map((p,i)=>QuadrupedRig.normalizedPose(p,i));
    }
    return QuadrupedRig.DEFAULT_FRAMES.map((p,i)=>QuadrupedRig.normalizedPose(p,i));
  }

  function loadQuadrupedBank() {
    const bank = defaultBank(QuadrupedRig,'quadruped');
    try {
      const saved = JSON.parse(localStorage.getItem(QUADRUPED_CLIPS_KEY) || 'null');
      // v1.0.159 promotes the exported authoring handoff into the built-in quadruped
      // baseline. Pre-baseline local clip banks are intentionally ignored so an
      // older experiment cannot silently replace the newly approved rig/clip set.
      if (QuadrupedRig.isCurrentBaseline(saved?.baselineId) && saved?.clips) {
        for (const name of QUADRUPED_CLIP_NAMES) {
          if (Array.isArray(saved.clips[name]) && saved.clips[name].length === 16) bank[name] = saved.clips[name].map((p,i) => QuadrupedRig.normalizedPose(p,i));
        }
      }
    } catch (err) {
      console.warn('[Anim Lab] Quadruped editor clip read failed; using the original quadruped baseline.', err);
    }
    return bank;
  }

  function saveQuadrupedBank(bank) {
    const clips = {};
    for (const name of QUADRUPED_CLIP_NAMES) clips[name] = bank[name].map((p,i) => QuadrupedRig.normalizedPose(p,i));
    localStorage.setItem(QUADRUPED_CLIPS_KEY, JSON.stringify({
      schema:'animlab.legacy-sampled.v1',
      family:'quadruped',
      sampleCount:16,
      baselineId:QuadrupedRig.AUTHORING_BASELINE_ID || null,
      walkFoundationVersion:QuadrupedRig.WALK_EXAMPLE_ID || null,
      clips
    }));
  }


  const adapters = {
    biped: {
      id:'biped', label:'Biped', rig:BipedRig,
      clipMs:{idle:1400,walk:1050,run:650,jump:935},
      loadBank:loadBipedBank, saveBank:saveBipedBank,
      normalise:(pose, index) => BipedRig.normalizedPose(pose,Math.floor(((Number(index)||0)%16+16)%16)),
      defaultPose:(clip,index) => {
        if (clip === 'idle') return bipedIdleFrames(BipedRig, BipedRig.DEFAULT_FRAMES)[index];
        const source = clip === 'run' ? BipedRig.RUN_FRAMES : clip === 'jump' ? BipedRig.JUMP_FRAMES : BipedRig.DEFAULT_FRAMES;
        return BipedRig.normalizedPose(source[index], index);
      },
      collider:() => BipedRig.loadCollider(),
      normaliseCollider:value => BipedRig.normalizedCollider(value),
      saveCollider:value => BipedRig.saveCollider(value),
      // Rest rig (C2c): every biped keeps its own in its setup (original
      // bipeds included), starting from the default proportions.
      rigInSetup:true,
      loadRestRig:() => BipedRig.loadRestRig(),
      normaliseRestRig:value => BipedRig.normalizedRestRig(value),
      saveRestRig:value => BipedRig.saveRestRig(value),
      libraryRestRig:() => BipedRig.normalizedRestRig(BipedRig.DEFAULT_REST_RIG),
      restPose:rig => BipedRig.restPose(rig),
      scope:'Each character saves its own clips (linked to an animation template or its own); bipeds share one collider.'
    },
    quadruped: {
      id:'quadruped', label:'Quadruped', rig:QuadrupedRig,
      // Match the actual distance-driven gameplay cadence: cycle time = stride / speed.
      clipMs:{idle:1400,walk:Number(QuadrupedRig.WALK_CYCLE_MS)||539,run:Number(QuadrupedRig.RUN_CYCLE_MS)||323,jump:Number(QuadrupedRig.JUMP_CYCLE_MS)||1139},
      loadBank:loadQuadrupedBank, saveBank:saveQuadrupedBank,
      normalise:(pose,index) => QuadrupedRig.normalizedPose(pose,index),
      defaultPose:(clip,index) => {
        const source = clip === 'idle' ? QuadrupedRig.IDLE_FRAMES : clip === 'run' ? QuadrupedRig.RUN_FRAMES : clip === 'jump' ? QuadrupedRig.JUMP_FRAMES : QuadrupedRig.DEFAULT_FRAMES;
        return QuadrupedRig.normalizedPose(source[index], index);
      },
      collider:() => QuadrupedRig.loadCollider(),
      normaliseCollider:value => QuadrupedRig.normalizedCollider(value),
      saveCollider:value => QuadrupedRig.saveCollider(value),
      loadRestRig:() => QuadrupedRig.loadRestRig(),
      normaliseRestRig:value => QuadrupedRig.normalizedRestRig(value),
      saveRestRig:value => QuadrupedRig.saveRestRig(value),
      scope:'Each character saves its own clips (linked to an animation template or its own); Play uses the last saved Idle/Walk/Run/Jump clips.'
    }
  };

  // Character Lab's public, descriptive capability layer, per rig family
  // (`biped` / `quadruped`, which are also the saved family values; older data
  // is migrated by saved-data-migrations.js). Never infer editor features just from a
  // character name or equate a rendering technique with a skeleton family.
  const CHARACTER_PROFILES = Object.freeze({
    biped:Object.freeze({rigFamily:'biped',legacyAdapter:'biped',renderTechnique:'rigid-parts',
      quickPlay:true,authoring:Object.freeze({atlas:true,parts:true,rig:true,skin:true,animate:true}),
      clips:Object.freeze(['idle','walk','run','jump']),
      actionSlots:Object.freeze(['idle','walk','run','jump']),
      clipMs:Object.freeze({idle:1400,walk:1050,run:650,jump:935}),
      defaultSpeeds:Object.freeze({walk:1.15,run:2.85}),
      idleFallback:'neutral-pose'}),
    quadruped:Object.freeze({rigFamily:'quadruped',legacyAdapter:'quadruped',renderTechnique:'atlas-mesh',
      quickPlay:true,authoring:Object.freeze({atlas:true,parts:true,rig:true,skin:true,animate:true}),
      clips:Object.freeze(['idle','walk','run','jump']),
      actionSlots:Object.freeze(['idle','walk','run','jump']),
      clipMs:Object.freeze({idle:1400,walk:Number(QuadrupedRig.WALK_CYCLE_MS)||539,
        run:Number(QuadrupedRig.RUN_CYCLE_MS)||323,jump:Number(QuadrupedRig.JUMP_CYCLE_MS)||1139}),
      defaultSpeeds:Object.freeze({walk:Number(QuadrupedRig.DEFAULT_WALK_SPEED)||1.15,
        run:Number(QuadrupedRig.DEFAULT_RUN_SPEED)||2.85}),idleFallback:null})
  });
  const characterProfile = (family=currentCharacter().family) => CHARACTER_PROFILES[family] || null;

  function artLayoutDescriptor(adapter = currentAdapter?.()) {
    return adapter?.rig?.ART_LAYOUT_DESIGNER || null;
  }

  // Future rig families opt in through their rig adapter and art descriptor.
  function supportsRestBinding(adapter){
    return !!(adapter?.loadRestRig && adapter?.normaliseRestRig && artLayoutDescriptor(adapter));
  }

  function normaliseArtLayout(adapter, value = null) {
    const desc=artLayoutDescriptor(adapter);
    // A rig with no original parts (bipeds) still has a Parts assembly.
    if(!desc||!Array.isArray(desc.parts))return null;
    const raw=value?.parts&&typeof value.parts==='object'?value.parts:{};
    const parts={};
    const ids=desc.parts.map(p=>p.id);
    // Legacy v1 scalar scale remains readable. Extended fields default to the
    // exact same identity layout. No changes are written until explicit Save.
    for(const part of desc.parts){
      const candidate=raw[part.id]||{};
      const finite=(value,fallback)=>Number.isFinite(Number(value))&&value!==null?Number(value):fallback;
      const scale=clamp(finite(candidate.scale,1),.25,3);
      parts[part.id]={
        x:clamp(finite(candidate.x,0),-1.5,1.5),
        y:clamp(finite(candidate.y,0),-1.0,1.0),
        rotation:clamp(finite(candidate.rotation,0),-Math.PI,Math.PI),
        scale,
        scaleX:clamp(finite(candidate.scaleX,scale),.25,3),
        scaleY:clamp(finite(candidate.scaleY,scale),.25,3),
        pivotX:clamp(finite(candidate.pivotX,part.pivot?.x||0),-2,2),
        pivotY:clamp(finite(candidate.pivotY,part.pivot?.y||0),-2,2)
      };
    }
    const requested=Array.isArray(value?.order)?value.order:[];
    const order=[...new Set(requested.filter(id=>ids.includes(id)))];
    for(const id of ids)if(!order.includes(id))order.push(id);
    const result={schema:ART_LAYOUT_SCHEMA,parts,order};
    // Opt-in assembled Atlas instances are character-setup data, not edits to
    // the six legacy quadruped descriptors. Absent means exactly the old behaviour.
    // Keep stable source mesh IDs (no vertex copies, no shared cross-character
    // identity in this schema). Bone targets are *intent*, not Skin weights.
    if(value?.assembly && typeof value.assembly==='object') {
      const source=value.assembly;
      const used=new Set();
      const instances=[];
      for(const candidate of Array.isArray(source.instances)?source.instances.slice(0,64):[]){
        if(!candidate || typeof candidate!=='object')continue;
        const id=String(candidate.id||'').slice(0,75),meshId=String(candidate.meshId||'').slice(0,90);
        if(!/^atlas-part-[A-Za-z0-9_-]+$/.test(id)||!/^atlas-[A-Za-z0-9_-]+$/.test(meshId)||used.has(id))continue;
        used.add(id);
        const number=(v,defaultValue,min,max)=>Number.isFinite(Number(v))&&v!==null?clamp(Number(v),min,max):defaultValue;
        instances.push({id,meshId,label:String(candidate.label||'Atlas part').slice(0,70),
          nameOverride:String(candidate.nameOverride||'').trim().slice(0,70),
          x:number(candidate.x,0,-3,3),y:number(candidate.y,0,-2,3),
          rotation:number(candidate.rotation,0,-Math.PI,Math.PI),
          scaleX:number(candidate.scaleX,1,.05,8),scaleY:number(candidate.scaleY,1,.05,8),
          pivotX:number(candidate.pivotX,0,-2,2),pivotY:number(candidate.pivotY,0,-2,2),
          boneTarget:String(candidate.boneTarget||'').slice(0,60),
          // A part shown only while the player wears this asset (Skin → Worn item).
          ...(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$/.test(String(candidate.wornWith||''))?{wornWith:String(candidate.wornWith)}:{}),
          ...(candidate.skinBinding&&typeof candidate.skinBinding==='object'&&
             candidate.skinBinding.schema==='animlab.skin-binding.v1'?{
            skinBinding:(()=>{
              const raw=candidate.skinBinding;
              const cleanRow=row=>(Array.isArray(row)?row.slice(0,4):[])
                .filter(pair=>Array.isArray(pair)&&Number.isInteger(pair[0])&&pair[0]>=0&&pair[0]<128&&
                  Number.isFinite(Number(pair[1]))&&Number(pair[1])>=0)
                .map(pair=>[pair[0],Math.round(clamp(Number(pair[1]),0,1)*10000)/10000]);
              const clean={schema:'animlab.skin-binding.v1',
                meshSignature:String(raw.meshSignature||'').slice(0,75),
                group:String(raw.group||'body').slice(0,36),
                weights:(Array.isArray(raw.weights)?raw.weights.slice(0,4096):[]).map(cleanRow)};
              // 2 Nov 2026: the bones a part follows (chosen in Skin; absent = its
              // group's bones) and the blend width at joint lines (metres).
              if(Array.isArray(raw.bones)){const list=[...new Set(raw.bones.filter(i=>Number.isInteger(i)&&i>=0&&i<128))].slice(0,64);if(list.length)clean.bones=list;}
              if(Number.isFinite(Number(raw.blend))&&Number(raw.blend)>0)clean.blend=clamp(Number(raw.blend),0,.2);
              // Pin to body — the part also follows a body bone near where it meets
              // the body: strength at the top, fading along the part's bones over
              // `fade` of its length, shaped by `curve` (8 Nov; 7 Nov pins: `reach`).
              if(raw.pin&&Number.isInteger(raw.pin.bone)&&raw.pin.bone>=0&&raw.pin.bone<128){
                clean.pin={bone:raw.pin.bone,strength:clamp(Number(raw.pin.strength)||0,0,1)};
                if(Number.isFinite(Number(raw.pin.fade)))clean.pin.fade=clamp(Number(raw.pin.fade),.05,1);
                else if(Number(raw.pin.reach)>0)clean.pin.reach=clamp(Number(raw.pin.reach),0,.6);
                if(Number(raw.pin.curve))clean.pin.curve=clamp(Number(raw.pin.curve),-1,1);
              }
              // v1.1.9: preserve automatic base weights separately from tuned
              // per-vertex weights. Existing v1.1.8 bindings remain readable.
              if(Array.isArray(raw.baseWeights)&&raw.baseWeights.length===clean.weights.length)
                clean.baseWeights=raw.baseWeights.slice(0,4096).map(cleanRow);
              if(raw.boneProfiles&&typeof raw.boneProfiles==='object'){
                const profiles={};
                for(const [key,value] of Object.entries(raw.boneProfiles)){
                  if(!/^\d{1,2}$/.test(key)||+key>=128||!value||typeof value!=='object')continue;
                  const profile={};
                  if(Number.isFinite(Number(value.peakWeight))&&value.peakWeight!==null)
                    profile.peakWeight=clamp(Number(value.peakWeight),0,1);
                  if(Number.isFinite(Number(value.spread))&&value.spread!==null)
                    profile.spread=clamp(Number(value.spread),.5,2.5);
                  if(Object.keys(profile).length)profiles[key]=profile;
                }
                if(Object.keys(profiles).length)clean.boneProfiles=profiles;
              }
              // v1.1.11 spatial capsule envelopes: explicit influence strength,
              // inner full-weight boundary and outer zero-weight boundary.
              // Absent on old bindings: their weights remain unchanged.
              if(raw.envelopeMode==='capsule-v1'&&raw.envelopes&&typeof raw.envelopes==='object'){
                const envelopes={};
                for(const [key,env] of Object.entries(raw.envelopes)){
                  if(!/^\d{1,2}$/.test(key)||+key>=128||!env||typeof env!=='object')continue;
                  const inner=number(env.inner,.03,0,.5),outer=number(env.outer,.12,0,.5);
                  envelopes[key]={strength:number(env.strength,1,0,1),inner:Math.min(inner,outer),outer};
                }
                clean.envelopeMode='capsule-v1';clean.envelopes=envelopes;
              }
              // v1.1.16: per-bone hard rectangles in rest-local coordinates.
              // Geometry/weights remain optional. Older capsule bindings do
              // not convert unless the artist explicitly requests it.
              if(raw.envelopeMode==='rect-binary-v1'&&raw.rectangles&&typeof raw.rectangles==='object'){
                const rectangles={};
                for(const [key,rect] of Object.entries(raw.rectangles)){
                  if(!/^\d{1,2}$/.test(key)||+key>=128||!rect||typeof rect!=='object')continue;
                  rectangles[key]={scaleX:number(rect.scaleX,1.45,.05,8),scaleY:number(rect.scaleY,1.2,.05,8),
                    offsetX:number(rect.offsetX,0,-1,1),offsetY:number(rect.offsetY,0,-1,1)};
                }
                clean.envelopeMode='rect-binary-v1';clean.rectangles=rectangles;
                if(raw.jointFit===true)clean.jointFit=true;
              }
              // v1.1.19: opt-in joint-owned boundaries with independent
              // width, rotation and rest-local offsets. Saved weights remain
              // authoritative until an explicit Skin edit recomputes them.
              if(raw.envelopeMode==='joint-boundaries-v1'&&raw.jointBoundaries&&typeof raw.jointBoundaries==='object'){
                const boundaries={};
                for(const [joint,entry] of Object.entries(raw.jointBoundaries)){
                  if(!/^[a-zA-Z][a-zA-Z0-9_-]{0,55}$/.test(joint)||!entry||typeof entry!=='object')continue;
                  boundaries[joint]={width:number(entry.width,1.2,.05,8),
                    rotation:number(entry.rotation,0,-70,70),offsetX:number(entry.offsetX,0,-1,1),offsetY:number(entry.offsetY,0,-1,1),
                    // Read old v120 terminal reach only when nonzero. On the
                    // next Skin edit it merges into rotated X/Y and disappears.
                    ...(Math.abs(Number(entry.endExtension)||0)>1e-9?{endExtension:number(entry.endExtension,0,-.25,.65)}:{})};
                }
                if(Object.keys(boundaries).length){clean.envelopeMode='joint-boundaries-v1';clean.jointBoundaries=boundaries;
                  if(raw.jointOffsetFrame==='rotated-v1')clean.jointOffsetFrame='rotated-v1';}
              }
              if(raw.manualWeights&&typeof raw.manualWeights==='object'){
                const overrides={};
                for(const [key,row] of Object.entries(raw.manualWeights)){
                  if(!/^(0|[1-9]\d{0,3})$/.test(key)||+key>=clean.weights.length)continue;
                  const sanitized=cleanRow(row);if(sanitized.length||raw.envelopeMode==='capsule-v1'||raw.envelopeMode==='rect-binary-v1'||raw.envelopeMode==='joint-boundaries-v1')overrides[key]=sanitized;
                }
                if(Object.keys(overrides).length)clean.manualWeights=overrides;
              }
              return clean;
            })()
          }: {})});
      }
      result.assembly={schema:'animlab.parts-assembly.v1',enabled:source.enabled===true,instances};
    }
    return result;
  }

  // Generic SkinBinding tuning slot in the character setup. Descriptors are
  // validated by their actual Skin editor: do not synthesize artwork or meshes.
  function normaliseSkinTuning(value) {
    const raw=value && typeof value==='object' ? value : {};
    const regions={};
    if(raw.regions && typeof raw.regions==='object'){
      for(const [id,entry] of Object.entries(raw.regions)){
        if(!/^[a-zA-Z][a-zA-Z0-9_-]{0,55}$/.test(id)||!entry||typeof entry!=='object')continue;
        const safe={};
        if(Number.isFinite(+entry.attachStrength) && entry.attachStrength!==null)
          safe.attachStrength=clamp(+entry.attachStrength,0,.85);
        if(Number.isFinite(+entry.attachBlendDistance) && entry.attachBlendDistance!==null)
          safe.attachBlendDistance=clamp(+entry.attachBlendDistance,.025,.35);
        // P3b: per-bone profiles are authored independently of per-vertex overrides.
        // Only indexed bones 0–7 are accepted; old saved tuning works unchanged.
        if(entry.boneProfiles && typeof entry.boneProfiles==='object'){
          const profiles={};
          for(const [bone,profile] of Object.entries(entry.boneProfiles)){
            if(!/^[0-7]$/.test(bone)||!profile||typeof profile!=='object')continue;
            const spread=clamp(Number(profile.spread)||1,.5,2.5);
            // v198 records absolute *peak vertex influence* in [0,1]. Legacy
            // gain profiles are intentionally retained until edited; never
            // reinterpret historical 2.95x as 295% or clamp its saved value.
            if(profile.peakWeight!==null && profile.peakWeight!==undefined && Number.isFinite(Number(profile.peakWeight))){
              profiles[bone]={peakWeight:clamp(Number(profile.peakWeight),0,1),spread};
            }else{
              const gain=clamp(Number(profile.gain)||1,.05,3);
              if(Math.abs(gain-1)>.0001||Math.abs(spread-1)>.0001)profiles[bone]={gain,spread};
            }
          }
          if(Object.keys(profiles).length)safe.boneProfiles=profiles;
        }
        if(entry.vertexWeights && typeof entry.vertexWeights==='object'){
          const vertices={};
          for(const [vertex,weights] of Object.entries(entry.vertexWeights)){
            if(!/^(0|[1-9]\d{0,3})$/.test(vertex)||!Array.isArray(weights))continue;
            const limited=weights.slice(0,8).map(x=>Math.max(0,Number(x)||0));
            const sum=limited.reduce((total,x)=>total+x,0);
            if(sum>1e-8)vertices[vertex]=limited.map(x=>x/sum);
          }
          if(Object.keys(vertices).length)safe.vertexWeights=vertices;
        }
        if(Object.keys(safe).length)regions[id]=safe;
      }
    }
    return {schema:'animlab.skin-tuning.v1',regions};
  }

  function loadSetupMap() {
    try { return JSON.parse(localStorage.getItem(SETUP_KEY) || '{}') || {}; }
    catch (_) { return {}; }
  }
  let setupMap = loadSetupMap();

  const RigTemplates = window.SideScrollRigTemplates || null;
  const validRigLink = link => !!link && typeof link === 'object' && /^rig-[a-z0-9-]{3,60}$/.test(String(link.id))
    && ['instance','unique'].includes(link.mode) && Number.isFinite(Number(link.revision));
  // The current character's rig template link (from the working copy).
  const rigLink = () => RigTemplates?.linkFor(currentCharacter(), setupDraft) || null;
  // Set when the author answers "Edit template / Make unique" for a linked rig
  // edit (anim-lab-rig-templates.js); applied on Save, cleared on save/discard/switch.
  let rigEditChoice = null;
  let rigEditListener = null;

  const PropsLib = window.SideScrollProps || null;
  const Shapes3D = window.SideScrollShapes3D || null;
  const body3dFits = family => !!Shapes3D && family === 'biped';
  // The Props stage (bipeds): a stage of Setup like Rig or Skin.
  const propsStageFits = family => !!PropsLib?.FAMILIES?.[family];
  function defaultSetupFor(characterId) {
    const character = characterById(characterId);
    const adapter = adapters[character.family];
    const custom=libraryEntry(characterId);
    const saved = custom ? custom.setup : (setupMap[characterId] || {});
    const quadrupedSetupCurrent = !!custom || adapter.id !== 'quadruped' || QuadrupedRig.isCurrentBaseline(saved.baselineId);
    const savedScale = quadrupedSetupCurrent ? Number(saved.scale) : NaN;
    const setup = {
      scale: clamp(Number.isFinite(savedScale) ? savedScale : (adapter.id === 'quadruped' ? (Number(QuadrupedRig.DEFAULT_SCALE) || 1.71) : 1), SETUP_SCALE_MIN, SETUP_SCALE_MAX),
      // Collider ownership remains with the existing rig family storage. This
      // prevents the two original bipeds from showing stale per-character copies while
      // the runtime still shares one biped collider.
      collider: adapter.normaliseCollider(custom?.setup?.collider || adapter.collider())
    };
    // Movement speeds are character settings, not a quadruped-only setting.
    // No existing saved value is rewritten until the user explicitly Saves.
    const speeds = characterProfile(character.family)?.defaultSpeeds || {walk:1.15,run:2.85};
    const savedWalk = quadrupedSetupCurrent && saved.walkSpeed != null ? Number(saved.walkSpeed) : NaN;
    const savedRun = quadrupedSetupCurrent && saved.runSpeed != null ? Number(saved.runSpeed) : NaN;
    setup.walkSpeed = clamp(Number.isFinite(savedWalk) ? savedWalk : speeds.walk, MOVE_WALK_SPEED_MIN, MOVE_WALK_SPEED_MAX);
    setup.runSpeed = clamp(Math.max(Number.isFinite(savedRun) ? savedRun : speeds.run,setup.walkSpeed+.20), MOVE_RUN_SPEED_MIN, MOVE_RUN_SPEED_MAX);
    const savedJump = quadrupedSetupCurrent && saved.jumpHeight != null ? Number(saved.jumpHeight) : NaN;
    setup.jumpHeight = clamp(Number.isFinite(savedJump) ? savedJump : DEFAULT_JUMP_HEIGHT, JUMP_HEIGHT_MIN, JUMP_HEIGHT_MAX);
    setup.heldItemLayer = normaliseHeldItemLayer(quadrupedSetupCurrent ? saved.heldItemLayer : null);
    // Walk start / stop in step (Quick Play toggles; two-legged characters in the game).
    setup.walkStartInStep = !!(quadrupedSetupCurrent && saved.walkStartInStep);
    setup.walkStopInStep = !!(quadrupedSetupCurrent && saved.walkStopInStep);
    setup.walkStride = quadrupedSetupCurrent ? cleanStride(saved.walkStride) : 0;
    setup.runStride = quadrupedSetupCurrent ? cleanStride(saved.runStride) : 0;
    // How it holds props (Props stage; character-props.js).
    setup.holds = PropsLib ? PropsLib.normaliseHolds(saved.holds) : {};
    // A 3D body (Character Lab → 3D, shapes3d.js): two-legged characters; null when it has none.
    setup.body3d = body3dFits(character.family) ? Shapes3D.clean(saved.body3d) : null;
    // Structural rest-rig data is character-definition data, not clip data and
    // not a duplicate field in the generic Setup storage. The editor receives a
    // working copy here; only explicit Save writes the rig family's own key.
    if (adapter.loadRestRig) setup.rig = adapter.normaliseRestRig(custom?.setup?.rig || (!custom && adapter.rigInSetup && saved.rig)
      || (custom && adapter.libraryRestRig?.()) || adapter.loadRestRig());
    if (artLayoutDescriptor(adapter)) setup.artLayout = normaliseArtLayout(adapter, quadrupedSetupCurrent ? saved.artLayout : null);
    if (supportsRestBinding(adapter)) setup.skinTuning = normaliseSkinTuning(quadrupedSetupCurrent ? saved.skinTuning : null);
    // P2: two independent rest snapshots. Art's source assembly is frozen to
    // the last accepted artwork coordinate system. Skin uses the last *explicit*
    // bind snapshot, not a moving Rig draft. Legacy saves are anchored to the
    // user's EXISTING quadruped rig on first open, never to a guessed default.
    if (supportsRestBinding(adapter) && setup.rig) {
      setup.artRestRig = adapter.normaliseRestRig(quadrupedSetupCurrent && saved.artRestRig || setup.rig);
      setup.skinBindRig = adapter.normaliseRestRig(quadrupedSetupCurrent && saved.skinBindRig || setup.rig);
    }
    // Original parts' meshes as recorded at the last Save. Character Lab draws
    // and skins from these, exactly as the game does: rebuilding them by
    // calculation gives slightly different numbers on another browser, which
    // would unbind the skin (mesh signatures must match exactly).
    // Rig template link (rig-templates.js); absent means the default link.
    if (validRigLink(saved.rigTemplate)) setup.rigTemplate = clone(saved.rigTemplate);
    const recorded = custom ? custom.legacyAtlasSource : saved.legacyAtlasSource;
    if (quadrupedSetupCurrent && recorded?.schema === 'animlab.legacy-atlas-sources.v1' && Array.isArray(recorded.meshes))
      setup.legacyAtlasSource = clone(recorded);
    return setup;
  }

  const banks = { biped:loadBipedBank(), quadruped:loadQuadrupedBank() };
  const legacySamplesAtOpen = clone(banks);

  function normaliseSparseClip(raw, family, clipName, fallbackFrames = banks[family][clipName]) {
    const adapter = adapters[family];
    const keys = [];
    const seen = new Set();
    if (Array.isArray(raw?.keys)) {
      for (const item of raw.keys) {
        const frame = clamp(Math.round(Number(item?.frame)), 0, 15);
        if (!Number.isFinite(frame) || seen.has(frame) || !item?.pose || typeof item.pose !== 'object') continue;
        seen.add(frame);
        const key = {
          frame,
          name:String(item.name || item.pose?.name || `Key ${frame + 1}`).slice(0,48),
          pose:adapter.normalise(item.pose, frame)
        };
        // Biped keys may set only some controls (absent = all of them).
        if (family === 'biped' && Array.isArray(item.channels) && BipedRig.KEY_CHANNELS)
          key.channels = BipedRig.KEY_CHANNELS.filter(c => item.channels.includes(c));
        keys.push(key);
      }
    }
    if (keys.length < 2) {
      keys.length = 0;
      seen.clear();
      (fallbackFrames || []).forEach((pose, frame) => {
        keys.push({frame, name:String(pose?.name || `Frame ${frame + 1}`).slice(0,48), pose:adapter.normalise(pose,frame)});
      });
    }
    keys.sort((a,b) => a.frame - b.frame);
    return {
      schema:SPARSE_SCHEMA,
      family,
      clip:clipName,
      sampleCount:16,
      loop:true,
      source:String(raw?.source || 'legacy-sampled'),
      foundationVersion:String(raw?.foundationVersion || ''),
      interpolation:raw?.interpolation === 'linear' || raw?.interpolation === 'smooth' ? raw.interpolation : (family === 'quadruped' ? 'smooth' : 'linear'),
      // Biped foot contact: 'auto' plants a foot when it reaches the floor; absent = from the keys.
      ...(family === 'biped' && (raw?.contact === 'auto' || raw?.contact === 'off') ? {contact:raw.contact} : {}),
      // Jump timing (3 Nov 2026): the frames where the jump leaves and meets the
      // ground; frames before / after play on the ground. Absent = 0 and 16.
      ...jumpTimingFields(raw),
      keys
    };
  }

  function jumpTimingFields(raw) {
    const liftOff = Math.round(Number(raw?.liftOff)), landing = Math.round(Number(raw?.landing));
    const L = Number.isFinite(liftOff) ? clamp(liftOff, 0, 15) : 0;
    const M = Number.isFinite(landing) ? clamp(landing, L + 1, 16) : 16;
    return {...(L > 0 ? {liftOff:L} : {}), ...(M < 16 ? {landing:M} : {})};
  }
  // Lift-off / landing frames of a clip (defaults 0 / 16).
  function jumpTiming(clip) {
    const f = jumpTimingFields(clip);
    return {L: f.liftOff || 0, M: f.landing || 16};
  }
  // The animation played by the Jump action (or the clip called jump).
  function isJumpClip(clipName = selection.clip) {
    return clipName === 'jump' || slotAnimation(selection.characterId, 'jump') === clipName;
  }

  function importSparseClip(frames, family, clipName) {
    return normaliseSparseClip({source:'legacy-sampled', keys:(frames || []).map((pose,frame) => ({frame,name:pose?.name || `Frame ${frame+1}`,pose}))}, family, clipName, frames);
  }

  function loadSparseBanks() {
    let stored = null;
    try { stored = JSON.parse(localStorage.getItem(SPARSE_CLIPS_KEY) || 'null'); } catch (err) { console.warn('[Anim Lab] Sparse clip read failed; importing sampled clips.', err); }
    const out = {biped:{},quadruped:{}};
    const quadrupedStoredIsCurrent = QuadrupedRig.isCurrentBaseline(stored?.quadrupedBaselineId);
    for (const family of ['biped','quadruped']) {
      for (const clipName of clipNamesForFamily(family)) {
        let raw = stored?.schema === SPARSE_SCHEMA ? stored?.families?.[family]?.[clipName] : null;
        if (family === 'quadruped' && !quadrupedStoredIsCurrent) raw = null;
        if (!raw && family === 'quadruped' && QuadrupedRig.AUTHORED_SPARSE_CLIPS?.[clipName]) raw = clone(QuadrupedRig.AUTHORED_SPARSE_CLIPS[clipName]);
        if (family === 'quadruped' && clipName === 'walk' && QuadrupedRig.WALK_EXAMPLE_ID
          && raw?.foundationVersion !== QuadrupedRig.WALK_EXAMPLE_ID) {
          const keys = typeof QuadrupedRig.buildExampleWalkKeys === 'function'
            ? QuadrupedRig.buildExampleWalkKeys(QuadrupedRig.loadRestRig?.(), quadrupedExampleStrideLocal())
            : QuadrupedRig.WALK_EXAMPLE_KEYS;
          raw = {
            source:'quadruped-example-walk',
            foundationVersion:QuadrupedRig.WALK_EXAMPLE_ID,
            keys
          };
        }
        out[family][clipName] = raw
          ? normaliseSparseClip(raw,family,clipName,banks[family][clipName])
          : importSparseClip(banks[family][clipName],family,clipName);
      }
    }
    return out;
  }


  let sparseBanks = loadSparseBanks();
  // Per-character clip documents are independent of the legacy shared
  // biped/quadruped animation banks. Existing characters retain their old keys.
  const customSparseBanks={};
  const customSampleBanks={};
  function initialiseLibraryClips(entry) {
    const bank={},samples={};
    for(const clip of clipNamesForFamily(entry.family)){
      const raw=entry.sparseClips?.[clip] || sparseBanks[entry.family][clip];
      bank[clip]=normaliseSparseClip(raw,entry.family,clip,banks[entry.family][clip]);
      samples[clip]=compileSparseClip(bank[clip],entry.family);
    }
    customSparseBanks[entry.id]=bank;
    customSampleBanks[entry.id]=samples;
    addExtraAnimations(entry.id,entry.family,entry.extraClips);
  }
  // Extra animations (C3b): a character's animations that are not in an action
  // slot. Kept in the same clip banks under their own key ('clip-…'), with a
  // name and the slot they were made from (for playback speed); not played by
  // the game until actions can use them (C5).
  const extraAnimations={};
  const EXTRA_KEY=/^clip-[a-z0-9-]{3,60}$/;
  function addExtraAnimations(characterId,family,extras){
    const list=[];
    for(const [key,extra] of Object.entries(extras&&typeof extras==='object'?extras:{})){
      if(!EXTRA_KEY.test(key)||!Array.isArray(extra?.clip?.keys))continue;
      const basedOn=clipNamesForFamily(family).includes(extra.basedOn)?extra.basedOn:null;
      customSparseBanks[characterId][key]=normaliseSparseClip(extra.clip,family,key,banks[family][basedOn||'walk']);
      customSampleBanks[characterId][key]=compileSparseClip(customSparseBanks[characterId][key],family);
      list.push({key,name:safeCharacterName(extra.name)||'Animation',basedOn});
    }
    extraAnimations[characterId]=list;
  }
  for(const entry of libraryEntries)initialiseLibraryClips(entry);

  // ---- Original characters' own clips and animation templates (C3a) ----------
  const AnimationTemplates = window.SideScrollAnimationTemplates || null;
  AnimationTemplates?.setDefaultSource((family, slot) => sparseBanks[family]?.[slot] || null);
  function readCharacterClips() {
    try {
      const raw = JSON.parse(localStorage.getItem(CHARACTER_CLIPS_KEY) || 'null');
      return raw?.schema === 'sidescroll.character-clips.v1' && raw.characters && typeof raw.characters === 'object'
        ? raw : {schema:'sidescroll.character-clips.v1', characters:{}};
    } catch (_) { return {schema:'sidescroll.character-clips.v1', characters:{}}; }
  }
  // One in-memory copy (read often while drawing); every write goes through it.
  let characterClips = readCharacterClips();
  const loadCharacterClips = () => characterClips;
  function storeCharacterClips(store) {
    localStorage.setItem(CHARACTER_CLIPS_KEY, JSON.stringify(store));
    characterClips = store;
  }
  // Every original character edits and saves its own copy of each clip; with no
  // saved copy it starts from its family's original clip (as before C3a).
  function initialiseOriginalClips(character) {
    const saved = loadCharacterClips().characters[character.id]?.sparseClips || {};
    const bank={},samples={};
    for(const clip of clipNamesForFamily(character.family)){
      bank[clip]=normaliseSparseClip(saved[clip] || sparseBanks[character.family][clip],character.family,clip,banks[character.family][clip]);
      samples[clip]=compileSparseClip(bank[clip],character.family);
    }
    customSparseBanks[character.id]=bank;
    customSampleBanks[character.id]=samples;
    addExtraAnimations(character.id,character.family,loadCharacterClips().characters[character.id]?.extraClips);
  }
  for (const character of CHARACTERS) if (!character.library) initialiseOriginalClips(character);
  const titleCase = s => s.charAt(0).toUpperCase() + s.slice(1);
  // Saved animation names of slot animations (extras carry their own).
  // Starter animations (Idle, Walk…) the author removed from the list (30 Nov): they stay stored
  // (every character keeps one of each), but are not listed while no action plays them.
  function savedHiddenAnimations(characterId) {
    const entry = libraryEntry(characterId);
    const list = entry ? entry.hiddenAnimations : loadCharacterClips().characters[characterId]?.hiddenAnimations;
    return Array.isArray(list) ? list : [];
  }
  function savedAnimationNames(characterId) {
    const entry = libraryEntry(characterId);
    return (entry ? entry.animationNames : loadCharacterClips().characters[characterId]?.animationNames) || {};
  }
  // ---- Action slots (C3b) ----------------------------------------------------
  // Project-wide slots (action-slots.js); each character maps slots to its own
  // animations. With no entry a built-in slot plays the animation of the same
  // name (the character's original), custom slots play nothing.
  const ActionSlots = window.SideScrollActionSlots || null;
  const BUILT_IN_SLOTS = ActionSlots?.BUILT_IN || ['idle','walk','run','jump'];
  // Built-in slots that may play nothing (Climb: the game's coded climbing).
  const OPTIONAL_SLOTS = ActionSlots?.OPTIONAL || [];
  // The game climbs at CLIMB_SPEED m/s and plays a Climb animation once per CLIMB_CYCLE_WORLD m.
  const CLIMB_CYCLE_WORLD = 0.92, CLIMB_SPEED = 1.45, CLIMB_CYCLE_MS = Math.round(CLIMB_CYCLE_WORLD / CLIMB_SPEED * 1000);
  function savedSlotMap(characterId) {
    const entry = libraryEntry(characterId);
    return (entry ? entry.slotAnimations : loadCharacterClips().characters[characterId]?.slotAnimations) || {};
  }
  function slotAnimation(characterId, slot) {
    const saved = savedSlotMap(characterId)[slot];
    if (saved && clipExists(characterId, saved)) return saved;
    if (BUILT_IN_SLOTS.includes(slot) && clipExists(characterId, slot)) return slot;
    return null;
  }
  // Every action slot with the animation it plays for this character.
  function slotList(characterId = selection.characterId) {
    return (ActionSlots?.list() || BUILT_IN_SLOTS.map(id => ({id, name:titleCase(id), builtIn:true})))
      .map(slot => ({id:slot.id, name:slot.name, builtIn:!!slot.builtIn, optional:OPTIONAL_SLOTS.includes(slot.id), hookedUp:ActionSlots?.isHookedUp(slot.id) ?? true,
        animation:slotAnimation(characterId, slot.id)}));
  }
  // Every animation of a character (its originals, one per built-in slot name,
  // then the ones it created), with the slots that play it.
  function animationList(characterId = selection.characterId) {
    const character = characterById(characterId), names = savedAnimationNames(characterId), slots = slotList(characterId);
    const usedBy = key => slots.filter(slot => slot.animation === key).map(slot => slot.name);
    // library: the library animation it is linked to (follows), if any.
    const linked = key => { const link = clipLinkFor(character, key); return link?.mode === 'instance' && AnimationTemplates?.get(link.id) ? link.id : null; };
    return [
      ...clipNamesForFamily(character.family).filter(key => !(savedHiddenAnimations(characterId).includes(key) && !usedBy(key).length))
        .map(key => ({key, name:names[key] || titleCase(key), original:true, slots:usedBy(key), library:linked(key)})),
      ...(extraAnimations[characterId] || []).map(x => ({key:x.key, name:x.name, original:false, basedOn:x.basedOn, slots:usedBy(x.key), library:linked(x.key)}))
    ];
  }
  // The current animation's display name.
  const clipLabel = () => animationList().find(a => a.key === selection.clip)?.name || titleCase(String(selection.clip));
  const clipExists = (characterId, key) => clipNamesForFamily(characterById(characterId).family).includes(key)
    || !!extraAnimations[characterId]?.some(x => x.key === key);
  const extraOf = (characterId, key) => extraAnimations[characterId]?.find(x => x.key === key) || null;
  // Playback length: the slot's, or the slot an extra was made from.
  // An animation in the Climb slot plays one cycle per CLIMB_CYCLE_WORLD climbed at the game's climb speed.
  const clipDuration = () => (slotAnimation(selection.characterId, 'climb') === selection.clip && extraOf(selection.characterId, selection.clip) ? CLIMB_CYCLE_MS : 0)
    || currentAdapter().clipMs[selection.clip] || currentAdapter().clipMs[extraOf(selection.characterId, selection.clip)?.basedOn] || 1050;
  // Change a character's saved animations in one write. The callback gets the
  // saved {clips, links, names, extras} objects (slot clips, template links by
  // slot, slot names, extra animations) to change in place.
  function updateSavedAnimations(characterId, change) {
    const entry = libraryEntry(characterId);
    if (entry) {
      const next = clone(entry);
      const parts = {clips:next.sparseClips ||= {}, links:next.animationLinks ||= {}, names:next.animationNames ||= {}, extras:next.extraClips ||= {},
        slotMap:next.slotAnimations ||= {}, hidden:next.hiddenAnimations ||= []};
      change(parts);
      next.updatedAt = new Date().toISOString();
      storeLibrary(libraryEntries.map(item => item.id === characterId ? next : item));
      return;
    }
    const store = clone(loadCharacterClips());
    const record = store.characters[characterId] ||= {};
    change({clips:record.sparseClips ||= {}, links:record.links ||= {}, names:record.animationNames ||= {}, extras:record.extraClips ||= {},
      slotMap:record.slotAnimations ||= {}, hidden:record.hiddenAnimations ||= []});
    storeCharacterClips(store);
  }
  // Saved animation-template links of a character, by slot.
  // Saved animation-template links of a character, by animation key (its
  // originals' links, plus the links of animations it created).
  function savedClipLinks(characterId) {
    const entry = libraryEntry(characterId);
    const record = entry ? {links:entry.animationLinks, extras:entry.extraClips}
      : {links:loadCharacterClips().characters[characterId]?.links, extras:loadCharacterClips().characters[characterId]?.extraClips};
    const links = {...(record.links || {})};
    for (const [key, extra] of Object.entries(record.extras || {})) if (extra?.link) links[key] = extra.link;
    return links;
  }
  // A template chosen with "Use this template" / "Save as template" waits here
  // until Save (Discard drops it), keyed "characterId|animationKey".
  const pendingClipLinks = new Map();
  const clipLinkFor = (character, slot) => pendingClipLinks.get(`${character.id}|${slot}`)
    || AnimationTemplates?.linkFor(character, slot, savedClipLinks(character.id)) || null;
  function writeClipLink(characterId, key, link) {
    updateSavedAnimations(characterId, ({links, extras}) => {
      if (extras[key]) extras[key] = {...extras[key], link:clone(link)};
      else links[key] = clone(link);
    });
  }
  // Set when the author answers "Edit template / Make unique" for an edit of a
  // linked clip (anim-lab-animation-templates.js); per character and slot.
  const clipEditChoices = new Map();
  let clipEditListener = null;
  const clipChoiceKey = () => `${selection.characterId}|${selection.clip}`;
  let conversionPreview = null;

  const GAMEPLAY_BASE_CHARACTER_SCALE = 2.31;
  function quadrupedSavedSetupScale() {
    return clamp(Number(setupMap?.[ORIGINAL_QUADRUPED_ID]?.scale) || 1, SETUP_SCALE_MIN, SETUP_SCALE_MAX);
  }
  function quadrupedLocalStride(clipName) {
    const strideWorld = clipName === 'run' ? Number(QuadrupedRig.RUN_STRIDE_WORLD) || 0
      : clipName === 'walk' ? Number(QuadrupedRig.WALK_STRIDE_WORLD) || 0
      : 0;
    return strideWorld / Math.max(.001, GAMEPLAY_BASE_CHARACTER_SCALE * quadrupedSavedSetupScale());
  }
  function hermiteValue(v0,v1,v2,v3,x0,x1,x2,x3,t){
    const span=Math.max(.0001,x2-x1);
    const m1=(v2-v0)/Math.max(.0001,x2-x0);
    const m2=(v3-v1)/Math.max(.0001,x3-x1);
    const t2=t*t,t3=t2*t;
    return (2*t3-3*t2+1)*v1 + (t3-2*t2+t)*span*m1 + (-2*t3+3*t2)*v2 + (t3-t2)*span*m2;
  }

  function smoothSparsePose(adapter, keys, before, after, beforeFrame, afterFrame, t, frame){
    const n=keys.length, bi=keys.indexOf(before), ai=keys.indexOf(after);
    if(n<3 || bi<0 || ai<0) return null;
    const prev=keys[(bi-1+n)%n], next=keys[(ai+1)%n];
    const back=((before.frame-prev.frame)%16+16)%16 || 16;
    const forward=((next.frame-after.frame)%16+16)%16 || 16;
    const prevFrame=beforeFrame-back, nextFrame=afterFrame+forward;
    const p0=adapter.normalise(prev.pose,prev.frame),p1=adapter.normalise(before.pose,before.frame),p2=adapter.normalise(after.pose,after.frame),p3=adapter.normalise(next.pose,next.frame);
    const linear=adapter.rig.interpolatePose(p1,p2,t,`${before.name} → ${after.name}`,Number(p2.travel)||0);
    const out={...linear};
    for(const key of Object.keys(p1)){
      if(key==='travel' || key.endsWith('IkWeight')) continue;
      const rawVals=[p0[key],p1[key],p2[key],p3[key]];
      if(!rawVals.every(value=>typeof value==='number' && Number.isFinite(value))) continue;
      const vals=rawVals;
      out[key]=hermiteValue(vals[0],vals[1],vals[2],vals[3],prevFrame,beforeFrame,afterFrame,nextFrame,t);
      if(key.endsWith('IkY')) out[key]=Math.max(-.0001,out[key]);
    }
    return adapter.normalise(out,frame);
  }

  function evaluateSparsePose(clipData, frame, family, options = {}) {
    if (family === 'quadruped' && typeof QuadrupedRig.evaluateSparsePose === 'function') return QuadrupedRig.evaluateSparsePose(clipData,frame);
    const adapter = adapters[family];
    const keys = [...(clipData?.keys || [])].sort((a,b)=>a.frame-b.frame);
    if (!keys.length) return adapter.defaultPose(clipData?.clip || 'walk', clamp(Math.round(frame),0,15));
    // Per-control keys or smooth tweening: the sampler the game uses too.
    // The exact (fractional) position: playback samples between frames.
    if (family === 'biped' && BipedRig.usesChannelSampling?.(clipData)) {
      const f = (((Number(frame) || 0) % 16) + 16) % 16;
      const pose = BipedRig.sampleSparse(clipData, f / 16);
      if (pose) return pose;
    }
    const f = ((Number(frame) % 16) + 16) % 16;
    const exact = keys.find(k => k.frame === f);
    if (exact) {
      let pose = adapter.normalise(exact.pose, f);
      pose.name = exact.name;
      return adapter.normalise(pose,f);
    }
    let before = null, after = null, beforeFrame = -Infinity, afterFrame = Infinity;
    for (const key of keys) {
      if (key.frame < f && key.frame > beforeFrame) { before = key; beforeFrame = key.frame; }
      if (key.frame > f && key.frame < afterFrame) { after = key; afterFrame = key.frame; }
    }
    let wraps = false;
    if (!before) { before = keys[keys.length - 1]; beforeFrame = before.frame - 16; }
    if (!after) { after = keys[0]; afterFrame = after.frame + 16; wraps = true; }
    const span = Math.max(.0001, afterFrame - beforeFrame);
    const t = clamp((f - beforeFrame) / span, 0, 1);
    const a = adapter.normalise(before.pose, before.frame);
    const b = adapter.normalise(after.pose, after.frame);
    const crossesSeam = wraps || beforeFrame < 0 || afterFrame >= 16;
    const travelB = crossesSeam ? (Number(b.travel) || 0) + 1 : Number(b.travel);
    const name = `${before.name} → ${after.name}`;
    let pose = clipData?.interpolation === 'smooth'
      ? smoothSparsePose(adapter,keys,before,after,beforeFrame,afterFrame,t,f)
      : null;
    if(!pose) pose = adapter.rig.interpolatePose(a,b,t,name,travelB);
    // Travel is phase bookkeeping and must remain monotonic even when visual
    // channels use smooth cubic tangents.
    pose.travel = a.travel + (travelB-a.travel)*t;
    pose.name = name;
    return adapter.normalise(pose,f);
  }

  function compileSparseClip(clipData, family) {
    return Array.from({length:16},(_,frame)=>evaluateSparsePose(clipData,frame,family));
  }

  function syncCompiledClip(family, clipName) {
    banks[family][clipName] = compileSparseClip(sparseBanks[family][clipName], family);
  }
  for (const family of ['biped','quadruped']) for (const clipName of clipNamesForFamily(family)) syncCompiledClip(family,clipName);

  function saveSparseBanks() {
    localStorage.setItem(SPARSE_CLIPS_KEY, JSON.stringify({schema:SPARSE_SCHEMA, sampleCount:16, quadrupedBaselineId:QuadrupedRig.AUTHORING_BASELINE_ID || null, families:sparseBanks}));
  }

  function ensureLegacyBackup(family, clipName) {
    try {
      const backup = JSON.parse(localStorage.getItem(LEGACY_BACKUP_KEY) || 'null') || {schema:'animlab.legacy-sampled-backup.v1',families:{biped:{},quadruped:{}}};
      backup.families ||= {biped:{},quadruped:{}};
      backup.families[family] ||= {};
      if (!Array.isArray(backup.families[family][clipName])) {
        backup.families[family][clipName] = clone(legacySamplesAtOpen[family][clipName]);
        localStorage.setItem(LEGACY_BACKUP_KEY, JSON.stringify(backup));
      }
    } catch (err) {
      console.warn('[Anim Lab] Could not write legacy sampled backup.', err);
    }
  }

  const atlases = new Map();
  const quadrupedShapeReference = new Image();
  quadrupedShapeReference.onload = () => draw();
  quadrupedShapeReference.onerror = () => console.error('[Anim Lab] Quadruped shape reference failed to load.');
  quadrupedShapeReference.src = (window.SideScrollAssetPath || (url => url))('quadruped-reference.png?v=1.0.163');
  const view = { zoom:1, panX:0, panY:0 };
  // near / far: show each side's limbs (view only, not saved; both on at load).
  // gpu: draw meshes with WebGL (Display → GPU mesh; saved with Display).
  const overlays = { art:true, bones:true, planes:false, collider:false, ground:false, reference:false, near:true, far:true, gpu:true, path:false, centre:true };
  const pointers = new Map();
  const listeners = new Set();
  const sessionParticipants = new Map();
  let selectedMarkers = [];
  let underlayDraw = null;
  const underlayRenderers = new Map();
  let pluginDraw = null;
  const pluginRenderers = new Map();
  let pathCache = null;
  const artRenderers = new Map();
  let gesture = null;
  let pendingNavigation = null;
  let playing = false;
  let artOpacity = 1;
  let playPhase = 0;
  let lastAnimTime = performance.now();
  let history = [];
  let future = [];
  let playReturnMode = 'animate';
  let playOverlaySnapshot = null;
  let playFrameProvider = null;
  let heldItemDrawer = null;
  let propItemsProvider = null; // anim-lab-props.js: fn(args) → [{layer, draw()}]
  let setupPoseProvider = null; // anim-lab-props.js: the pose shown in the Props stage
  let lastPlayFrame = null;
  let lastRenderedView = null;
  let interactionSnapshot = null;
  let gestureRenderQueued = false;

  function loadEditorSelection() {
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem(EDITOR_SELECTION_KEY) || 'null'); } catch (_) {}
    // Opens on the Default player (Settings → Roles), unless this browser session
    // was already working on a character (sessionStorage), which it keeps.
    const fallback = [Registry?.defaultPlayer(), ...CHARACTERS.map(c => c.id)].find(id => id && characterVisible(id)) || 'char-1';
    if (saved?.characterId) saved.characterId = window.SideScrollMigrations?.characterId(saved.characterId) ?? saved.characterId;
    const charId = characterVisible(saved?.characterId) ? saved.characterId : fallback;
    return {
      characterId:charId,
      clip:['idle','walk','run','jump'].includes(saved?.clip) ? saved.clip : 'walk',
      mode:saved?.mode === 'setup' ? 'setup' : saved?.mode === 'play' ? 'play' : 'animate',
      setupTool:['rig','art','skin','atlas','props','body3d'].includes(saved?.setupTool) ? saved.setupTool : 'rig',
      frame:Number.isInteger(saved?.frame) ? clamp(saved.frame,0,15) : 0
    };
  }

  const selection = loadEditorSelection();
  if (!clipExists(selection.characterId, selection.clip)) selection.clip = 'walk';
  if (selection.mode === 'play' && !characterProfile(characterById(selection.characterId).family)?.quickPlay) selection.mode = 'animate';
  if (['art','skin'].includes(selection.setupTool) && !artLayoutDescriptor(adapters[characterById(selection.characterId).family])) selection.setupTool = 'rig';
  if (selection.setupTool === 'props' && !propsStageFits(characterById(selection.characterId).family)) selection.setupTool = 'rig';
  if (selection.setupTool === 'body3d' && !body3dFits(characterById(selection.characterId).family)) selection.setupTool = 'rig';
  let setupDraft = defaultSetupFor(selection.characterId);
  let checkpoint = null;

  function currentCharacter() { return characterById(selection.characterId); }
  function currentAdapter() { return adapters[currentCharacter().family]; }

  function defaultStaticReference(family = currentCharacter().family) {
    return {
      source: family === 'quadruped' ? 'quadruped-shape' : 'char-1',
      opacity: family === 'quadruped' ? 0.38 : 0.24,
      scale: 1,
      offsetX: 0,
      offsetY: 0
    };
  }

  function loadStaticReferenceMap() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STATIC_REFERENCE_KEY) || 'null');
      return parsed?.contexts && typeof parsed.contexts === 'object' ? parsed.contexts : {};
    } catch (_) { return {}; }
  }
  let staticReferenceMap = loadStaticReferenceMap();

  function normaliseStaticReference(value, family = currentCharacter().family) {
    const base = defaultStaticReference(family);
    const raw = value && typeof value === 'object' ? value : {};
    const allowed = ['char-1','char-2','quadruped-shape'];
    return {
      source: allowed.includes(raw.source) ? raw.source : base.source,
      opacity: clamp(Number(raw.opacity) || base.opacity, 0.05, 1),
      scale: clamp(Number(raw.scale) || base.scale, 0.35, 2.5),
      offsetX: clamp(Number(raw.offsetX) || 0, -1.5, 1.5),
      offsetY: clamp(Number(raw.offsetY) || 0, -0.75, 1)
    };
  }

  function currentStaticReference() {
    const character = currentCharacter();
    // Existing v1 reference preferences were per family (quadruped/biped). Use them
    // as a read-only fallback until this particular character is adjusted;
    // independent character alignments never overwrite the old keys.
    const key = `character:${character.id}`;
    const saved = Object.prototype.hasOwnProperty.call(staticReferenceMap,key)
      ? staticReferenceMap[key] : staticReferenceMap[character.family];
    return normaliseStaticReference(saved, character.family);
  }

  function setStaticReference(patch = {}) {
    const character = currentCharacter();
    const next = normaliseStaticReference({...currentStaticReference(), ...patch}, character.family);
    staticReferenceMap[`character:${character.id}`] = next;
    try { localStorage.setItem(STATIC_REFERENCE_KEY, JSON.stringify({schema:'animlab.static-reference.v1',contexts:staticReferenceMap})); } catch (_) {}
    draw(); updateUi(); notify();
    return clone(next);
  }
  function currentBank() { return customSampleBanks[selection.characterId] || banks[currentCharacter().family]; }
  function currentFrames() { return currentBank()[selection.clip]; }
  function currentSparseClip() { return customSparseBanks[selection.characterId]?.[selection.clip] || sparseBanks[currentCharacter().family][selection.clip]; }
  function previewApplies() { return !!conversionPreview && conversionPreview.family === currentCharacter().family && conversionPreview.clip === selection.clip; }
  function displayFrames() { return previewApplies() ? conversionPreview.frames : currentFrames(); }
  function displaySparseClip() { return previewApplies() ? conversionPreview.candidate : currentSparseClip(); }
  function currentPose() {
    if(playing && selection.mode==='animate') return evaluateSparsePose(displaySparseClip(),playPhase*16,currentCharacter().family);
    return displayFrames()[selection.frame];
  }

  function setCurrentSparseClip(value) {
    const family = currentCharacter().family;
    if(customSparseBanks[selection.characterId]){
      customSparseBanks[selection.characterId][selection.clip]=normaliseSparseClip(value,family,selection.clip,currentFrames());
      customSampleBanks[selection.characterId][selection.clip]=compileSparseClip(customSparseBanks[selection.characterId][selection.clip],family);
    }else{
      sparseBanks[family][selection.clip] = normaliseSparseClip(value,family,selection.clip,currentFrames());
      syncCompiledClip(family,selection.clip);
    }
  }

  function upsertCurrentKey(frame, pose, preferredName = null) {
    const clipData = clone(currentSparseClip());
    const index = clipData.keys.findIndex(k => k.frame === frame);
    const existing = index >= 0 ? clipData.keys[index] : null;
    const key = {
      frame,
      name:String(preferredName || existing?.name || `Key ${frame + 1}`).slice(0,48),
      pose:currentAdapter().normalise(pose,frame)
    };
    // Biped: a new key sets only the controls that changed; an existing
    // per-control key adds them. A key that sets everything stays that way.
    if (currentCharacter().family === 'biped' && BipedRig.KEY_CHANNELS) {
      const before = evaluateSparsePose(clipData, frame, 'biped', {resolveContacts:false});
      const changed = BipedRig.KEY_CHANNELS.filter(c => Math.abs((Number(key.pose[c])||0) - (Number(before[c])||0)) > 1e-9);
      if (existing && Array.isArray(existing.channels)) key.channels = BipedRig.KEY_CHANNELS.filter(c => existing.channels.includes(c) || changed.includes(c));
      else if (!existing && changed.length) key.channels = changed;
    }
    if (index >= 0) clipData.keys[index] = key;
    else clipData.keys.push(key);
    clipData.keys.sort((a,b)=>a.frame-b.frame);
    clipData.source = 'sparse-authored';
    setCurrentSparseClip(clipData);
  }

  // ---- All keys (offset) -------------------------------------------------------
  // While on, an edit to the current key's pose (handle drag, slider, number) is
  // also added to every other key of the animation: each number that changed
  // moves by the same amount on every key (as offsetting a whole track in a 3D
  // package). One Undo step. Session only; off on load.
  let offsetAllKeys = false;
  function poseDeltas(before, after, path = [], out = []) {
    if (typeof after === 'number' && typeof before === 'number') {
      const d = after - before;
      if (Number.isFinite(d) && Math.abs(d) > 1e-9) out.push([path, d]);
    } else if (after && before && typeof after === 'object' && typeof before === 'object') {
      for (const k of Object.keys(after)) if (k in before) poseDeltas(before[k], after[k], [...path, k], out);
    }
    return out;
  }
  function offsetOtherKeys(beforePose, frame) {
    if (!offsetAllKeys) return 0;
    const family = currentCharacter().family;
    const clipData = clone(currentSparseClip());
    const afterPose = evaluateSparsePose(clipData, frame, family, {resolveContacts:false});
    const deltas = poseDeltas(beforePose, afterPose);
    if (!deltas.length) return 0;
    let moved = 0;
    for (const key of clipData.keys) {
      if (key.frame === frame || !key.pose) continue;
      for (const [path, d] of deltas) {
        let o = key.pose;
        for (let i = 0; i < path.length - 1 && o; i++) o = o[path[i]];
        const leaf = path[path.length - 1];
        if (o && typeof o[leaf] === 'number') o[leaf] += d;
      }
      moved += 1;
    }
    if (!moved) return 0;
    clipData.source = 'sparse-authored';
    setCurrentSparseClip(clipData);
    return moved;
  }
  function setOffsetAllKeys(on) {
    offsetAllKeys = !!on;
    hint.textContent = offsetAllKeys
      ? 'All keys is on: what you move on this key moves every key by the same amount.'
      : 'All keys is off: edits change this key only.';
    updateUi(); notify();
  }

  function snapshotContext() {
    return {
      characterId:selection.characterId,
      family:currentCharacter().family,
      clip:selection.clip,
      mode:selection.mode,
      sparseClip:clone(currentSparseClip()),
      clipFrames:clone(currentFrames()),
      setup:clone(setupDraft)
    };
  }

  function resetCheckpoint() {
    checkpoint = snapshotContext();
    history = [];
    future = [];
    updateUi();
  }

  function currentRelevantValue(scope = selection.mode === 'setup' ? 'setup' : 'clip') {
    if (scope === 'setup') return clone(setupDraft);
    if (scope === 'sparseClip' || scope === 'clip') return clone(currentSparseClip());
    return clone(currentPose());
  }

  function isDirty() {
    let ownDirty = false;
    if (checkpoint) ownDirty = selection.mode === 'setup'
      ? !same(setupDraft, checkpoint.setup)
      : selection.mode === 'play'
        ? (!same(setupDraft, checkpoint.setup) || !same(currentSparseClip(), checkpoint.sparseClip))
        : !same(currentSparseClip(), checkpoint.sparseClip);
    if (ownDirty) return true;
    for (const participant of sessionParticipants.values()) {
      try { if (participant?.isDirty?.()) return true; }
      catch (err) { console.error('[Anim Lab] Session participant dirty check failed.', err); }
    }
    return false;
  }

  function saveEditorSelection() {
    try { sessionStorage.setItem(EDITOR_SELECTION_KEY, JSON.stringify(selection)); } catch (_) {}
  }

  function normaliseCurrentFrame(pose) {
    return currentAdapter().normalise(pose, selection.frame);
  }

  function setScopeValue(scope, value, frameIndex = selection.frame) {
    if (scope === 'setup') {
      const adapter = currentAdapter();
      setupDraft = { scale:clamp(Number(value.scale)||1,SETUP_SCALE_MIN,SETUP_SCALE_MAX), collider:adapter.normaliseCollider(value.collider) };
      const defaults=characterProfile()?.defaultSpeeds || {walk:1.15,run:2.85};
      setupDraft.walkSpeed = clamp(Number(value.walkSpeed) || defaults.walk, MOVE_WALK_SPEED_MIN, MOVE_WALK_SPEED_MAX);
      setupDraft.runSpeed = clamp(Math.max(Number(value.runSpeed) || defaults.run, setupDraft.walkSpeed + .20), MOVE_RUN_SPEED_MIN, MOVE_RUN_SPEED_MAX);
      setupDraft.jumpHeight = clamp(Number(value.jumpHeight) || DEFAULT_JUMP_HEIGHT, JUMP_HEIGHT_MIN, JUMP_HEIGHT_MAX);
      setupDraft.heldItemLayer = normaliseHeldItemLayer(value.heldItemLayer);
      setupDraft.walkStartInStep = !!value.walkStartInStep;
      setupDraft.walkStopInStep = !!value.walkStopInStep;
      setupDraft.walkStride = cleanStride(value.walkStride);
      setupDraft.runStride = cleanStride(value.runStride);
      setupDraft.holds = PropsLib ? PropsLib.normaliseHolds(value.holds) : {};
      setupDraft.body3d = body3dFits(currentCharacter().family) && value.body3d ? Shapes3D.clean(value.body3d) : null;
      if (adapter.normaliseRestRig) setupDraft.rig = adapter.normaliseRestRig(value.rig);
      if (artLayoutDescriptor(adapter)) setupDraft.artLayout = normaliseArtLayout(adapter,value.artLayout);
      if (supportsRestBinding(adapter)) setupDraft.skinTuning = normaliseSkinTuning(value.skinTuning);
      if (supportsRestBinding(adapter) && setupDraft.rig) {
        setupDraft.artRestRig = adapter.normaliseRestRig(value.artRestRig || setupDraft.rig);
        setupDraft.skinBindRig = adapter.normaliseRestRig(value.skinBindRig || setupDraft.rig);
      }
      if (validRigLink(value.rigTemplate)) setupDraft.rigTemplate = clone(value.rigTemplate);
      // Read-only: the original parts' meshes recorded at the last Save.
      if (value.legacyAtlasSource?.schema === 'animlab.legacy-atlas-sources.v1') setupDraft.legacyAtlasSource = clone(value.legacyAtlasSource);
      return;
    }
    if (scope === 'sparseClip' || scope === 'clip') {
      setCurrentSparseClip(value);
      return;
    }
    const index = clamp(Math.round(Number(frameIndex) || 0), 0, 15);
    upsertCurrentKey(index, value);
  }

  function pushHistory(scope, before, after, label, frameIndex = selection.frame) {
    if (same(before, after)) return;
    history.push({scope, before:clone(before), after:clone(after), label:label || 'Edit', frame:frameIndex});
    if (history.length > 80) history.shift();
    future = [];
    updateUi();
  }

  function beginTransaction(scope, label) {
    const resolved = scope === 'setup' ? 'setup' : 'pose';
    if (resolved === 'pose' && previewApplies()) {
      hint.textContent = 'Exit or adopt the conversion preview before editing a pose.';
      return null;
    }
    if (resolved === 'setup') return {scope:'setup', label:label || 'Edit', before:clone(setupDraft), frame:selection.frame};
    const existing = currentSparseClip().keys.find(k=>k.frame===selection.frame);
    return {
      scope:'pose',
      label:label || 'Edit',
      before:clone(evaluateSparsePose(currentSparseClip(),selection.frame,currentCharacter().family,{resolveContacts:false})),
      beforeClip:clone(currentSparseClip()),
      keyName:existing?.name || `Key ${selection.frame + 1}`,
      frame:selection.frame
    };
  }

  // Anim Lab authoring has a lightweight, non-destructive pose-preview path.
  // The normal transaction path recompiles a sparse clip, compares the saved
  // character, updates DOM and notifies every Lab on *each* pointermove. With
  // authored Atlas/Skin arrays this was vastly slower than clip playback.
  // Only the final pose is committed to the sparse track and Undo history.
  let interactivePose = null;
  let interactivePoseFrame = -1;
  function previewPoseDrag(tx, updater) {
    if(!tx || tx.scope!=='pose' || selection.mode!=='animate' || tx.frame!==selection.frame) return null;
    const next=clone(tx.before);
    if(typeof updater==='function')updater(next);
    else if(updater)Object.assign(next,clone(updater));
    interactivePose=currentAdapter().normalise(next,tx.frame);
    interactivePoseFrame=tx.frame;
    // No sparse-clip compilation, save-status scan, full UI update or cloned
    // subscriber snapshots while the finger is moving.
    draw(false,true);
    return interactivePose;
  }
  function commitPoseDrag(tx) {
    if(!tx || tx.scope!=='pose')return false;
    const finalPose=interactivePose && interactivePoseFrame===tx.frame ? clone(interactivePose) : null;
    interactivePose=null;interactivePoseFrame=-1;
    if(finalPose){
      // The track has not been changed during the drag: compile it once.
      upsertCurrentKey(tx.frame,finalPose,tx.keyName);
      const moved = offsetOtherKeys(tx.before, tx.frame);
      pushHistory('sparseClip',tx.beforeClip,clone(currentSparseClip()),moved ? `${tx.label} (all keys)` : tx.label,tx.frame);
      notifyClipEdit(tx.beforeClip);
    }
    draw();notify();
    return !!finalPose;
  }
  function cancelPoseDrag(tx) {
    if(!tx || tx.scope!=='pose')return false;
    // No authored data was touched, so cancel must not recompile the clip.
    interactivePose=null;interactivePoseFrame=-1;
    draw();notify();
    return true;
  }

  function previewTransaction(tx, updater) {
    if (!tx) return;
    if (tx.scope === 'setup') {
      const next = clone(tx.before);
      if (typeof updater === 'function') updater(next);
      else if (updater) Object.assign(next, clone(updater));
      setScopeValue('setup',next,tx.frame);
    } else {
      setCurrentSparseClip(clone(tx.beforeClip));
      const next = clone(tx.before);
      if (typeof updater === 'function') updater(next);
      else if (updater) Object.assign(next, clone(updater));
      upsertCurrentKey(tx.frame,next,tx.keyName);
    }
    draw(); updateUi(); notify();
  }

  function commitTransaction(tx) {
    if (!tx) return;
    if (tx.scope === 'setup') {
      pushHistory('setup',tx.before,clone(setupDraft),tx.label,tx.frame);
      if (rigEditListener && !same(tx.before.rig, setupDraft.rig)) {
        try { rigEditListener(tx.label); } catch (err) { console.error('[Anim Lab] Rig edit listener failed.', err); }
      }
    } else {
      const moved = offsetOtherKeys(tx.before, tx.frame);
      pushHistory('sparseClip',tx.beforeClip,clone(currentSparseClip()),moved ? `${tx.label} (all keys)` : tx.label,tx.frame);
      notifyClipEdit(tx.beforeClip);
    }
    draw(); notify();
  }

  function cancelTransaction(tx) {
    if (!tx) return;
    if (tx.scope === 'setup') setScopeValue('setup',tx.before,tx.frame);
    else setCurrentSparseClip(clone(tx.beforeClip));
    draw(); updateUi(); notify();
  }

  function edit(scope, label, updater) {
    const tx = beginTransaction(scope,label);
    if (!tx) return false;
    previewTransaction(tx, updater);
    commitTransaction(tx);
    return true;
  }

  function notifyClipEdit(before) {
    if (!clipEditListener || same(before, currentSparseClip())) return;
    try { clipEditListener(); } catch (err) { console.error('[Anim Lab] Clip edit listener failed.', err); }
  }

  function editSparseClip(label, updater) {
    if (previewApplies()) {
      hint.textContent = 'Exit or adopt the conversion preview before editing the key track.';
      return false;
    }
    const before = clone(currentSparseClip());
    const next = clone(before);
    if (typeof updater === 'function') updater(next);
    else if (updater) Object.assign(next,clone(updater));
    setCurrentSparseClip(next);
    const after = clone(currentSparseClip());
    pushHistory('sparseClip',before,after,label || 'Edit key track',selection.frame);
    notifyClipEdit(before);
    playing = false;
    draw(); updateUi(); notify();
    return !same(before,after);
  }

  function undo() {
    if (selection.mode === 'setup' && selection.setupTool === 'atlas' && sessionParticipants.get('atlas')?.undo?.()) { draw(); updateUi(); notify(); return; }
    const entry = history.pop();
    if (!entry) return;
    conversionPreview = null;
    const current = entry.scope === 'setup' ? clone(setupDraft) : clone(currentSparseClip());
    setScopeValue(entry.scope, entry.before, entry.frame);
    future.push({...entry, after:current});
    playing = false;
    draw(); updateUi(); notify();
  }

  function redo() {
    if (selection.mode === 'setup' && selection.setupTool === 'atlas' && sessionParticipants.get('atlas')?.redo?.()) { draw(); updateUi(); notify(); return; }
    const entry = future.pop();
    if (!entry) return;
    conversionPreview = null;
    const current = entry.scope === 'setup' ? clone(setupDraft) : clone(currentSparseClip());
    setScopeValue(entry.scope, entry.after, entry.frame);
    history.push({...entry, before:current});
    playing = false;
    draw(); updateUi(); notify();
  }

  // v1.1.25: Legacy Parts entries use the bundled quadruped deform-atlas PNG, but
  // their calculated mesh coordinates depend on the *authoring* rest rig.
  // Snapshot those coordinates on Save, so the game can render them without
  // having to run Character Lab's editor-only mesh generator. Image pixels
  // remain in the shipped bundle and are never duplicated into localStorage.
  function captureLegacyAtlasSource(assembly) {
    const needed=[...new Set((assembly?.enabled ? assembly.instances||[] : [])
      .map(p=>String(p.meshId||''))
      .filter(id=>id.startsWith('atlas-builtin-'))
      .map(id=>id.slice('atlas-builtin-'.length)))];
    if(!needed.length)return null;
    const snapshot=window.AnimLabLegacyAtlas?.getSnapshot?.();
    if(!snapshot?.image?.naturalWidth || !Array.isArray(snapshot.meshes))
      throw Error('The original parts atlas is still loading. Return to Parts, then Save again.');
    const meshes=needed.map(id=>snapshot.meshes.find(mesh=>mesh.id===id));
    if(meshes.some(m=>!m?.vertices?.length||!m?.triangles?.length))
      throw Error('One or more original Parts meshes could not be rebuilt. Open Parts and check the mesh sources.');
    return {schema:'animlab.legacy-atlas-sources.v1',
      file:'quadruped-deform-atlas-v2.png',width:snapshot.width,height:snapshot.height,
      meshes:clone(meshes.map(m=>({id:m.id,name:m.name,vertices:m.vertices,triangles:m.triangles})))};
  }

  function saveCurrent() {
    try {
      const character = currentCharacter();
      const adapter = currentAdapter();
      const saveSetup = selection.mode === 'play' || (selection.mode === 'setup' && !same(setupDraft, checkpoint?.setup));
      const saveClip = selection.mode === 'animate' || selection.mode === 'play';
      // Every character drawn as a Mesh from original parts records their mesh
      // sources, original characters included (C1c), so the game can draw it.
      const legacySource=saveSetup
        ? captureLegacyAtlasSource(setupDraft.artLayout?.assembly) : undefined;
      if (saveSetup) {
        // A changed rig must never be saved with stale inverse bind joints.
        // Manual Rebind remains available (with Undo), but Save can now offer
        // an explicit, one-step Rebind + Save instead of failing with an error.
        // Not drawn as a Mesh: nothing is bound to the skin rest reference yet,
        // so it simply follows the rig.
        if (supportsRestBinding(adapter) && setupDraft.rig && !setupDraft.artLayout?.assembly?.enabled)
          setupDraft.skinBindRig = adapter.normaliseRestRig(setupDraft.rig);
        if (supportsRestBinding(adapter) && setupDraft.rig && setupDraft.skinBindRig &&
            !same(adapter.normaliseRestRig(setupDraft.rig),adapter.normaliseRestRig(setupDraft.skinBindRig))) {
          const accepted = typeof window.confirm === 'function' && window.confirm(
            'The rig has changed since skin binding. Rebind the skin to this rig and Save?\n\nThis updates the skin rest reference, not the artwork or animation keys.\n\nCancel keeps your working changes unsaved.');
          if (!accepted) { hint.textContent='Save cancelled · Rig edits still in working copy'; return false; }
          edit('setup','Rebind rig on Save',setup=>{
            setup.skinBindRig=adapter.normaliseRestRig(setup.rig);
            return setup;
          });
        }
        // A linked rig edited with "Edit template" updates the template itself;
        // other characters linked to it are offered the update when opened.
        const link = rigLink();
        const linkedTemplate = link && RigTemplates.get(link.id);
        if (rigEditChoice === 'template' && link?.mode === 'instance' && adapter.loadRestRig && setupDraft.rig
            && !same(adapter.normaliseRestRig(setupDraft.rig), adapter.normaliseRestRig(linkedTemplate?.restRig))) {
          const revision = RigTemplates.update(link.id, adapter.normaliseRestRig(setupDraft.rig));
          if (revision) setupDraft.rigTemplate = {id:link.id, mode:'instance', revision};
        }
        const custom=libraryEntry(character.id);
        // Library members must never overwrite the built-in game's collider
        // or quadruped rest rig. Validate their drafts using the same adapter only.
        setupDraft.collider = custom ? adapter.normaliseCollider(setupDraft.collider) : adapter.saveCollider(setupDraft.collider);
        if (adapter.saveRestRig && setupDraft.rig)
          setupDraft.rig = custom ? adapter.normaliseRestRig(setupDraft.rig) : adapter.saveRestRig(setupDraft.rig);
        const defaults=characterProfile(character.family)?.defaultSpeeds || {walk:1.15,run:2.85};
        const storedSetup={scale:setupDraft.scale};
        storedSetup.walkSpeed=clamp(Number(setupDraft.walkSpeed)||defaults.walk,MOVE_WALK_SPEED_MIN,MOVE_WALK_SPEED_MAX);
        storedSetup.runSpeed=clamp(Math.max(Number(setupDraft.runSpeed)||defaults.run,storedSetup.walkSpeed+.20),MOVE_RUN_SPEED_MIN,MOVE_RUN_SPEED_MAX);
        storedSetup.jumpHeight=clamp(Number(setupDraft.jumpHeight)||DEFAULT_JUMP_HEIGHT,JUMP_HEIGHT_MIN,JUMP_HEIGHT_MAX);
        // Only stored when changed, so characters that never set it stay as published.
        if (normaliseHeldItemLayer(setupDraft.heldItemLayer) !== 'auto') storedSetup.heldItemLayer=normaliseHeldItemLayer(setupDraft.heldItemLayer);
        if (setupDraft.walkStartInStep) storedSetup.walkStartInStep=true;
        if (setupDraft.walkStopInStep) storedSetup.walkStopInStep=true;
        if (cleanStride(setupDraft.walkStride)) storedSetup.walkStride=cleanStride(setupDraft.walkStride);
        if (cleanStride(setupDraft.runStride)) storedSetup.runStride=cleanStride(setupDraft.runStride);
        const holds = PropsLib ? PropsLib.normaliseHolds(setupDraft.holds) : {};
        if (Object.keys(holds).length) storedSetup.holds = holds;
        if (body3dFits(character.family) && setupDraft.body3d) storedSetup.body3d = Shapes3D.clean(setupDraft.body3d);
        if (character.family === 'quadruped') storedSetup.baselineId=QuadrupedRig.AUTHORING_BASELINE_ID || null;
        if (artLayoutDescriptor(adapter)) storedSetup.artLayout=normaliseArtLayout(adapter,setupDraft.artLayout);
        if (validRigLink(setupDraft.rigTemplate)) storedSetup.rigTemplate=clone(setupDraft.rigTemplate);
        if (adapter.rigInSetup && setupDraft.rig) storedSetup.rig=adapter.normaliseRestRig(setupDraft.rig);
        if (supportsRestBinding(adapter)) {
          storedSetup.skinTuning=normaliseSkinTuning(setupDraft.skinTuning);
          storedSetup.artRestRig=adapter.normaliseRestRig(setupDraft.artRestRig || setupDraft.rig);
          storedSetup.skinBindRig=adapter.normaliseRestRig(setupDraft.skinBindRig || setupDraft.rig);
        }
        if(custom){
          // Commit with the clip library in one document so no custom edit
          // spills into the existing per-family runtime banks.
          const updated=libraryEntries.map(item=>item.id===character.id
            ? {...item,setup:clone({...storedSetup,collider:setupDraft.collider,rig:setupDraft.rig}),
              legacyAtlasSource:legacySource,updatedAt:new Date().toISOString()}
            : item);
          storeLibrary(updated);
        }else{
          setupMap[character.id]=legacySource?{...storedSetup,legacyAtlasSource:legacySource}:storedSetup;
          localStorage.setItem(SETUP_KEY, JSON.stringify(setupMap));
          if (character.family === 'quadruped') for (const clipName of QUADRUPED_CLIP_NAMES) syncCompiledClip('quadruped',clipName);
        }
      }
      if (saveClip) {
        conversionPreview = null;
        const extra=extraOf(character.id,selection.clip);
        if(extra){
          updateSavedAnimations(character.id,({extras})=>{
            extras[extra.key]={name:extra.name,basedOn:extra.basedOn,clip:clone(customSparseBanks[character.id][extra.key]),
              ...(extras[extra.key]?.link?{link:extras[extra.key].link}:{})};
          });
        }else if(libraryEntry(character.id)){
          const slots=Object.fromEntries(clipNamesForFamily(character.family).map(slot=>[slot,clone(customSparseBanks[character.id][slot])]));
          const updated=libraryEntries.map(item=>item.id===character.id
            ? {...item,sparseClips:slots,updatedAt:new Date().toISOString()}
            : item);
          storeLibrary(updated);
        }else{
          const store = loadCharacterClips();
          const record = store.characters[character.id] ||= {};
          record.sparseClips = {...(record.sparseClips || {}), [selection.clip]:clone(customSparseBanks[character.id][selection.clip])};
          storeCharacterClips(store);
        }
        saveClipTemplate(character, selection.clip);
      }
      for (const participant of sessionParticipants.values()) {
        if (!participant?.save) continue;
        const result = participant.save();
        if (result === false) throw new Error('A Character Lab extension could not save its working data.');
      }
      resetCheckpoint();
      rigEditChoice = null;
      hint.textContent = 'Saved · working copy checkpoint updated';
      draw(); notify();
      return true;
    } catch (err) {
      console.error('[Anim Lab] Save failed.', err);
      alert(`Character Lab could not save: ${err.message}`);
      return false;
    }
  }

  function discardCurrent() {
    if (!checkpoint) return;
    conversionPreview = null;
    if (selection.mode === 'setup') setupDraft = clone(checkpoint.setup);
    else if (selection.mode === 'play') { setupDraft = clone(checkpoint.setup); setCurrentSparseClip(clone(checkpoint.sparseClip)); }
    else setCurrentSparseClip(clone(checkpoint.sparseClip));
    for (const participant of sessionParticipants.values()) {
      try { participant?.discard?.(); }
      catch (err) { console.error('[Anim Lab] Session participant discard failed.', err); }
    }
    history = []; future = [];
    playing = false;
    rigEditChoice = null;
    clipEditChoices.clear();
    pendingClipLinks.clear();
    hint.textContent = 'Discarded · checkpoint restored';
    draw(); updateUi(); notify();
  }

  function guardNavigation(action) {
    if (!isDirty()) { action(); return 'opened'; }
    pendingNavigation = action;
    guard.hidden = false;
    // The modal must be keyboard/touch discoverable, not a silent no-op in
    // the Load panel. Do not change selection until Save/Discard succeeds.
    guardCancel.focus({preventScroll:true});
    return 'pending';
  }

  function finishGuard(kind) {
    const action = pendingNavigation;
    if (!action) { guard.hidden = true; return; }
    if (kind === 'cancel') {
      pendingNavigation = null;
      guard.hidden = true;
      notify();
      return;
    }
    // Keep the guard visible and the requested action pending if saving fails
    // or the user rejects a rebind; Cancel and Discard remain available.
    if (kind === 'save' && !saveCurrent()) return;
    if (kind === 'discard') discardCurrent();
    pendingNavigation = null;
    guard.hidden = true;
    action();
  }

  function loadAtlas(characterId) {
    const character = characterById(characterId);
    if (atlases.has(characterId)) return;
    const img = new Image();
    img.onload = () => { atlases.set(characterId,img); draw(); notify(); };
    img.onerror = () => {
      atlases.set(characterId,null);
      console.error(`[Anim Lab] Atlas failed to load for ${character.label}: ${character.atlas}`);
      hint.textContent = `${character.label} art failed to load`;
      draw();
    };
    img.src = (window.SideScrollAssetPath || (url => url))(character.atlas);
  }
  CHARACTERS.forEach(c => loadAtlas(c.id));

  function switchCharacter(id) {
    if (!CHARACTERS.some(c => c.id === id)) return false;
    if (id === selection.characterId) return 'already-open';
    return guardNavigation(() => {
      conversionPreview = null;
      // Load is also usable from Quick Play: leave that temporary viewport
      // without carrying its layer overrides into a different character.
      if (selection.mode === 'play') {
        if (playOverlaySnapshot) Object.assign(overlays,playOverlaySnapshot);
        playOverlaySnapshot = null;
        lastPlayFrame = null;
        selection.mode = 'setup'; selection.setupTool = 'rig';
      }
      selection.characterId = id;
      rigEditChoice = null;
      clipEditChoices.clear();
      pendingClipLinks.clear();
      if (!clipExists(id, selection.clip)) selection.clip = 'walk';
      setupDraft = defaultSetupFor(id);
      if (['art','skin'].includes(selection.setupTool) && !artLayoutDescriptor(adapters[characterById(id).family])) selection.setupTool = 'rig';
      if (selection.setupTool === 'props' && !propsStageFits(characterById(id).family)) selection.setupTool = 'rig';
      if (selection.setupTool === 'body3d' && !body3dFits(characterById(id).family)) selection.setupTool = 'rig';
      selection.frame = 0; playPhase = 0; playing = false;
      fitView(false); saveEditorSelection(); resetCheckpoint(); draw(); notify();
    });
  }

  // A character's animations as a library entry holds them (for copies).
  function animationCopy(characterId) {
    const family = characterById(characterId).family, bank = customSparseBanks[characterId] || {};
    const extraClips = Object.fromEntries((extraAnimations[characterId] || [])
      .map(x => [x.key, {name:x.name, basedOn:x.basedOn, clip:clone(bank[x.key])}]));
    return {sparseClips:Object.fromEntries(clipNamesForFamily(family).map(slot => [slot, clone(bank[slot])])),
      ...(Object.keys(extraClips).length ? {extraClips} : {}),
      animationNames:clone(savedAnimationNames(characterId)), slotAnimations:clone(savedSlotMap(characterId))};
  }

  // ---- Animation list (C3b) ---------------------------------------------------
  // Structural changes are saved straight away and need no unsaved edits.
  function animationEditBlocked() {
    if (!isDirty() && selection.mode === 'animate') return false;
    hint.textContent = selection.mode !== 'animate' ? 'Open Animate to change animations.' : 'Save or discard your edits first.';
    return true;
  }
  const newClipKey = () => `clip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,6)}`;
  // A new animation, not in a slot: a copy of the current one, or a blank one
  // holding the current frame's pose. It opens for editing.
  // Where a new animation's first pose comes from: the character's Idle (the
  // animation in its Idle slot), the pose on screen now, its rig's rest pose
  // (bipeds) or the first pose of one of its animations.
  function newAnimationStarts() {
    const character = currentCharacter(), adapter = currentAdapter();
    const starts = [{value:'idle', label:'Its Idle pose'}, {value:'current', label:'The pose on screen now'}];
    if (adapter.restPose) starts.push({value:'rest', label:'Its rig’s rest pose (straight)'});
    for (const a of animationList()) starts.push({value:`clip:${a.key}`, label:`First pose of ${a.name}`});
    if (character.family === 'biped') starts.push({value:'climb', label:'Today’s climbing, converted (all keys; for Climb)'});
    for (const t of libraryAnimations(character.id)) starts.push({value:`library:${t.id}`, label:`Library: ${t.name} (all keys, as ${character.label}’s own)`});
    return starts;
  }
  // ---- Climb (the game's coded climbing as keys) ---------------------------------
  // The game climbs at CLIMB_SPEED along a climb path and plays a Climb animation
  // one cycle per CLIMB_CYCLE_WORLD metres (backwards when climbing down). These
  // keys reproduce its coded climbing (sidescroll.js poseForClimbing) on a vertical
  // path at this character's scale: diagonal pairs of hands and feet hold, then
  // reach, and a held limb moves down by exactly the distance climbed, so it stays
  // put on the wall.
  function convertedClimbKeys() {
    const character = currentCharacter(), rig = BipedRig, restRig = setupDraft.rig;
    const scale = 2.31 * Math.max(.05, Number(setupDraft.scale) || 1);
    // The coded climbing starts from the shared biped walk's standing pose (as the game does).
    const walk = banks.biped.walk;
    const smooth = t => t * t * (3 - 2 * t), lerp = (a, b, t) => a + (b - a) * t;
    const limb = (phase, shift, hold, ax, ay, away) => {
      const u = ((phase + shift) % 1 + 1) % 1;
      let along, swing = 0;
      if (u < hold) along = -CLIMB_CYCLE_WORLD * u;
      else { const t = smooth((u - hold) / Math.max(.001, 1 - hold)); along = lerp(-CLIMB_CYCLE_WORLD * hold, 0, t); swing = Math.sin(t * Math.PI); }
      return { x: (ax - away * swing) / scale, y: (ay + along) / scale };
    };
    return Array.from({length:16}, (_, frame) => {
      const phase = frame / 16, p = clone(rig.sampleFrames(walk, .02));
      const weight = .5 - .5 * Math.cos(phase * Math.PI * 2);
      p.planted = null; p.pelvisY = .480 - .025 * weight;
      p.lean = (13.5 + 2.5 * Math.sin(phase * Math.PI * 2)) * Math.PI / 180;
      p.hairAngle = (116 + 4 * weight) * Math.PI / 180; p.hairBend = (10 + 5 * weight) * Math.PI / 180; p.travel = phase;
      const shoulder = rig.chestFor ? rig.chestFor(p.pelvisY, p.lean, restRig) : { x: Math.sin(p.lean) * rig.BODY.torso, y: p.pelvisY + Math.cos(p.lean) * rig.BODY.torso };
      const hand = (t, prefix) => { p[`${prefix}HandX`] = t.x - shoulder.x; p[`${prefix}HandY`] = shoulder.y - t.y; };
      const foot = (t, prefix, angle) => { p[`${prefix}FootX`] = t.x; p[`${prefix}FootLift`] = t.y; p[`${prefix}FootAngle`] = angle; };
      hand(limb(phase, 0, .52, .46, 1.56, .10), 'a'); hand(limb(phase, .5, .52, .40, 1.50, .09), 'b');
      foot(limb(phase, .5, .50, .13, .47, .12), 'a', -12 * Math.PI / 180); foot(limb(phase, 0, .50, -.04, .45, .11), 'b', 9 * Math.PI / 180);
      return { frame, name: `Climb ${frame + 1}`, pose: p };
    });
  }
  function newAnimationStartPose(start) {
    const character = currentCharacter(), adapter = currentAdapter(), bank = currentBank();
    const first = key => { const frames = key && bank[key]; return frames?.length ? clone(frames[0]) : null; };
    if (start === 'rest' && adapter.restPose) return clone(adapter.restPose(setupDraft.rig));
    if (start === 'idle') return first(slotAnimation(character.id, 'idle') || 'idle') || first('idle') || clone(currentPose());
    if (typeof start === 'string' && start.startsWith('clip:')) return first(start.slice(5)) || clone(currentPose());
    return clone(currentPose());
  }
  function createAnimation(kind, name, start = 'current') {
    if (animationEditBlocked()) return null;
    const character = currentCharacter(), family = character.family, key = newClipKey();
    const startClip = start === 'idle' ? (slotAnimation(character.id, 'idle') || 'idle') : typeof start === 'string' && start.startsWith('clip:') ? start.slice(5) : selection.clip;
    const builtIn = clipNamesForFamily(family);
    const source = kind === 'blank' && start === 'idle' && builtIn.includes('idle') ? (extraOf(character.id, startClip)?.basedOn || 'idle')
      : extraOf(character.id, startClip)?.basedOn || (builtIn.includes(startClip) ? startClip : 'walk');
    // Two keys holding the start pose (a clip with fewer than two keys falls back
    // to the built-in frames, which are made for the original heroes' rig).
    const climb = kind === 'blank' && start === 'climb' && family === 'biped';
    // A whole library animation as the start: the character's own copy, "started from" it.
    const fromLibrary = kind === 'blank' && typeof start === 'string' && start.startsWith('library:') ? AnimationTemplates?.get(start.slice(8)) : null;
    if (fromLibrary && (!fromLibrary.clip || fromLibrary.family !== family)) return null;
    const startPose = climb || fromLibrary ? null : newAnimationStartPose(start);
    const clip = fromLibrary
      ? normaliseSparseClip(clone(fromLibrary.clip), family, key, banks[family][source])
      : climb
      ? normaliseSparseClip({source:'sparse-authored', keys:convertedClimbKeys()}, family, key, banks[family].walk)
      : kind === 'blank'
      ? normaliseSparseClip({source:'sparse-authored', keys:[{frame:0, name:'Start', pose:startPose}, {frame:15, name:'End', pose:clone(startPose)}]}, family, key, banks[family][source])
      : normaliseSparseClip(clone(currentSparseClip()), family, key, currentFrames());
    const clean = safeCharacterName(name) || (kind === 'blank' ? 'New animation' : `${animationList().find(a => a.key === selection.clip)?.name || 'Animation'} copy`);
    updateSavedAnimations(character.id, ({extras}) => { extras[key] = {name:clean, basedOn:source, clip:clone(clip),
      ...(fromLibrary ? {link:{id:fromLibrary.id, mode:'unique', revision:fromLibrary.revision}} : {})}; });
    customSparseBanks[character.id][key] = clip;
    customSampleBanks[character.id][key] = compileSparseClip(clip, family);
    (extraAnimations[character.id] ||= []).push({key, name:clean, basedOn:source});
    // Converted climbing goes straight into an empty Climb slot.
    const intoClimb = climb && !slotAnimation(character.id, 'climb') && slotList().some(s => s.id === 'climb');
    if (intoClimb) updateSavedAnimations(character.id, ({slotMap}) => { slotMap.climb = key; });
    selection.clip = key; selection.frame = 0; playPhase = 0; playing = false;
    saveEditorSelection(); resetCheckpoint();
    hint.textContent = intoClimb ? `${clean} created · played for Climb` : `${clean} created · not in a slot yet`;
    draw(); updateUi(); notify();
    return key;
  }
  function renameAnimation(key, name) {
    const clean = safeCharacterName(name), character = currentCharacter();
    if (!clean || !clipExists(character.id, key)) return false;
    const extra = extraOf(character.id, key);
    updateSavedAnimations(character.id, ({names, extras}) => {
      if (extra) extras[key] = {...(extras[key] || {name:extra.name, basedOn:extra.basedOn, clip:clone(customSparseBanks[character.id][key])}), name:clean};
      else names[key] = clean;
    });
    if (extra) extra.name = clean;
    draw(); notify();
    return true;
  }
  // Animations the character created can be deleted unless a built-in slot
  // plays them (assign another first); custom slots playing it are cleared.
  function deleteAnimation(key) {
    const character = currentCharacter(), extra = extraOf(character.id, key);
    // A starter animation (Idle, Walk…) that no action plays: removed from the list. It stays stored
    // and comes back by itself if an action is pointed at it again (e.g. its replacement is deleted).
    if (!extra && clipNamesForFamily(character.family).includes(key)) {
      if (animationEditBlocked() || slotList().some(slot => slot.animation === key)) return false;
      const name = animationList().find(a => a.key === key)?.name || titleCase(key);
      updateSavedAnimations(character.id, ({hidden}) => { if (!hidden.includes(key)) hidden.push(key); });
      if (selection.clip === key) { selection.clip = animationList()[0]?.key || 'walk'; selection.frame = 0; saveEditorSelection(); resetCheckpoint(); }
      hint.textContent = `${name} removed from the list`;
      draw(); updateUi(); notify();
      return true;
    }
    if (!extra || animationEditBlocked() || BUILT_IN_SLOTS.some(slot => slotAnimation(character.id, slot) === key)) return false;
    updateSavedAnimations(character.id, ({extras, slotMap}) => {
      delete extras[key];
      for (const slot of Object.keys(slotMap)) if (slotMap[slot] === key) slotMap[slot] = null;
    });
    delete customSparseBanks[character.id][key]; delete customSampleBanks[character.id][key];
    extraAnimations[character.id] = extraAnimations[character.id].filter(x => x.key !== key);
    if (selection.clip === key) { selection.clip = 'walk'; selection.frame = 0; saveEditorSelection(); resetCheckpoint(); }
    hint.textContent = `${extra.name} deleted`;
    draw(); updateUi(); notify();
    return true;
  }
  // Which animation a slot plays for the current character (saved straight away;
  // the game picks it up next time it starts). Built-in slots always play one.
  function setSlotAnimation(slot, key) {
    const character = currentCharacter();
    if (!slotList().some(s => s.id === slot)) return false;
    if (key !== null && !clipExists(character.id, key)) return false;
    if (key === null && BUILT_IN_SLOTS.includes(slot) && !OPTIONAL_SLOTS.includes(slot)) return false;
    updateSavedAnimations(character.id, ({slotMap}) => { slotMap[slot] = key; });
    const name = key === null ? (OPTIONAL_SLOTS.includes(slot) ? 'the game’s own climbing' : 'nothing') : animationList().find(a => a.key === key)?.name;
    hint.textContent = `${slotList().find(s => s.id === slot)?.name} plays ${name} for ${character.label}`;
    draw(); notify();
    return true;
  }

  // ---- Animation templates (C3a) ---------------------------------------------
  // After saving a clip: "Edit template" writes it to its template; a linked
  // clip identical to its template records the template's current revision.
  function saveClipTemplate(character, slot) {
    if (!AnimationTemplates) return;
    const clip = customSparseBanks[character.id]?.[slot];
    let link = clipLinkFor(character, slot), template = AnimationTemplates.get(link.id);
    const choiceKey = `${character.id}|${slot}`;
    if (clipEditChoices.get(choiceKey) === 'template' && link.mode === 'instance' && template && !same(clip, template.clip)) {
      AnimationTemplates.update(link.id, clip);
      template = AnimationTemplates.get(link.id);
    }
    clipEditChoices.delete(choiceKey);
    pendingClipLinks.delete(choiceKey);
    if (link.mode === 'instance' && template && same(clip, template.clip)) link = {...link, revision:template.revision};
    if (template && !same(link, savedClipLinks(character.id)[slot])) writeClipLink(character.id, slot, link);
  }
  // Characters (other than one) whose animation for some slot is an instance of a template.
  function clipTemplateUsers(templateId, exceptId) {
    return libraryUsers(templateId).filter(u => u.characterId !== exceptId).map(u => u.character)
      .filter((name, i, all) => all.indexOf(name) === i);
  }
  // ---- Animation library (25 Nov 2026) ----------------------------------------
  // The library is the animation templates of a rig family (animation-templates.js):
  // shared animations any character of that family can use. Picking one for an
  // action gives the character that animation, linked (editing it can change it
  // for everyone, or make it the character's own); New can also start from one as
  // the character's own copy. The Animation manager lists everything.
  const libraryAnimations = (characterId = selection.characterId) =>
    (AnimationTemplates?.list(characterById(characterId).family) || []).filter(t => t.clip)
      .map(t => ({id:t.id, name:t.name, builtIn:!!t.builtIn}));
  // Every character animation linked to a library animation: {characterId, character, key, animation, slots}.
  function libraryUsers(templateId) {
    const out = [];
    for (const c of CHARACTERS) {
      if (!characterVisible(c.id) || !customSparseBanks[c.id]) continue;
      for (const a of animationList(c.id)) {
        const link = clipLinkFor(c, a.key);
        if (link?.mode === 'instance' && link.id === templateId) out.push({characterId:c.id, character:c.label, key:a.key, animation:a.name, slots:a.slots});
      }
    }
    return out;
  }
  function uniqueAnimationName(characterId, name) {
    const taken = new Set(animationList(characterId).map(a => a.name.toLowerCase()));
    let clean = safeCharacterName(name) || 'Animation', n = 2;
    const base = clean;
    while (taken.has(clean.toLowerCase())) clean = `${base} ${n++}`;
    return clean;
  }
  // Give the current character a library animation (linked), or reuse the one it
  // already has linked to it; with a slot, that slot plays it. Saved straight away.
  function addLibraryAnimation(templateId, slot = null) {
    if (animationEditBlocked()) return null;
    const character = currentCharacter(), template = AnimationTemplates?.get(templateId);
    if (!template?.clip || template.family !== character.family) return null;
    let key = libraryUsers(templateId).find(u => u.characterId === character.id)?.key || null;
    const added = !key;
    if (added) {
      key = newClipKey();
      const builtIn = clipNamesForFamily(character.family), basedOn = builtIn.includes(template.slot) ? template.slot : 'walk';
      const clip = normaliseSparseClip(clone(template.clip), character.family, key, banks[character.family][basedOn]);
      const name = uniqueAnimationName(character.id, template.name);
      updateSavedAnimations(character.id, ({extras}) => { extras[key] = {name, basedOn, clip:clone(clip), link:{id:template.id, mode:'instance', revision:template.revision}}; });
      customSparseBanks[character.id][key] = clip;
      customSampleBanks[character.id][key] = compileSparseClip(clip, character.family);
      (extraAnimations[character.id] ||= []).push({key, name, basedOn});
    }
    if (slot && slotList().some(s => s.id === slot)) updateSavedAnimations(character.id, ({slotMap}) => { slotMap[slot] = key; });
    selection.clip = key; selection.frame = 0; playPhase = 0; playing = false;
    saveEditorSelection(); resetCheckpoint();
    const slotName = slot ? slotList().find(s => s.id === slot)?.name : null;
    hint.textContent = `${template.name} ${added ? 'added from the library' : 'is already ' + character.label + '’s (from the library)'}${slotName ? ` · played for ${slotName}` : ''}`;
    draw(); updateUi(); notify();
    return key;
  }
  // Rename any character's animation (saved straight away).
  function renameCharacterAnimation(characterId, key, name) {
    if (characterId === selection.characterId) return renameAnimation(key, name);
    const clean = safeCharacterName(name), extra = extraOf(characterId, key);
    if (!clean || !clipExists(characterId, key)) return false;
    updateSavedAnimations(characterId, ({names, extras}) => {
      if (extra) extras[key] = {...(extras[key] || {name:extra.name, basedOn:extra.basedOn, clip:clone(customSparseBanks[characterId][key])}), name:clean};
      else names[key] = clean;
    });
    if (extra) extra.name = clean;
    notify();
    return true;
  }
  // Put any character's saved animation in the library (it then follows it).
  function addAnimationToLibrary(characterId, key, name) {
    const character = characterById(characterId);
    if (!character || !clipExists(characterId, key)) return null;
    if (characterId === selection.characterId && key === selection.clip) return saveClipAsTemplate(name);
    const extra = extraOf(characterId, key), slot = extra ? (extra.basedOn || 'walk') : key;
    const template = AnimationTemplates?.create(name, character.family, slot, clone(customSparseBanks[characterId][key]));
    if (!template) return null;
    writeClipLink(characterId, key, {id:template.id, mode:'instance', revision:template.revision});
    notify();
    return template.id;
  }
  // ---- Any character (Animation manager, 25 Nov) --------------------------------
  // The same operations as the Animate list, for any character. The open
  // character goes through the usual paths (they also update the view); others
  // are written straight to their saved animations.
  const openWithEdits = characterId => characterId === selection.characterId && isDirty();
  function editsBlock(characterId) {
    if (!openWithEdits(characterId)) return false;
    hint.textContent = 'Save or discard your key edits first.';
    notify();
    return true;
  }
  function setSlotAnimationFor(characterId, slot, key) {
    if (characterId === selection.characterId) return setSlotAnimation(slot, key);
    if (!slotList(characterId).some(s => s.id === slot)) return false;
    if (key !== null && !clipExists(characterId, key)) return false;
    if (key === null && BUILT_IN_SLOTS.includes(slot) && !OPTIONAL_SLOTS.includes(slot)) return false;
    updateSavedAnimations(characterId, ({slotMap}) => { slotMap[slot] = key; });
    notify();
    return true;
  }
  // Give any character a library animation (linked; reusing one it already follows).
  function addLibraryAnimationFor(characterId, templateId, slot = null) {
    if (characterId === selection.characterId) return addLibraryAnimation(templateId, slot);
    const character = characterById(characterId), template = AnimationTemplates?.get(templateId);
    if (!character || !template?.clip || template.family !== character.family) return null;
    let key = libraryUsers(templateId).find(u => u.characterId === characterId)?.key || null;
    if (!key) key = addExtraClip(characterId, template.name, template.slot, template.clip, {id:template.id, mode:'instance', revision:template.revision});
    if (slot) setSlotAnimationFor(characterId, slot, key);
    notify();
    return key;
  }
  // A new created animation of any character from a clip (saved straight away).
  function addExtraClip(characterId, name, basedOnSlot, clip, link = null) {
    const character = characterById(characterId), key = newClipKey();
    const builtIn = clipNamesForFamily(character.family), basedOn = builtIn.includes(basedOnSlot) ? basedOnSlot : 'walk';
    const normal = normaliseSparseClip(clone(clip), character.family, key, banks[character.family][basedOn]);
    const clean = uniqueAnimationName(characterId, name);
    updateSavedAnimations(characterId, ({extras}) => { extras[key] = {name:clean, basedOn, clip:clone(normal), ...(link ? {link:clone(link)} : {})}; });
    customSparseBanks[characterId][key] = normal;
    customSampleBanks[characterId][key] = compileSparseClip(normal, character.family);
    (extraAnimations[characterId] ||= []).push({key, name:clean, basedOn});
    return key;
  }
  function duplicateCharacterAnimation(characterId, key) {
    if (editsBlock(characterId) || !clipExists(characterId, key)) return null;
    const a = animationList(characterId).find(x => x.key === key), extra = extraOf(characterId, key);
    const copy = addExtraClip(characterId, `${a.name} copy`, extra ? extra.basedOn : key, customSparseBanks[characterId][key]);
    if (characterId === selection.characterId) { draw(); updateUi(); }
    notify();
    return copy;
  }
  function deleteCharacterAnimation(characterId, key) {
    if (characterId === selection.characterId) return deleteAnimation(key);
    const extra = extraOf(characterId, key);
    if (!extra && clipNamesForFamily(characterById(characterId).family).includes(key)) {
      if (slotList(characterId).some(slot => slot.animation === key)) return false;
      updateSavedAnimations(characterId, ({hidden}) => { if (!hidden.includes(key)) hidden.push(key); });
      notify(); return true;
    }
    if (!extra || BUILT_IN_SLOTS.some(slot => slotAnimation(characterId, slot) === key)) return false;
    updateSavedAnimations(characterId, ({extras, slotMap}) => {
      delete extras[key];
      for (const slot of Object.keys(slotMap)) if (slotMap[slot] === key) slotMap[slot] = null;
    });
    delete customSparseBanks[characterId][key]; delete customSampleBanks[characterId][key];
    extraAnimations[characterId] = extraAnimations[characterId].filter(x => x.key !== key);
    notify();
    return true;
  }
  // Stop following the library: the animation becomes the character's own.
  function makeAnimationOwn(characterId, key) {
    if (characterId === selection.characterId && key === selection.clip) return makeClipUnique();
    const character = characterById(characterId), link = character && clipLinkFor(character, key);
    if (!link || link.mode !== 'instance') return false;
    writeClipLink(characterId, key, {...link, mode:'unique'});
    notify();
    return true;
  }
  function duplicateLibraryAnimation(templateId) {
    const t = AnimationTemplates?.get(templateId);
    if (!t?.clip) return null;
    const copy = AnimationTemplates.create(`${t.name} copy`, t.family, t.slot, clone(t.clip));
    notify();
    return copy?.id || null;
  }
  // The animations a character can put in a slot: its own, then library ones it doesn't have.
  function slotChoices(characterId) {
    const own = animationList(characterId);
    return {own:own.map(a => ({key:a.key, name:a.name, library:a.library})),
      library:libraryAnimations(characterId).filter(t => !own.some(a => a.library === t.id))};
  }

  // Everything for the Animation manager.
  function animationManagerData() {
    const library = (AnimationTemplates?.list() || []).filter(t => t.clip).map(t => ({id:t.id, name:t.name, family:t.family, builtIn:!!t.builtIn,
      users:libraryUsers(t.id), removable:AnimationTemplates.canRemove(t.id)}));
    const characters = CHARACTERS.filter(c => characterVisible(c.id) && customSparseBanks[c.id]).map(c => ({id:c.id, name:c.label, family:c.family,
      current:c.id === selection.characterId, slots:slotList(c.id), choices:slotChoices(c.id),
      animations:animationList(c.id).map(a => {
        const link = clipLinkFor(c, a.key), t = link && AnimationTemplates?.get(link.id);
        return {key:a.key, name:a.name, original:a.original, slots:a.slots,
          deletable:a.original ? !a.slots.length : !BUILT_IN_SLOTS.some(slot => slotAnimation(c.id, slot) === a.key),
          status:!t ? 'own' : link.mode === 'instance' ? 'linked' : 'started', library:t ? {id:t.id, name:t.name} : null};
      })}));
    return {library, characters, dirty:isDirty(), mode:selection.mode};
  }
  // Open any character's animation in Animate (asks Save / Discard first if needed).
  function openAnimation(characterId, key) {
    if (!clipExists(characterId, key)) return false;
    return guardNavigation(() => {
      if (characterId !== selection.characterId) switchCharacter(characterId);
      if (selection.mode !== 'animate') switchMode('animate');
      switchClip(key);
      draw(); updateUi(); notify();
    });
  }
  function clipTemplateState() {
    if (!AnimationTemplates) return null;
    const character = currentCharacter(), slot = selection.clip, link = clipLinkFor(character, slot);
    const template = AnimationTemplates.get(link.id);
    return {characterId:character.id, characterName:character.label, slot, name:clipLabel(), link:clone(link), mode:selection.mode,
      templates:AnimationTemplates.list(character.family).filter(t => t.clip).map(t => ({id:t.id, name:t.name})),
      pending:pendingClipLinks.has(clipChoiceKey()),
      template:template ? {id:template.id, name:template.name, revision:template.revision} : null,
      users:clipTemplateUsers(link.id, character.id), stale:AnimationTemplates.isStale(link, template),
      editChoice:clipEditChoices.get(clipChoiceKey()) || null, dirty:isDirty()};
  }
  // Take a template's clip and follow it (undoable; Save keeps both and records
  // the revision). Without an id: the current link's template (an update).
  function useClipTemplate(templateId = null) {
    const character = currentCharacter(), link = clipLinkFor(character, selection.clip);
    const template = AnimationTemplates?.get(templateId || link?.id);
    if (!template?.clip || template.family !== character.family) return false;
    if (templateId && (templateId !== link?.id || link?.mode !== 'instance')) pendingClipLinks.set(clipChoiceKey(), {id:template.id, mode:'instance', revision:template.revision});
    const listener = clipEditListener; clipEditListener = null;
    try { editSparseClip(`Use animation template ${template.name}`, clip => { Object.keys(clip).forEach(k => delete clip[k]); Object.assign(clip, clone(template.clip)); }); }
    finally { clipEditListener = listener; }
    clipEditChoices.delete(clipChoiceKey());
    // Identical clip: nothing to Save, so record the link now.
    if (!isDirty() && pendingClipLinks.has(clipChoiceKey())) {
      writeClipLink(character.id, selection.clip, pendingClipLinks.get(clipChoiceKey()));
      pendingClipLinks.delete(clipChoiceKey());
      hint.textContent = `${character.label} · ${clipLabel()} follows ${template.name}`;
      draw(); notify();
      return true;
    }
    hint.textContent = `${currentCharacter().label} · ${clipLabel()} uses ${template.name} · Save to keep`;
    return true;
  }
  // New template from the current animation (as it is now); the animation
  // follows it from the next Save.
  function saveClipAsTemplate(name) {
    const character = currentCharacter(), extra = extraOf(character.id, selection.clip);
    const slot = extra ? (extra.basedOn || 'walk') : selection.clip;
    const template = AnimationTemplates?.create(name, character.family, slot, clone(currentSparseClip()));
    if (!template) return null;
    const link = {id:template.id, mode:'instance', revision:template.revision};
    if (isDirty()) pendingClipLinks.set(clipChoiceKey(), link);
    else writeClipLink(character.id, selection.clip, link);
    clipEditChoices.delete(clipChoiceKey());
    hint.textContent = `Template ${template.name} saved · ${clipLabel()} follows it${isDirty() ? ' from the next Save' : ''}`;
    draw(); notify();
    return template.id;
  }
  // The character's clip stops following its template (written straight away:
  // the clip itself is already the character's own copy).
  function makeClipUnique() {
    const character = currentCharacter(), link = clipLinkFor(character, selection.clip);
    if (!link) return false;
    pendingClipLinks.delete(clipChoiceKey());
    writeClipLink(character.id, selection.clip, {...link, mode:'unique'});
    clipEditChoices.set(clipChoiceKey(), 'unique');
    hint.textContent = `${character.label} · ${clipLabel()} is now its own animation`;
    draw(); notify();
    return true;
  }

  // ---- Rig templates (C2b) ---------------------------------------------------
  // A small choice dialog in the style of the unsaved-changes guard. Resolves
  // with the chosen id, or null if dismissed.
  function choose({kicker='', title='', text='', choices=[]}) {
    return new Promise(resolve => {
      const host = document.createElement('div');
      host.className = 'animlab-guard animlab-choice';
      const card = document.createElement('section');
      card.className = 'animlab-guard-card';
      card.setAttribute('role','dialog'); card.setAttribute('aria-modal','true');
      for (const [tag,cls,value] of [['p','kicker',kicker],['h2','',title],['p','',text]]) {
        if (!value) continue;
        const el = document.createElement(tag); if (cls) el.className = cls; el.textContent = value; card.appendChild(el);
      }
      const actions = document.createElement('div');
      actions.className = 'animlab-guard-actions';
      actions.style.gridTemplateColumns = `repeat(${Math.max(1,choices.length)},1fr)`;
      const done = value => { host.remove(); resolve(value); };
      for (const choice of choices) {
        const button = document.createElement('button');
        button.type = 'button'; button.textContent = choice.label;
        if (choice.primary) button.classList.add('animlab-choice-primary');
        button.addEventListener('click', () => done(choice.id));
        actions.appendChild(button);
      }
      card.appendChild(actions); host.appendChild(card);
      host.addEventListener('click', event => { if (event.target === host) done(null); });
      document.body.appendChild(host);
      actions.querySelector('.animlab-choice-primary, button')?.focus({preventScroll:true});
    });
  }
  function rigTemplateState() {
    if (!RigTemplates) return null;
    const character = currentCharacter(), link = rigLink(), template = RigTemplates.get(link.id);
    return {characterId:character.id, characterName:character.label, family:character.family, link:clone(link),
      template:template ? {id:template.id, name:template.name, revision:template.revision, builtIn:!!template.builtIn} : null,
      users:RigTemplates.usersOf(link.id, character.id).map(c => c.name),
      stale:RigTemplates.isStale(link, template), editable:!!currentAdapter().loadRestRig,
      templates:RigTemplates.list(character.family).map(t => ({id:t.id, name:t.name, family:t.family})), editChoice:rigEditChoice,
      // A character you made can change rig family here (changeLibraryCharacterRig); built-in ones can't.
      otherTemplates:libraryEntry(character.id)?RigTemplates.list(character.family==='biped'?'quadruped':'biped').map(t => ({id:t.id, name:t.name, family:t.family})):[]};
  }
  // Link to a template as an instance: take its proportions and rebind the skin
  // to them (art stays put; Undo restores). Bipeds only relink (fixed rig).
  function useRigTemplate(templateId) {
    const template = RigTemplates?.get(templateId), adapter = currentAdapter();
    if (!template || template.family !== currentCharacter().family) return false;
    const listener = rigEditListener; rigEditListener = null;
    try {
      edit('setup', `Use rig template ${template.name}`, setup => {
        if (template.restRig && adapter.normaliseRestRig) {
          setup.rig = adapter.normaliseRestRig(template.restRig);
          if (supportsRestBinding(adapter)) setup.skinBindRig = adapter.normaliseRestRig(template.restRig);
        }
        setup.rigTemplate = {id:template.id, mode:'instance', revision:template.revision};
        return setup;
      });
    } finally { rigEditListener = listener; }
    rigEditChoice = null;
    hint.textContent = `${currentCharacter().label} uses the ${template.name} rig${supportsRestBinding(adapter)?' · skin rebound':''} · Save to keep`;
    return true;
  }
  function makeRigUnique() {
    const link = rigLink();
    if (!link) return false;
    edit('setup', 'Make rig unique', setup => { setup.rigTemplate = {id:link.id, mode:'unique', revision:link.revision}; return setup; });
    rigEditChoice = 'unique';
    hint.textContent = `${currentCharacter().label} now has its own rig · Save to keep`;
    return true;
  }
  // New template from this character's current rig; the character links to it.
  function saveRigAsTemplate(name) {
    const character = currentCharacter(), adapter = currentAdapter();
    if (!RigTemplates || !adapter.loadRestRig || !setupDraft.rig) return null;
    const template = RigTemplates.create(name, character.family, adapter.normaliseRestRig(setupDraft.rig));
    if (!template) return null;
    edit('setup', `Save rig as template ${template.name}`, setup => {
      setup.rigTemplate = {id:template.id, mode:'instance', revision:template.revision}; return setup;
    });
    rigEditChoice = null;
    hint.textContent = `Template ${template.name} saved · ${character.label} now uses it · Save to keep the link`;
    return template.id;
  }

  function switchClip(name) {
    if (name === selection.clip || !clipExists(selection.characterId, name)) return;
    guardNavigation(() => {
      conversionPreview = null;
      selection.clip = name; selection.frame = 0; playPhase = 0; playing = false;
      saveEditorSelection(); resetCheckpoint(); draw(); notify();
    });
  }

  function switchMode(mode) {
    if (mode === selection.mode || !['animate','setup','play'].includes(mode)) return;
    if (mode === 'play' && !characterProfile()?.quickPlay) {
      hint.textContent = 'Quick Play is unavailable for this rig adapter.';
      return;
    }
    // Quick Play is deliberately a non-destructive view of the current working
    // copy. Entering or leaving it must not force Save/Discard or reset history.
    if (mode === 'play') {
      conversionPreview = null;
      playReturnMode = selection.mode === 'setup' ? 'setup' : 'animate';
      playOverlaySnapshot = clone(overlays);
      overlays.art = true; overlays.bones = false; overlays.planes = false; overlays.collider = false; overlays.reference = false; overlays.ground = true;
      selection.mode = 'play'; playing = false; lastPlayFrame = null;
      saveEditorSelection(); draw(); updateUi(); notify();
      return;
    }
    if (selection.mode === 'play') {
      selection.mode = mode || playReturnMode; playing = false; lastPlayFrame = null;
      if (playOverlaySnapshot) Object.assign(overlays,playOverlaySnapshot);
      playOverlaySnapshot = null;
      saveEditorSelection(); draw(); updateUi(); notify();
      return;
    }
    guardNavigation(() => {
      conversionPreview = null;
      selection.mode = mode; playing = false;
      saveEditorSelection(); resetCheckpoint(); draw(); notify();
    });
  }

  function navigateAuthorStage(stage) {
    if (stage === 'animate') { switchMode('animate'); return true; }
    if (stage === 'play') { if (!characterProfile()?.quickPlay) return false; switchMode('play'); return true; }
    const tool = {atlas:'atlas',parts:'art',rig:'rig',skin:'skin',props:'props',body3d:'body3d'}[stage];
    if (tool === 'props' && !propsStageFits(currentCharacter().family)) return false;
    if (tool === 'body3d' && !body3dFits(currentCharacter().family)) return false;
    if (!tool || (tool !== 'rig' && tool !== 'atlas' && tool !== 'props' && tool !== 'body3d' && !supportsRestBinding(currentAdapter()))) return false;
    const enter = () => {
      const wasSetup = selection.mode === 'setup';
      const wasPlay = selection.mode === 'play';
      const previousTool = selection.setupTool;
      selection.mode = 'setup'; selection.setupTool = tool;
      playing = false; lastPlayFrame = null; conversionPreview = null;
      if (wasPlay && playOverlaySnapshot) Object.assign(overlays,playOverlaySnapshot);
      if (wasPlay) playOverlaySnapshot = null;
      saveEditorSelection();
      if ((!wasSetup && !wasPlay) || (wasSetup && previousTool !== tool)) resetCheckpoint();
      draw(); updateUi(); notify();
    };
    if (selection.mode === 'setup' && selection.setupTool !== tool && isDirty()) guardNavigation(enter);
    else if (selection.mode === 'setup' || selection.mode === 'play') enter();
    else guardNavigation(enter);
    return true;
  }

  function setFrame(index) {
    selection.frame = ((index % 16) + 16) % 16;
    playPhase = selection.frame / 16;
    playing = false;
    saveEditorSelection(); draw(); updateUi(); notify();
  }

  function toggleOverlay(name) {
    if (!(name in overlays)) return;
    overlays[name] = !overlays[name];
    draw(); updateUi(); notify();
  }

  // Canvas internal aspect follows CSS after Safari rotation, including the
  // second layout pass where the visual viewport/safe area finishes changing.
  // Preserve the world point at the centre rather than the stale pan pixels.
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const box=canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round((box.width||canvas.clientWidth) * dpr));
    const h = Math.max(1, Math.round((box.height||canvas.clientHeight) * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      if(canvas.width>1&&canvas.height>1&&w>1&&h>1){
        const prevBase=Math.min(canvas.width*.34,canvas.height*.68),nextBase=Math.min(w*.34,h*.68);
        const worldX=-view.panX*canvas.width/Math.max(.001,prevBase*view.zoom*setupDraft.scale);
        const worldY=(.36+view.panY)*canvas.height/Math.max(.001,prevBase*view.zoom*setupDraft.scale);
        view.panX=clamp(-worldX*nextBase*view.zoom*setupDraft.scale/w,-.75,.75);
        view.panY=clamp(worldY*nextBase*view.zoom*setupDraft.scale/h-.36,-.75,.75);
      }
      canvas.width = w; canvas.height = h;
      clearInteractionSnapshot();
    }
  }

  function baseView(scaleMultiplier = 1) {
    const W = canvas.width, H = canvas.height;
    // Quick Play: ground higher and the view a little smaller, so the character
    // stands clear of the Jump / Pick up buttons and the move pad.
    const play = selection.mode==='play';
    const base = Math.min(W * .34, H * .68) * (play ? .86 : 1);
    return {
      scale:base * view.zoom * scaleMultiplier,
      cx:W * (.5 + view.panX),
      groundY:H * ((play?.78:.86) + view.panY),
      flipX:1
    };
  }

  // The game's jump arc for this character, in rig units: a parabola up to its
  // Jump height (world metres) and back, over the clip (phase 0–1). The game
  // and Quick Play lift the character by exactly this; the clip adds the pose.
  // Only between the clip's lift-off and landing frames: before and after, the
  // character is on the ground (anticipation, landing).
  function jumpAuthoringLift(phase) {
    const {L, M} = jumpTiming(displaySparseClip());
    const f = clamp(Number(phase) || 0, 0, 1) * 16;
    if (f <= L || f >= M) return 0;
    const p = (f - L) / (M - L);
    const height = clamp(Number(setupDraft?.jumpHeight) || DEFAULT_JUMP_HEIGHT, JUMP_HEIGHT_MIN, JUMP_HEIGHT_MAX);
    return 4 * height * p * (1 - p) / (GAMEPLAY_BASE_CHARACTER_SCALE * Math.max(.001, Number(setupDraft?.scale) || 1));
  }

  function clampJumpPoseToRealGround(pose, phase) {
    if (!pose) return pose;
    const out = clone(pose);
    const minLocalY = -jumpAuthoringLift(phase);
    for (const prefix of ['rn','rf','fn','ff']) {
      const key = `${prefix}IkY`;
      if (Number.isFinite(Number(out[key]))) out[key] = Math.max(minLocalY, Number(out[key]));
    }
    return out;
  }

  function previewView(phase, scaleMultiplier = setupDraft.scale, playFrame = null) {
    const sv = baseView(scaleMultiplier);
    if (selection.mode === 'play') {
      const localLift = Number(playFrame?.localLift) || 0;
      return {...sv,groundY:sv.groundY-localLift*sv.scale,flipX:(Number(playFrame?.facing)||1)<0?-1:1};
    }
    if (selection.mode !== 'animate' || !isJumpClip()) return sv;
    const lift = jumpAuthoringLift(phase);
    return {...sv, groundY:sv.groundY - lift * sv.scale};
  }

  function project(pt, sv) { return {x:sv.cx + pt.x * sv.scale * (sv.flipX || 1), y:sv.groundY - pt.y * sv.scale}; }
  function unproject(pos, sv) { return {x:(pos.x-sv.cx)/sv.scale, y:(sv.groundY-pos.y)/sv.scale}; }

  function partTransform(r, part, sv) {
    const A=project(part.a,sv),B=project(part.b,sv);
    const p0={x:r.a0[0]*r.w,y:r.a0[1]*r.h},p1={x:r.a1[0]*r.w,y:r.a1[1]*r.h};
    const sx=p1.x-p0.x,sy=p1.y-p0.y,dx=B.x-A.x,dy=B.y-A.y;
    const sl=Math.hypot(sx,sy)||1,dl=Math.hypot(dx,dy)||1,sc=dl/sl;
    const usx=sx/sl,usy=sy/sl,vsx=-usy,vsy=usx;
    const udx=dx/dl,udy=dy/dl,flip=(sv.flipX||1)<0?-1:1;
    const vdx=-udy*flip,vdy=udx*flip;
    const a=sc*(udx*usx+vdx*vsx),c=sc*(udx*usy+vdx*vsy);
    const b=sc*(udy*usx+vdy*vsx),d=sc*(udy*usy+vdy*vsy);
    return {a,b,c,d,e:A.x-a*p0.x-c*p0.y,f:A.y-b*p0.x-d*p0.y};
  }

  function drawPart(rig, atlas, part, sv, alpha = 1) {
    const r = rig.atlasRect(part.name); if (!r || !atlas) return;
    const tr=partTransform(r,part,sv);
    ctx.save(); ctx.globalAlpha *= (part.alpha ?? 1) * alpha;
    ctx.transform(tr.a,tr.b,tr.c,tr.d,tr.e,tr.f);
    ctx.drawImage(atlas,r.x,r.y,r.w,r.h,0,0,r.w,r.h); ctx.restore();
  }

  function displayRestRig(adapter = currentAdapter()) {
    // The character's own rest rig (outside Setup the working copy equals the saved one).
    return adapter.loadRestRig && adapter === currentAdapter() ? setupDraft.rig : undefined;
  }

  function drawRigArt(character, adapter, pose, sv, alpha = 1, held = null) {
    const atlas = atlases.get(character.id);
    // Custom Atlas-backed characters may have no valid legacy sprite file.
    // Their art renderer owns the imported atlas image, so do not suppress it.
    if (!atlas && !setupDraft?.artLayout?.assembly?.enabled && !setupDraft?.body3d?.enabled) return;
    // Every character draws with its own rest rig (the working copy's).
    const restRig = setupDraft.rig || displayRestRig(adapter);
    if (artRenderers.size) {
      const args={ctx,canvas,character,adapter,pose,view:sv,alpha,atlas,restRig,setup:setupDraft,project,
        heldItems:adapter.id==='biped'?held?.items:null};
      for (const renderer of artRenderers.values()) {
        try { if (renderer(args) === true) return; }
        catch (err) { console.error('[Anim Lab] Art renderer failed.',err); }
      }
    }
    if (!atlas) return; // no original art fallback for custom image-only assembly
    if (adapter.id === 'biped' && typeof BipedRig.drawCanvas === 'function') BipedRig.drawCanvas(ctx,atlas,pose,sv,{alpha,restRig,heldItems:held?.items});
    else adapter.rig.partsForPose(pose,restRig).forEach(part => drawPart(adapter.rig,atlas,part,sv,alpha));
  }

  function drawBones(adapter, pose, sv, alpha = 1) {
    const parts = adapter.rig.partsForPose(pose,displayRestRig(adapter));
    ctx.save();
    ctx.lineCap='round'; ctx.lineJoin='round'; ctx.lineWidth=Math.max(0.85,Math.min(1.9,canvas.width*.00135));
    for (const part of parts) {
      const name=String(part.name||'');
      const near=name.startsWith('near_');
      const far=name.startsWith('far_');
      if((near&&!overlays.near)||(far&&!overlays.far))continue;
      // Near = teal, far = lavender (same colours as the Rig Designer).
      const bone=near?`rgba(126,216,199,${.92*alpha})`:far?`rgba(196,160,255,${.88*alpha})`:`rgba(220,228,225,${.76*alpha})`;
      const jointFill=near?`rgba(31,49,50,${.96*alpha})`:far?`rgba(58,44,84,${.94*alpha})`:`rgba(245,241,236,${.94*alpha})`;
      const jointStroke=near?`rgba(126,216,199,${.98*alpha})`:far?`rgba(214,190,255,${.96*alpha})`:`rgba(47,61,66,${.85*alpha})`;
      const A=project(part.a,sv), B=project(part.b,sv);
      ctx.strokeStyle=bone;ctx.beginPath(); ctx.moveTo(A.x,A.y); ctx.lineTo(B.x,B.y); ctx.stroke();
      ctx.fillStyle=jointFill;ctx.strokeStyle=jointStroke;
      ctx.beginPath(); ctx.arc(A.x,A.y,Math.max(1.6,Math.min(3.2,canvas.width*.0025)),0,Math.PI*2); ctx.fill(); ctx.stroke();
    }
    // Biped hands (wrist → hand) are rig bones without a rigid piece of their own.
    const g=adapter.id==='biped'&&adapter.rig.geometry?adapter.rig.geometry(pose,displayRestRig(adapter)):null;
    for(const [side,w,h] of [['near','wristNear','handNear'],['far','wristFar','handFar']]){
      if(!g?.[w]||!g?.[h]||!overlays[side])continue;
      const A=project(g[w],sv),B=project(g[h],sv),near=side==='near';
      ctx.strokeStyle=near?`rgba(126,216,199,${.92*alpha})`:`rgba(196,160,255,${.88*alpha})`;
      ctx.beginPath();ctx.moveTo(A.x,A.y);ctx.lineTo(B.x,B.y);ctx.stroke();
      ctx.fillStyle=near?`rgba(31,49,50,${.96*alpha})`:`rgba(58,44,84,${.94*alpha})`;ctx.strokeStyle=near?`rgba(126,216,199,${.98*alpha})`:`rgba(214,190,255,${.96*alpha})`;
      ctx.beginPath();ctx.arc(B.x,B.y,Math.max(1.6,Math.min(3.2,canvas.width*.0025)),0,Math.PI*2);ctx.fill();ctx.stroke();
    }
    ctx.restore();
  }

  function transformedPlane(rig, part, sv) {
    const r=rig.atlasRect(part.name); if(!r)return null;
    const m=partTransform(r,part,sv);
    const tr=(x,y)=>({x:m.a*x+m.c*y+m.e,y:m.b*x+m.d*y+m.f});
    return [tr(0,0),tr(r.w,0),tr(r.w,r.h),tr(0,r.h)];
  }

  function drawPlanes(adapter, pose, sv) {
    ctx.save(); ctx.strokeStyle='rgba(102,139,133,.56)';ctx.lineWidth=Math.max(1,canvas.width*.0015);ctx.setLineDash([6,4]);
    for (const part of adapter.rig.partsForPose(pose,displayRestRig(adapter))) {
      const q=transformedPlane(adapter.rig,part,sv); if(!q)continue;
      ctx.beginPath();ctx.moveTo(q[0].x,q[0].y);for(let i=1;i<q.length;i++)ctx.lineTo(q[i].x,q[i].y);ctx.closePath();ctx.stroke();
    }
    ctx.restore();
  }

  function drawCollider(sv) {
    if (!overlays.collider) return;
    const c = setupDraft.collider;
    const r=c.radius*sv.scale, bottom=sv.groundY-c.bottom*sv.scale, top=sv.groundY-(c.bottom+c.height)*sv.scale, cx=sv.cx+c.offsetX*sv.scale;
    const rr=Math.min(r,Math.max(4,(bottom-top)*.48));
    ctx.save();ctx.fillStyle='rgba(91,142,135,.13)';ctx.strokeStyle='rgba(82,126,121,.92)';ctx.lineWidth=Math.max(2,canvas.width*.0022);ctx.setLineDash([7,4]);
    ctx.beginPath();ctx.moveTo(cx-rr,top+rr);ctx.arc(cx,top+rr,rr,Math.PI,0);ctx.lineTo(cx+rr,bottom-rr);ctx.arc(cx,bottom-rr,rr,0,Math.PI);ctx.closePath();ctx.fill();ctx.stroke();
    ctx.setLineDash([]);ctx.strokeStyle='rgba(200,139,74,.88)';ctx.beginPath();ctx.moveTo(cx-c.footProbe*sv.scale,bottom+5);ctx.lineTo(cx+c.footProbe*sv.scale,bottom+5);ctx.stroke();ctx.restore();
  }

  function drawGroundAndRuler(sv) {
    if (!overlays.ground) return;
    ctx.save();
    ctx.strokeStyle='rgba(114,230,208,.92)';ctx.lineWidth=Math.max(1.5,canvas.width*.0017);ctx.setLineDash([8,5]);ctx.beginPath();ctx.moveTo(0,sv.groundY);ctx.lineTo(canvas.width,sv.groundY);ctx.stroke();ctx.setLineDash([]);
    const step=.25*sv.scale;
    ctx.fillStyle='rgba(186,251,240,.78)';ctx.font=`700 ${Math.max(9,canvas.height*.024)}px system-ui,sans-serif`;ctx.textAlign='left';ctx.textBaseline='middle';
    ctx.fillText('GROUND · Y = 0.00 m',12,sv.groundY-10);
    ctx.strokeStyle='rgba(186,251,240,.40)';
    for(let i=1;i<=4;i++){
      const y=sv.groundY-i*step;ctx.beginPath();ctx.moveTo(8,y);ctx.lineTo(20,y);ctx.stroke();ctx.fillText(`${(i*.25).toFixed(2)} m`,24,y);
    }
    ctx.restore();
  }

  // Display → Centre: the character's origin (where the game places it; its
  // collider is centred here plus Collider X) as a vertical line, and a marker on
  // the floor under the body (pelvis) with its distance from the centre.
  function drawCentreMarker(sv,pose,adapter){
    if(!overlays.centre)return;
    const base=project({x:0,y:0},sv),dpr=Math.max(1,canvas.width/Math.max(1,canvas.getBoundingClientRect().width||canvas.width));
    ctx.save();
    ctx.strokeStyle='rgba(236,240,238,.42)';ctx.lineWidth=Math.max(1,dpr);ctx.setLineDash([3*dpr,5*dpr]);
    ctx.beginPath();ctx.moveTo(base.x,0);ctx.lineTo(base.x,canvas.height);ctx.stroke();ctx.setLineDash([]);
    const r=5*dpr;
    ctx.fillStyle='rgba(236,240,238,.85)';ctx.beginPath();ctx.moveTo(base.x,base.y-r);ctx.lineTo(base.x+r,base.y);ctx.lineTo(base.x,base.y+r);ctx.lineTo(base.x-r,base.y);ctx.closePath();ctx.fill();
    ctx.font=`700 ${Math.round(10*dpr)}px system-ui,sans-serif`;ctx.textAlign='center';ctx.textBaseline='top';
    ctx.fillText('Centre',base.x,base.y+r+3*dpr);
    let bodyX=null;
    try{if(adapter.id==='biped'&&pose&&adapter.rig.geometry)bodyX=adapter.rig.geometry(pose,setupDraft?.rig||displayRestRig(adapter))?.pelvis?.x;}catch(_){}
    if(Number.isFinite(bodyX)&&Math.abs(bodyX)>.005){
      const b=project({x:bodyX,y:0},sv),off=bodyX>=0?'+':'−'; // + = forward
      // Below the floor, under the Centre label, so the character never covers it.
      const y0=base.y+r+16*dpr;
      ctx.fillStyle='rgba(242,207,138,.95)';
      ctx.beginPath();ctx.moveTo(b.x,y0);ctx.lineTo(b.x+r,y0+r*1.6);ctx.lineTo(b.x-r,y0+r*1.6);ctx.closePath();ctx.fill();
      ctx.textBaseline='top';ctx.fillText(`Body ${off}${Math.abs(bodyX).toFixed(3)}`,b.x,y0+r*1.6+2*dpr);
    }
    ctx.restore();
  }

  function drawReference(referenceView) {
    if (!overlays.reference) return;
    const settings = currentStaticReference();
    const refScale = settings.scale;
    const refView = {
      ...referenceView,
      scale:referenceView.scale * refScale,
      cx:referenceView.cx + settings.offsetX * referenceView.scale,
      groundY:referenceView.groundY - settings.offsetY * referenceView.scale
    };

    ctx.save();
    ctx.globalAlpha = settings.opacity;
    ctx.imageSmoothingEnabled = true;

    if (settings.source === 'quadruped-shape') {
      if (quadrupedShapeReference.complete && quadrupedShapeReference.naturalWidth) {
        // The trimmed source is a neutral side-profile reference. Its default
        // width is mapped to the legacy quadruped head-to-tail local span, then the
        // author can align it non-destructively with Scale / X / Y.
        const baseLocalWidth = 0.72;
        const width = baseLocalWidth * refView.scale;
        const height = width * (quadrupedShapeReference.naturalHeight / quadrupedShapeReference.naturalWidth);
        const x = refView.cx - width * 0.5;
        const y = refView.groundY - height;
        ctx.drawImage(quadrupedShapeReference,x,y,width,height);
      }
    } else {
      const id = settings.source === 'char-2' ? 'char-2' : 'char-1';
      const atlas = atlases.get(id);
      if (atlas) {
        const pose=BipedRig.normalizedPose(BipedRig.DEFAULT_FRAMES[0],0);
        BipedRig.drawCanvas(ctx,atlas,pose,refView,{alpha:1});
        drawBones(adapters.biped,pose,refView,.22);
      }
    }
    ctx.restore();
  }

  function drawSelectedMarkers(sv) {
    if (!selectedMarkers.length) return;
    ctx.save();
    for (const marker of selectedMarkers) {
      const p=project(marker,sv);ctx.beginPath();ctx.arc(p.x,p.y,Math.max(8,sv.scale*.028),0,Math.PI*2);ctx.fillStyle='rgba(111,143,137,.28)';ctx.fill();ctx.strokeStyle='#5f817b';ctx.lineWidth=Math.max(2,sv.scale*.006);ctx.stroke();
    }
    ctx.restore();
  }

  let lastPlaybackUiTime=0;
  let lastPlaybackNotifyTime=0;
  function draw(playbackFrame=false,skipEditorUi=false) {
    resize();
    const character=currentCharacter(),adapter=currentAdapter(),frames=displayFrames();
    const phase=playing?playPhase:selection.frame/16;
    let playFrame=null;
    if(selection.mode==='play'&&typeof playFrameProvider==='function'){
      try{playFrame=playFrameProvider({now:performance.now(),character:clone(character),setup:clone(setupDraft),rig:adapter.rig})||null;}
      catch(err){console.error('[Anim Lab] Quick Play frame provider failed.',err);playFrame=null;}
    }
    lastPlayFrame=playFrame;
    let pose=selection.mode==='play'&&playFrame?.pose
      ? adapter.normalise(playFrame.pose,selection.frame)
      : selection.mode==='setup' && adapter.restPose
        ? adapter.restPose(setupDraft.rig)
      : selection.mode==='setup' && adapter.id==='quadruped' && adapter.rig.IDLE_POSE
        ? (()=>{
            const neutral=adapter.rig.clone(adapter.rig.IDLE_POSE);
            for(const key of ['bodyBob','frontBodyLift','rearBodyLift','bodyPitch','neckPitch','headPitch',
              'tailBase','tailMid','tailTip','rnUpper','rnLower','rfUpper','rfLower',
              'fnUpper','fnLower','ffUpper','ffLower','rnDistal','rfDistal','fnDistal','ffDistal'])neutral[key]=0;
            for(const prefix of ['rn','rf','fn','ff'])neutral[prefix+'IkWeight']=0;
            return adapter.normalise(neutral,0);
          })()
        : (playing?evaluateSparsePose(displaySparseClip(),playPhase*16,currentCharacter().family):currentPose());
    if(interactivePose && interactivePoseFrame===selection.frame && selection.mode==='animate' && !playing)
      pose=interactivePose;
    // Props stage: the props module may show the character in an animation.
    if(selection.mode==='setup'&&selection.setupTool==='props'&&typeof setupPoseProvider==='function'){
      try{const p=setupPoseProvider();if(p)pose=adapter.normalise(p,0);}catch(err){console.error('[Anim Lab] Props pose failed.',err);}
    }
    if (selection.mode==='animate' && adapter.id==='quadruped' && selection.clip==='jump') {
      pose = clampJumpPoseToRealGround(pose,phase);
    }
    const sv=previewView(phase,setupDraft.scale,playFrame);
    lastRenderedView = {scale:sv.scale,cx:sv.cx,groundY:sv.groundY};
    ctx.clearRect(0,0,canvas.width,canvas.height);
    const bg=ctx.createLinearGradient(0,0,0,canvas.height);bg.addColorStop(0,'#26333a');bg.addColorStop(1,'#11191e');ctx.fillStyle=bg;ctx.fillRect(0,0,canvas.width,canvas.height);
    const gridView=baseView(1),step=Math.max(28,gridView.scale*.25);
    ctx.save();ctx.strokeStyle='rgba(219,233,228,.055)';ctx.lineWidth=1;
    const x0=((gridView.cx%step)+step)%step;for(let x=x0;x<canvas.width;x+=step){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,canvas.height);ctx.stroke();}for(let x=x0-step;x>0;x-=step){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,canvas.height);ctx.stroke();}
    const y0=((gridView.groundY%step)+step)%step;for(let y=y0;y<canvas.height;y+=step){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(canvas.width,y);ctx.stroke();}for(let y=y0-step;y>0;y-=step){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(canvas.width,y);ctx.stroke();}ctx.restore();
    const underlayArgs={ctx,canvas,pose,adapter,character,view:sv,gridView,project,phase};
    for (const renderer of underlayRenderers.values()) {
      try { renderer(underlayArgs); } catch (err) { console.error('[Anim Lab] Underlay renderer failed.',err); }
    }
    if (typeof underlayDraw === 'function') underlayDraw(underlayArgs);
    drawGroundAndRuler(gridView);
    drawCentreMarker(sv,pose,adapter);
    // A proportion reference belongs to editor/world space, NOT the active
    // character's scale. Camera pan/zoom applies to both, but Setup.Scale
    // changes only the authored character/collider/animation geometry.
    drawReference(gridView);
    // Quick Play's held test box goes among the character's parts (drawHeld,
    // called once by the art renderer at the right place), else on top.
    // Props shown on the character (anim-lab-props.js) go among its parts too.
    const heldArgs={ctx,canvas,pose,adapter,view:sv,gridView,restRig:setupDraft?.rig||displayRestRig(adapter),setup:setupDraft,mode:selection.mode,setupTool:selection.setupTool};
    const heldItems=[];
    const onceOnly=(draw,label)=>{let done=false;return()=>{if(done)return;done=true;try{draw();}catch(err){console.error(`[Anim Lab] ${label} drawer failed.`,err);}};};
    if(selection.mode==='play'&&typeof heldItemDrawer==='function')
      heldItems.push({layer:normaliseHeldItemLayer(setupDraft?.heldItemLayer),draw:onceOnly(()=>heldItemDrawer(heldArgs),'Held item')});
    if(typeof propItemsProvider==='function'){
      try{for(const item of propItemsProvider(heldArgs)||[])heldItems.push({layer:item.layer,draw:onceOnly(item.draw,'Prop')});}
      catch(err){console.error('[Anim Lab] Props failed.',err);}
    }
    const held=heldItems.length?{items:heldItems,draw:()=>{for(const item of heldItems)item.draw();}}:null;
    if(overlays.art) drawRigArt(character,adapter,pose,sv,.99*artOpacity,held);
    if(held) held.draw();
    if(overlays.planes) drawPlanes(adapter,pose,sv);
    if(overlays.collider) drawCollider(sv);
    if(overlays.bones) drawBones(adapter,pose,sv,1);
    drawSelectedMarkers(sv);
    const renderArgs={ctx,canvas,pose,adapter,character,view:sv,project,phase,restRig:displayRestRig(adapter)};
    if (typeof pluginDraw === 'function') pluginDraw(renderArgs);
    for (const renderer of pluginRenderers.values()) {
      try { renderer(renderArgs); } catch (err) { console.error('[Anim Lab] Plugin renderer failed.',err); }
    }
    // The full editor UI does deep save/dirty checks and updates many DOM
    // controls. That is useful after edits but expensive every animation frame.
    if(!skipEditorUi&&(!playbackFrame||performance.now()-lastPlaybackUiTime>140)){
      lastPlaybackUiTime=performance.now();updateUi(pose);
    }
  }

  function updateUi(displayPose = currentPose()) {
    const character=currentCharacter(),adapter=currentAdapter(),dirty=isDirty();
    const modeLabel=selection.mode==='setup'?({atlas:'Atlas',rig:'Rig',art:'Parts',skin:'Skin',props:'Props',body3d:'3D'}[selection.setupTool]||'Setup'):selection.mode==='play'?'Play':'Animate';
    contextEl.textContent=selection.mode==='play'
      ? `${character.label} · Quick Play`
      : `${character.label} · ${clipLabel()} · ${modeLabel}${previewApplies()?' · Preview':''}`;
    readout.textContent=selection.mode==='play'
      ? `${character.label} · QUICK PLAY · current working clips · ${Math.round(view.zoom*100)}%`
      : selection.mode==='setup'
        ? `${character.label} · ${selection.setupTool==='skin' && setupDraft?.artLayout?.assembly?.enabled
            ? (window.AnimLabAssemblySkinInspect?.status?.().preview||'rest').toUpperCase()
            : 'REST'} · ${modeLabel} · ${Math.round(view.zoom*100)}%`
      : playing
        ? `${character.label} · Playing ${clipLabel().toUpperCase()}${previewApplies()?' PREVIEW':''} · ${Math.round(view.zoom*100)}%`
        : `${character.label} · ${clipLabel().toUpperCase()}${previewApplies()?' PREVIEW':''} · Frame ${selection.frame+1} / 16 · ${displayPose?.name || 'Pose'} · ${Math.round(view.zoom*100)}%`;
    dirtyBadge.hidden=!dirty;
    if (saveStateEl) { saveStateEl.textContent = dirty ? 'Unsaved' : 'Saved'; saveStateEl.classList.toggle('dirty', dirty); }
    const atlasSession = selection.mode === 'setup' && selection.setupTool === 'atlas' ? sessionParticipants.get('atlas') : null;
    undoBtn.disabled=!(atlasSession ? atlasSession.canUndo?.() : history.length);
    redoBtn.disabled=!(atlasSession ? atlasSession.canRedo?.() : future.length);discardBtn.disabled=!dirty;saveBtn.disabled=!dirty;
    if (timelineDock) timelineDock.hidden=selection.mode==='setup'||selection.mode==='play';
    scrub.value=String(selection.frame);scrub.disabled=selection.mode!=='animate';prevBtn.disabled=selection.mode!=='animate';nextBtn.disabled=selection.mode!=='animate';playBtn.disabled=selection.mode!=='animate';
    playBtn.textContent=playing?'Pause':'Play';
    characterButtons.forEach(btn=>{const active=btn.dataset.character===selection.characterId;btn.classList.toggle('active',active);btn.setAttribute('aria-pressed',String(active));btn.disabled=selection.mode==='play';});
    clipButtons.forEach(btn=>{const allowed=clipNamesForFamily(character.family).includes(btn.dataset.clip);const active=allowed&&btn.dataset.clip===selection.clip;btn.hidden=!allowed;btn.classList.toggle('active',active);btn.setAttribute('aria-pressed',String(active));btn.disabled=selection.mode!=='animate'||!allowed;});
    modeButtons.forEach(btn=>{const active=btn.dataset.mode===selection.mode;btn.classList.toggle('active',active);btn.setAttribute('aria-pressed',String(active));btn.disabled=btn.dataset.mode==='play'&&!characterProfile(character.family)?.quickPlay;});
    viewButtons.forEach(btn=>{const active=!!overlays[btn.dataset.view];btn.classList.toggle('active',active);btn.setAttribute('aria-pressed',String(active));btn.disabled=selection.mode==='play';});
    scopeEl.textContent=selection.mode==='setup'
      ? `${character.label} setup · Parts and Rig are independent. If you move rig joints, explicitly Rebind before Save; Undo/Discard remain available.`
      : selection.mode==='play'
        ? 'Quick Play tests this character’s current working clips. Movement speeds are a working copy until Save. Biped Idle currently uses a neutral fallback pose.'
        : previewApplies()
          ? `${conversionPreview.label || 'Conversion'} preview · view only until Adopt or Exit Preview.`
          : `${adapter.scope} Smooth clips are evaluated continuously; the 16-frame timeline remains the authoring/key layout.`;
  }

  function notify() {
    const snap = api.getState();
    for (const fn of listeners) { try { fn(snap); } catch (err) { console.error('[Anim Lab] Extension listener failed.',err); } }
  }

  function fitView(redraw=true) {
    // Fit keeps old framing for established sizes, but now also accommodates
    // larger user-authored characters without requiring repeated pinch-outs.
    view.zoom=Math.min(1,2.25/Math.max(0.001,setupDraft.scale));
    view.panX=0;view.panY=0;
    if(redraw){clearInteractionSnapshot();draw();notify();}
  }
  function pointerPos(e){const r=canvas.getBoundingClientRect();return{x:(e.clientX-r.left)*canvas.width/r.width,y:(e.clientY-r.top)*canvas.height/r.height};}
  function currentPreviewViewSnapshot(){
    const phase=playing?playPhase:selection.frame/16;
    return previewView(phase,setupDraft.scale,lastPlayFrame);
  }
  function captureInteractionSnapshot(){
    resize();
    if(!lastRenderedView){
      draw();
    }
    const snap=document.createElement('canvas');
    snap.width=canvas.width;
    snap.height=canvas.height;
    const snapCtx=snap.getContext('2d');
    if(snapCtx)snapCtx.drawImage(canvas,0,0);
    interactionSnapshot={
      image:snap,
      view:lastRenderedView?{scale:lastRenderedView.scale,cx:lastRenderedView.cx,groundY:lastRenderedView.groundY}:currentPreviewViewSnapshot()
    };
  }
  function clearInteractionSnapshot(){
    interactionSnapshot=null;
    gestureRenderQueued=false;
  }
  function renderInteractionSnapshot(){
    gestureRenderQueued=false;
    if(!interactionSnapshot){
      draw();
      return;
    }
    resize();
    const from=interactionSnapshot.view;
    const to=currentPreviewViewSnapshot();
    const k=to.scale/Math.max(0.0001,from.scale||1);
    const tx=to.cx-k*from.cx;
    const ty=to.groundY-k*from.groundY;
    ctx.setTransform(1,0,0,1,0,0);
    ctx.clearRect(0,0,canvas.width,canvas.height);
    const bg=ctx.createLinearGradient(0,0,0,canvas.height);bg.addColorStop(0,'#26333a');bg.addColorStop(1,'#11191e');ctx.fillStyle=bg;ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.save();
    ctx.setTransform(k,0,0,k,tx,ty);
    ctx.drawImage(interactionSnapshot.image,0,0);
    ctx.restore();
    updateUi();
  }
  function scheduleGestureRender(){
    if(gestureRenderQueued)return;
    gestureRenderQueued=true;
    requestAnimationFrame(renderInteractionSnapshot);
  }

  canvas.addEventListener('pointerdown',e=>{
    const pos=pointerPos(e);pointers.set(e.pointerId,pos);canvas.setPointerCapture?.(e.pointerId);playing=false;
    if(pointers.size===1) gesture={type:'pan',start:pos,panX:view.panX,panY:view.panY};
    else if(pointers.size===2){const ps=[...pointers.values()],dx=ps[1].x-ps[0].x,dy=ps[1].y-ps[0].y;gesture={type:'pinch',dist:Math.hypot(dx,dy)||1,zoom:view.zoom,panX:view.panX,panY:view.panY,mid:{x:(ps[0].x+ps[1].x)/2,y:(ps[0].y+ps[1].y)/2}};}
    updateUi();
  });
  canvas.addEventListener('pointermove',e=>{
    if(!pointers.has(e.pointerId))return;const pos=pointerPos(e);pointers.set(e.pointerId,pos);
    if(pointers.size===2){
      if(!gesture||gesture.type!=='pinch'){const ps=[...pointers.values()],dx=ps[1].x-ps[0].x,dy=ps[1].y-ps[0].y;gesture={type:'pinch',dist:Math.hypot(dx,dy)||1,zoom:view.zoom,panX:view.panX,panY:view.panY,mid:{x:(ps[0].x+ps[1].x)/2,y:(ps[0].y+ps[1].y)/2}};}
      if(!interactionSnapshot)captureInteractionSnapshot();
      const ps=[...pointers.values()],dx=ps[1].x-ps[0].x,dy=ps[1].y-ps[0].y,dist=Math.hypot(dx,dy)||1,mid={x:(ps[0].x+ps[1].x)/2,y:(ps[0].y+ps[1].y)/2};
      const old=baseView(setupDraft.scale);old.scale/=Math.max(.0001,view.zoom);old.scale*=gesture.zoom;old.cx=canvas.width*(.5+gesture.panX);old.groundY=canvas.height*(.86+gesture.panY);
      const local=unproject(gesture.mid,old);view.zoom=clamp(gesture.zoom*(dist/gesture.dist),.10,9);const next=baseView(setupDraft.scale);view.panX=(mid.x-local.x*next.scale)/canvas.width-.5;view.panY=(mid.y+local.y*next.scale)/canvas.height-.86;scheduleGestureRender();return;
    }
    if(gesture?.type==='pan'){
      if(!interactionSnapshot)captureInteractionSnapshot();
      view.panX=gesture.panX+(pos.x-gesture.start.x)/canvas.width;view.panY=gesture.panY+(pos.y-gesture.start.y)/canvas.height;scheduleGestureRender();
    }
  });
  function endPointer(e){
    pointers.delete(e.pointerId);
    if(pointers.size===1){
      const [,pos]=[...pointers.entries()][0];
      gesture={type:'pan',start:pos,panX:view.panX,panY:view.panY};
      return;
    }
    gesture=null;
    clearInteractionSnapshot();
    draw();
  }
  canvas.addEventListener('pointerup',endPointer);canvas.addEventListener('pointercancel',endPointer);

  characterButtons.forEach(btn=>btn.addEventListener('click',()=>switchCharacter(btn.dataset.character)));
  clipButtons.forEach(btn=>btn.addEventListener('click',()=>switchClip(btn.dataset.clip)));
  modeButtons.forEach(btn=>btn.addEventListener('click',()=>switchMode(btn.dataset.mode)));
  viewButtons.forEach(btn=>btn.addEventListener('click',()=>toggleOverlay(btn.dataset.view)));
  scrub.addEventListener('input',()=>setFrame(Number(scrub.value)));
  prevBtn.addEventListener('click',()=>setFrame(selection.frame-1));
  nextBtn.addEventListener('click',()=>setFrame(selection.frame+1));
  playBtn.addEventListener('click',()=>{if(selection.mode==='setup')return;playing=!playing;if(playing)playPhase=selection.frame/16;lastAnimTime=performance.now();draw();notify();});
  fitBtn.addEventListener('click',()=>fitView());
  undoBtn.addEventListener('click',undo);redoBtn.addEventListener('click',redo);discardBtn.addEventListener('click',discardCurrent);saveBtn.addEventListener('click',saveCurrent);
  guardSave.addEventListener('click',()=>finishGuard('save'));guardDiscard.addEventListener('click',()=>finishGuard('discard'));guardCancel.addEventListener('click',()=>finishGuard('cancel'));
  const homeLink=document.querySelector('.game-home-button');
  homeLink?.addEventListener('click',e=>{
    if(!isDirty())return;
    e.preventDefault();
    const href=homeLink.href;
    guardNavigation(()=>{window.location.href=href;});
  });
  let resizeFrame=0;
  function scheduleViewportResize(){
    if(resizeFrame)cancelAnimationFrame(resizeFrame);
    resizeFrame=requestAnimationFrame(()=>{resizeFrame=0;draw();});
  }
  window.addEventListener('resize',scheduleViewportResize,{passive:true});
  window.visualViewport?.addEventListener('resize',scheduleViewportResize,{passive:true});
  if(typeof ResizeObserver!=='undefined'){
    const viewportObserver=new ResizeObserver(scheduleViewportResize);
    viewportObserver.observe(canvas.parentElement||canvas);
  }
  window.addEventListener('orientationchange',()=>{
    // iOS Safari reports the old canvas box briefly after rotation.
    scheduleViewportResize();setTimeout(scheduleViewportResize,120);
    setTimeout(scheduleViewportResize,360);
  },{passive:true});
  window.addEventListener('beforeunload',e=>{if(!isDirty())return;e.preventDefault();e.returnValue='';});

  function setPlaying(value) {
    if (selection.mode !== 'animate') return false;
    const next = !!value;
    if (next === playing) return true;
    playing = next;
    if (playing) playPhase = selection.frame / 16;
    lastAnimTime = performance.now();
    draw(); updateUi(); notify();
    return true;
  }

  function setPhase(value, stopPlayback = true) {
    const raw = Number(value);
    if (!Number.isFinite(raw)) return false;
    const phase = ((raw % 1) + 1) % 1;
    playPhase = phase;
    selection.frame = Math.floor(phase * 16) % 16;
    if (stopPlayback) playing = false;
    saveEditorSelection();
    draw(); updateUi(); notify();
    return true;
  }

  function registerSessionParticipant(id, participant) {
    const key = String(id || '').trim();
    if (!key || !participant || typeof participant !== 'object') return () => {};
    sessionParticipants.set(key, participant);
    updateUi();
    return () => {
      if (sessionParticipants.get(key) === participant) sessionParticipants.delete(key);
      updateUi();
    };
  }

  function animate(now) {
    const dt=Math.min(50,Math.max(0,now-lastAnimTime));lastAnimTime=now;
    if(playing&&selection.mode==='animate'){
      const ms=clipDuration();
      // Use real elapsed time for the clip; slower devices must not play
      // slowed-down motion just because a frame takes >50 ms to render.
      const realDt=Math.min(250,Math.max(0,now-(animate._lastPlaybackFrameTime||now)));
      animate._lastPlaybackFrameTime=now;
      playPhase=(playPhase+realDt/ms)%1;
      const nextFrame=Math.floor(playPhase*16)%16,changed=nextFrame!==selection.frame;
      selection.frame=nextFrame;draw(true);
      if(changed&&now-lastPlaybackNotifyTime>135){lastPlaybackNotifyTime=now;notify();}
    } else if(selection.mode==='play') {
      animate._lastPlaybackFrameTime=0;draw(true);
    } else animate._lastPlaybackFrameTime=0;
    requestAnimationFrame(animate);
  }


  function setConversionPreview(clipData, label = 'Conversion') {
    if (selection.mode !== 'animate') return false;
    const family = currentCharacter().family;
    const candidate = normaliseSparseClip(clipData,family,selection.clip,currentFrames());
    conversionPreview = {family,clip:selection.clip,label:String(label||'Conversion'),candidate,frames:compileSparseClip(candidate,family)};
    playing = false;
    hint.textContent = `${conversionPreview.label} preview · no authored data changed`;
    draw(); updateUi(); notify();
    return true;
  }

  function clearConversionPreview() {
    if (!previewApplies()) return false;
    conversionPreview = null;
    playing = false;
    hint.textContent = 'Conversion preview closed · authored keys unchanged';
    draw(); updateUi(); notify();
    return true;
  }

  function adoptConversionPreview(label = 'Adopt conversion preview') {
    if (!previewApplies()) return false;
    const candidate = clone(conversionPreview.candidate);
    conversionPreview = null;
    const changed = editSparseClip(label, clip => {
      clip.source = 'sparse-authored';
      clip.keys = clone(candidate.keys);
    });
    hint.textContent = changed ? 'Conversion adopted into the working copy' : 'Conversion matches the current key track';
    return changed;
  }


  // v199 Character Library: entry creation is based on a known rig-family
  // starter; the art is visibly placeholder imagery until an asset importer
  // is implemented. No game-runtime character selection is advertised yet.
  function getLibraryCharacters(){return libraryEntries.map(entry=>({
    id:entry.id,name:entry.name,family:entry.family,rigFamily:entry.rigFamily||characterProfile(entry.family)?.rigFamily,starter:entry.starter,
    createdAt:entry.createdAt,updatedAt:entry.updatedAt
  }));}
  // A starter's setup (rig, scale, collider…) and animations, fresh copies (for a new character, or
  // a character moved onto the other rig).
  function starterParts(starter){
    const family=STARTERS[starter].family;
    const rig=adapters[family].rig;
    let setup;
    // New quadrupeds start from the exported, working quadruped character supplied
    // 20 October 2026. A bundled, versioned snapshot is deliberately used
    // rather than whatever edits happen to be in built-in quadruped localStorage.
    // Preserve rest, art, inverse-bind, layout, tuning and clips as one unit:
    // mixing any two revisions is how limbs/skins become misregistered.
    const adapterRestRig=value=>adapters.quadruped.normaliseRestRig(value);
    const bundled=family==='quadruped'&&window.AnimLabQuadrupedStarter?.schema==='sidescroll.animlab.character-starter.v1'
      ?window.AnimLabQuadrupedStarter:null;
    if(family==='quadruped'){
      const src=bundled?.setup;
      const rest=adapterRestRig(src?.rig||rig.DEFAULT_REST_RIG);
      setup={scale:clamp(Number(src?.scale)||Number(rig.DEFAULT_SCALE)||1.71,SETUP_SCALE_MIN,SETUP_SCALE_MAX),
        walkSpeed:clamp(Number(src?.walkSpeed)||Number(rig.DEFAULT_WALK_SPEED)||1.15,MOVE_WALK_SPEED_MIN,MOVE_WALK_SPEED_MAX),
        runSpeed:clamp(Number(src?.runSpeed)||Number(rig.DEFAULT_RUN_SPEED)||2.85,MOVE_RUN_SPEED_MIN,MOVE_RUN_SPEED_MAX),
        collider:rig.normalizedCollider(src?.collider||rig.DEFAULT_COLLIDER),
        rig:rest,
        artRestRig:adapterRestRig(src?.artRestRig||rest),
        skinBindRig:adapterRestRig(src?.skinBindRig||rest),
        artLayout:normaliseArtLayout(adapters.quadruped,src?.artLayout||null),
        skinTuning:normaliseSkinTuning(src?.skinTuning||null),
        baselineId:rig.AUTHORING_BASELINE_ID};
    }else{
      setup={scale:1,walkSpeed:1.15,runSpeed:2.85,collider:rig.normalizedCollider(rig.loadCollider())};
    }
    const sparseClips={};
    const pristine=defaultBank(rig,family);
    for(const clip of clipNamesForFamily(family)){
      const snapshot=family==='quadruped'?(bundled?.sparseClips?.[clip]||rig.AUTHORED_SPARSE_CLIPS?.[clip]):null;
      // Each clip is deep-copied into the new character, never linked to the
      // immutable starter bundle or to the built-in quadruped's authored keys.
      sparseClips[clip]=snapshot
        ? normaliseSparseClip(clone(snapshot),family,clip,pristine[clip])
        : importSparseClip(pristine[clip],family,clip);
    }
    return {family,setup,sparseClips};
  }
  function createLibraryCharacter(name,starter='quadruped',prepare=null){
    const displayName=safeCharacterName(name);
    if(!displayName || !STARTERS[starter] || libraryEntries.length>=24 || selection.mode==='play')return false;
    if(isDirty()){hint.textContent='Save or discard current edits before creating a character.';return false;}
    const family=STARTERS[starter].family;
    const id='user-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8);
    const time=new Date().toISOString();
    const {setup,sparseClips}=starterParts(starter);
    const entry={id,name:displayName,starter,family,rigFamily:STARTERS[starter].rigFamily,setup,sparseClips,createdAt:time,updatedAt:time};
    if(typeof prepare==='function'){try{prepare(id,entry);}catch(err){console.error('[Anim Lab] Cannot prepare character:',err);return false;}}
    try{storeLibrary([...libraryEntries,entry]);}
    catch(err){console.error('[Anim Lab] Cannot create character:',err);alert('Character could not be saved. Check available device storage.');return false;}
    CHARACTERS.push({id,label:displayName,family,starter,library:true,atlas:STARTERS[starter].atlas});
    initialiseLibraryClips(entry);loadAtlas(id);
    selection.characterId=id;selection.frame=0;playing=false;playPhase=0;conversionPreview=null;
    selection.mode='setup';selection.setupTool='atlas';
    setupDraft=defaultSetupFor(id);
    saveEditorSelection();fitView(false);resetCheckpoint();draw();notify();
    hint.textContent=`${displayName} created from the ${family==='quadruped'?'Quadruped':'Biped'} starter. Other characters are unchanged.`;
    return id;
  }
  // Copy as the other rig (30 Nov): a new library character on the other family's starter rig and
  // animations, keeping the original's Atlas (its image and every cut-out part) and its parts as
  // placed, without their rig links (bone targets and skin weights belong to the old rig's bones).
  // The original is left exactly as it was.
  function copyLibraryCharacterAs(id){
    const source=libraryEntry(id);
    if(!source||isDirty()||selection.mode==='play')return false;
    const starter=source.family==='quadruped'?'biped':'quadruped';
    const suffix=starter==='biped'?' (Biped)':' (Quadruped)';
    const name=safeCharacterName(`${source.name}`.slice(0,40-suffix.length)+suffix)||safeCharacterName(starter);
    const DOC_KEY='sidescroll.animlab.atlas-docs.v1';
    return createLibraryCharacter(name,starter,(newId,entry)=>{
      let map=null;try{map=JSON.parse(localStorage.getItem(DOC_KEY)||'null');}catch(_){}
      const doc=map?.characters?.[id];
      if(doc){map.characters[newId]=clone(doc);localStorage.setItem(DOC_KEY,JSON.stringify(map));}
      carryPartsOnto(source,entry);
    });
  }
  // Duplicate (30 Nov): any character, built-in ones too, copied whole into a new character you
  // made — setup (rig, parts, skin, props), animations and the Atlas (same stored image). Roles stay
  // with the original; the copy goes in the same category.
  function duplicateCharacter(id){
    const character=CHARACTERS.find(item=>item.id===id);
    if(!character||isDirty()||selection.mode==='play'||libraryEntries.length>=24)return false;
    const source=libraryEntry(id);
    const newId='user-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8);
    const time=new Date().toISOString();
    const baseName=source?.name||character.label||'Character';
    const name=safeCharacterName(`${String(baseName).slice(0,35)} copy`)||'Character copy';
    let entry;
    if(source)entry={...clone(source),id:newId,name,createdAt:time,updatedAt:time};
    else{
      const src=characterCopySource(id),family=character.family;
      if(!src||!STARTERS[family])return false;
      const sparseClips={};
      for(const clip of clipNamesForFamily(family))
        sparseClips[clip]=Array.isArray(src.sparseClips?.[clip]?.keys)?src.sparseClips[clip]:clone(sparseBanks[family][clip]);
      entry={id:newId,name,starter:family,family,rigFamily:STARTERS[family].rigFamily,setup:clone(src.setup||{}),sparseClips,
        ...(src.extraClips&&Object.keys(src.extraClips).length?{extraClips:src.extraClips}:{}),
        ...(src.animationNames&&Object.keys(src.animationNames).length?{animationNames:src.animationNames}:{}),
        ...(src.slotAnimations&&Object.keys(src.slotAnimations).length?{slotAnimations:src.slotAnimations}:{}),
        legacyAtlasSource:src.legacyAtlasSource||null,...(src.art?{art:src.art}:{}),createdAt:time,updatedAt:time};
    }
    const DOC_KEY='sidescroll.animlab.atlas-docs.v1';
    try{
      let map=null;try{map=JSON.parse(localStorage.getItem(DOC_KEY)||'null');}catch(_){}
      if(map?.characters?.[id]){map.characters[newId]=clone(map.characters[id]);localStorage.setItem(DOC_KEY,JSON.stringify(map));}
      storeLibrary([...libraryEntries,entry]);
    }catch(err){console.error('[Anim Lab] Duplicate failed:',err);alert('The copy could not be saved. Check available device storage.');return false;}
    const category=Registry?.find?.(id)?.category;
    if(category)try{Registry.setCategory(newId,category);}catch(_){}
    CHARACTERS.push({id:newId,label:name,family:entry.family,starter:entry.starter,library:true,atlas:entry.art||STARTERS[entry.starter].atlas});
    initialiseLibraryClips(entry);loadAtlas(newId);
    selection.characterId=newId;selection.frame=0;playing=false;playPhase=0;conversionPreview=null;
    rigEditChoice=null;clipEditChoices.clear();pendingClipLinks.clear();
    if(!clipExists(newId,selection.clip))selection.clip='walk';
    setupDraft=defaultSetupFor(newId);
    saveEditorSelection();fitView(false);resetCheckpoint();draw();notify();
    hint.textContent=`${name} made from ${baseName}. ${baseName} is unchanged.`;
    return newId;
  }
  // Parts as placed, without the rig links that belong to the old rig's bones.
  function carryPartsOnto(source,entry){
    const assembly=source.setup?.artLayout?.assembly;
    if(!assembly||!Array.isArray(assembly.instances)||!assembly.instances.length)return;
    const instances=assembly.instances.map(({boneTarget,skinBinding,...rest})=>clone(rest));
    entry.setup.artLayout=normaliseArtLayout(adapters[entry.family],{...(entry.setup.artLayout||{}),assembly:{enabled:assembly.enabled===true,instances}});
  }
  // Change rig (30 Nov): a character you made, moved onto the other rig family in place (the Rig
  // stage's template list offers both rigs). It keeps its id, name, roles, Atlas and parts as placed
  // (minus rig links); the rig, animations and skin start again from that rig's starter. Saved at once.
  function changeLibraryCharacterRig(id,templateId){
    const source=libraryEntry(id),template=RigTemplates?.get(templateId);
    if(!source||!template||isDirty()||selection.mode==='play')return false;
    const starter=template.family;
    if(!STARTERS[starter]||starter===source.family)return false;
    const {family,setup,sparseClips}=starterParts(starter);
    const entry={id,name:source.name,starter,family,rigFamily:STARTERS[starter].rigFamily,setup,sparseClips,
      createdAt:source.createdAt,updatedAt:new Date().toISOString()};
    carryPartsOnto(source,entry);
    try{storeLibrary(libraryEntries.map(item=>item.id===id?entry:item));}
    catch(err){console.error('[Anim Lab] Rig change failed:',err);return false;}
    const c=CHARACTERS.find(item=>item.id===id);
    if(c)Object.assign(c,{family,starter,atlas:STARTERS[starter].atlas});
    delete customSparseBanks[id];delete customSampleBanks[id];delete extraAnimations[id];atlases.delete(id);
    initialiseLibraryClips(entry);loadAtlas(id);
    rigEditChoice=null;clipEditChoices.clear();pendingClipLinks.clear();conversionPreview=null;
    if(!clipExists(id,selection.clip))selection.clip='walk';
    if(selection.setupTool==='props'&&!propsStageFits(family))selection.setupTool='rig';
    if(selection.setupTool==='body3d'&&!body3dFits(family))selection.setupTool='rig';
    selection.frame=0;playPhase=0;playing=false;
    setupDraft=defaultSetupFor(id);
    saveEditorSelection();fitView(false);resetCheckpoint();draw();notify();
    // A template other than the rig's own starter: link to it too (a normal, unsaved rig change).
    if(rigLink().id!==template.id)useRigTemplate(template.id);
    else hint.textContent=`${source.name} is now a ${starter==='biped'?'Biped':'Quadruped'} · fit the parts in Parts and Skin`;
    return true;
  }
  // Everything needed to start a NEW library character from this one (Character
  // Library > Import > Add as copy). Built-in characters are expressed in the
  // same library-entry shape as custom ones, using their saved setup and clips.
  function characterCopySource(id) {
    const character=CHARACTERS.find(item=>item.id===id);
    if(!character)return null;
    const entry=libraryEntry(id);
    const animations=animationCopy(id);
    if(entry)return clone({name:entry.name,starter:entry.starter,setup:entry.setup,
      sparseClips:entry.sparseClips,legacyAtlasSource:entry.legacyAtlasSource,...(entry.art?{art:entry.art}:{}),...animations});
    return clone({name:character.label,starter:character.family,
      setup:defaultSetupFor(id),...animationCopy(id),
      legacyAtlasSource:setupMap[id]?.legacyAtlasSource||null,
      ...(character.family==='biped'?{art:characterArt('biped',character.atlas)}:{})});
  }
  function importLibraryCharacterDocument(raw) {
    if(isDirty() || selection.mode==='play' || libraryEntries.length>=24)return false;
    const document=raw && typeof raw==='object'?raw:null;
    const entry=document?.character;
    if(document?.schema!=='animlab.character-handoff.v1' || !entry || !STARTERS[entry.starter]
       || !safeCharacterName(entry.name) || !entry.setup || typeof entry.setup!=='object'
       || !entry.sparseClips || typeof entry.sparseClips!=='object')return false;
    const family=STARTERS[entry.starter].family;
    const adapter=adapters[family];
    const clips={};
    for(const clip of clipNamesForFamily(family)){
      // Files from before C3b have no biped Idle: it starts from the default.
      if(!Array.isArray(entry.sparseClips[clip]?.keys)){
        if(family==='biped'&&clip==='idle'){clips[clip]=clone(sparseBanks.biped.idle);continue;}
        return false;
      }
      clips[clip]=normaliseSparseClip(entry.sparseClips[clip],family,clip,banks[family][clip]);
    }
    // Extra animations (not in a slot) and animation names (C3b).
    const extraClips={};
    for(const [key,extra] of Object.entries(entry.extraClips&&typeof entry.extraClips==='object'?entry.extraClips:{}).slice(0,48)){
      if(!/^clip-[a-z0-9-]{3,60}$/.test(key)||!Array.isArray(extra?.clip?.keys))continue;
      extraClips[key]={name:safeCharacterName(extra.name)||'Animation',basedOn:clipNamesForFamily(family).includes(extra.basedOn)?extra.basedOn:null,
        clip:normaliseSparseClip(extra.clip,family,key,banks[family][extra.basedOn]||banks[family].walk)};
    }
    const slotAnimations={};
    for(const [slot,key] of Object.entries(entry.slotAnimations&&typeof entry.slotAnimations==='object'?entry.slotAnimations:{}))
      if((BUILT_IN_SLOTS.includes(slot)||window.SideScrollActionSlots?.SLOT_ID?.test(slot))&&(key===null||clipNamesForFamily(family).includes(key)||extraClips[key]))
        slotAnimations[slot]=key;
    const animationNames={};
    for(const [key,value] of Object.entries(entry.animationNames&&typeof entry.animationNames==='object'?entry.animationNames:{}))
      if(clipNamesForFamily(family).includes(key)&&safeCharacterName(value))animationNames[key]=safeCharacterName(value);
    let setup;
    if(family==='quadruped'){
      const rig=adapter.normaliseRestRig(entry.setup.rig);
      setup={
        scale:clamp(Number(entry.setup.scale)||1,SETUP_SCALE_MIN,SETUP_SCALE_MAX),
        walkSpeed:clamp(Number(entry.setup.walkSpeed)||Number(QuadrupedRig.DEFAULT_WALK_SPEED)||1.15,MOVE_WALK_SPEED_MIN,MOVE_WALK_SPEED_MAX),
        runSpeed:clamp(Number(entry.setup.runSpeed)||Number(QuadrupedRig.DEFAULT_RUN_SPEED)||2.85,MOVE_RUN_SPEED_MIN,MOVE_RUN_SPEED_MAX),
        collider:adapter.normaliseCollider(entry.setup.collider),rig,
        artRestRig:adapter.normaliseRestRig(entry.setup.artRestRig||rig),
        skinBindRig:adapter.normaliseRestRig(entry.setup.skinBindRig||rig),
        artLayout:normaliseArtLayout(adapter,entry.setup.artLayout),
        skinTuning:normaliseSkinTuning(entry.setup.skinTuning),baselineId:QuadrupedRig.AUTHORING_BASELINE_ID
      };
    }else{
      setup={scale:clamp(Number(entry.setup.scale)||1,SETUP_SCALE_MIN,SETUP_SCALE_MAX),
        walkSpeed:clamp(Number(entry.setup.walkSpeed)||1.15,MOVE_WALK_SPEED_MIN,MOVE_WALK_SPEED_MAX),
        runSpeed:clamp(Math.max(Number(entry.setup.runSpeed)||2.85,(Number(entry.setup.walkSpeed)||1.15)+.20),MOVE_RUN_SPEED_MIN,MOVE_RUN_SPEED_MAX),
        collider:adapter.normaliseCollider(entry.setup.collider)};
    }
    const id='user-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8);
    const time=new Date().toISOString();
    const imported={id,name:safeCharacterName(entry.name),family,rigFamily:STARTERS[entry.starter].rigFamily,starter:entry.starter,
      setup,sparseClips:clips,
      ...(Object.keys(extraClips).length?{extraClips}:{}),...(Object.keys(animationNames).length?{animationNames}:{}),
      ...(Object.keys(slotAnimations).length?{slotAnimations}:{}),
      legacyAtlasSource:entry.legacyAtlasSource?.schema==='animlab.legacy-atlas-sources.v1'
        ? clone(entry.legacyAtlasSource) : null,
      ...(characterArt(entry.starter,entry.art)?{art:characterArt(entry.starter,entry.art)}:{}),
      createdAt:time,updatedAt:time};
    try{storeLibrary([...libraryEntries,imported]);}
    catch(err){console.error('[Anim Lab] Import write failed.',err);return false;}
    CHARACTERS.push({id,label:imported.name,family,starter:imported.starter,library:true,atlas:imported.art||STARTERS[imported.starter].atlas});
    initialiseLibraryClips(imported);loadAtlas(id);
    selection.characterId=id;selection.frame=0;playing=false;playPhase=0;conversionPreview=null;
    selection.mode='setup';selection.setupTool='atlas';
    setupDraft=defaultSetupFor(id);
    saveEditorSelection();fitView(false);resetCheckpoint();draw();notify();
    return id;
  }
  function renameLibraryCharacter(id,name){
    const entry=libraryEntry(id),displayName=safeCharacterName(name);
    if(!entry||!displayName||isDirty()||selection.mode==='play')return false;
    try{storeLibrary(libraryEntries.map(item=>item.id===id?{...item,name:displayName,updatedAt:new Date().toISOString()}:item));}
    catch(err){console.error('[Anim Lab] Rename failed:',err);return false;}
    const c=CHARACTERS.find(item=>item.id===id);if(c)c.label=displayName;
    draw();notify();return true;
  }
  function deleteLibraryCharacter(id){
    if(!libraryEntry(id)||isDirty()||selection.mode==='play')return false;
    const next=libraryEntries.filter(item=>item.id!==id);
    try{storeLibrary(next);}catch(err){console.error('[Anim Lab] Delete failed:',err);return false;}
    const index=CHARACTERS.findIndex(c=>c.id===id);
    if(index>=0)CHARACTERS.splice(index,1);
    delete customSparseBanks[id];delete customSampleBanks[id];atlases.delete(id);
    if(selection.characterId===id)selectFallbackCharacter(id);
    draw();notify();return true;
  }
  // After the open character is deleted: open the Default player (or the first
  // character still listed).
  function selectFallbackCharacter(removedId){
    const next=[Registry?.defaultPlayer(),...CHARACTERS.map(c=>c.id)].find(cid=>cid&&cid!==removedId&&characterVisible(cid))||'char-1';
    selection.characterId=next;setupDraft=defaultSetupFor(next);
    selection.clip='walk';selection.mode='animate';selection.setupTool='rig';selection.frame=0;
    playing=false;conversionPreview=null;saveEditorSelection();fitView(false);resetCheckpoint();
  }
  // Every character is renamed and deleted the same way. Library characters own
  // their entry; other characters' names live in the registry, and deleting one
  // hides it (its data is shared storage). A character with a role can't be deleted.
  function renameCharacter(id,name){
    if(libraryEntry(id))return renameLibraryCharacter(id,name);
    if(isDirty()||selection.mode==='play'||!Registry?.renameOriginal(id,name))return false;
    const c=CHARACTERS.find(item=>item.id===id);if(c)c.label=Registry.name(id);
    draw();notify();return true;
  }
  function deleteCharacter(id){
    if(!Registry?.canDelete(id)||isDirty()||selection.mode==='play')return false;
    if(libraryEntry(id))return deleteLibraryCharacter(id)&&Registry.forget(id);
    if(!Registry.hideOriginal(id))return false;
    if(selection.characterId===id)selectFallbackCharacter(id);
    draw();notify();return true;
  }
  const api = {
    version:'1.0.199',
    getLibraryCharacters,
    getCharacterCapabilities:()=>clone(characterProfile()),
    characterCopySource,
    importLibraryCharacterDocument,
    createLibraryCharacter,
    copyLibraryCharacterAs,
    duplicateCharacter,
    changeLibraryCharacterRig,
    renameLibraryCharacter,
    deleteLibraryCharacter,
    renameCharacter,
    deleteCharacter,
    selectCharacter:id=>switchCharacter(id),
    // Renderer-only read path: no JSON cloning or dirty/history scan each
    // animation frame. Consumers MUST NOT mutate returned references.
    peekArtRenderState:()=>({characterId:selection.characterId,family:currentCharacter().family,
      mode:selection.mode,setupTool:selection.setupTool,setup:setupDraft,rig:currentAdapter().rig}),
    getState:() => ({
      character:clone(currentCharacter()), family:currentCharacter().family, capabilities:clone(characterProfile()), characterId:selection.characterId,
      clip:selection.clip, mode:selection.mode, setupTool:selection.setupTool, frame:selection.frame, phase:playing?playPhase:selection.frame/16, playing, dirty:isDirty(),
      pose:clone(selection.mode==='play'&&lastPlayFrame?.pose?lastPlayFrame.pose:currentPose()), setup:clone(setupDraft), overlays:clone(overlays),
      sparseClip:clone(currentSparseClip()), preview:previewApplies()?{label:conversionPreview.label,candidate:clone(conversionPreview.candidate)}:null,
      rig:currentAdapter().rig, adapterId:currentAdapter().id, offsetAllKeys
    }),
    setOffsetAllKeys,
    getDefaultPose:() => clone(currentAdapter().defaultPose(selection.clip,selection.frame)),
    navigateAuthorStage,
    choose,
    rigTemplateState,
    useRigTemplate,
    makeRigUnique,
    saveRigAsTemplate,
    setRigEditListener:fn=>{rigEditListener=typeof fn==='function'?fn:null;},
    clipTemplateState,
    animationList:()=>clone(animationList()),
    createAnimation, newAnimationStarts,
    renameAnimation,
    deleteAnimation,
    setSlotAnimation,
    slotList:()=>clone(slotList()),
    selectClip:name=>switchClip(name),
    libraryAnimations, addLibraryAnimation, animationManagerData, setSlotAnimationFor, addLibraryAnimationFor,
    duplicateCharacterAnimation, deleteCharacterAnimation, makeAnimationOwn, duplicateLibraryAnimation, renameCharacterAnimation, addAnimationToLibrary, openAnimation,
    removeLibraryAnimation:id=>{const ok=!!AnimationTemplates?.remove(id);if(ok)notify();return ok;},
    renameLibraryAnimation:(id,name)=>{const ok=!!AnimationTemplates?.rename(id,name);if(ok)notify();return ok;},
    useClipTemplate,
    makeClipUnique,
    saveClipAsTemplate,
    setClipEditListener:fn=>{clipEditListener=typeof fn==='function'?fn:null;},
    setClipEditChoice:choice=>{if(['template','unique'].includes(choice))clipEditChoices.set(clipChoiceKey(),choice);else clipEditChoices.delete(clipChoiceKey());},
    setRigEditChoice:choice=>{rigEditChoice=['template','unique'].includes(choice)?choice:null;},
    undo,
    setSetupTool:id=>{
      const next=['art','skin','atlas','props','body3d'].includes(id)?id:'rig';
      if(next==='props'&&!propsStageFits(currentCharacter().family))return false;
      if(next==='body3d'&&!body3dFits(currentCharacter().family))return false;
      if(next!=='rig'&&next!=='atlas'&&next!=='props'&&next!=='body3d'&&!supportsRestBinding(currentAdapter()))return false;
      if(selection.setupTool===next)return true;
      selection.setupTool=next;saveEditorSelection();draw();updateUi();notify();return true;
    },
    // Parts editor's precision pad needs the actual canvas-pixels-per-local-unit
    // scale even when the Atlas assembly renderer supersedes the legacy overlay.
    // Previously that overlay stopped publishing a view and pad drags could
    // interpret a single screen pixel as one whole character unit.
    getPreviewView:()=>{
      const v=currentPreviewViewSnapshot();
      return {scale:v.scale,cx:v.cx,groundY:v.groundY,flipX:v.flipX||1};
    },
    getArtLayoutDescriptor:()=>clone(artLayoutDescriptor(currentAdapter())),
    normaliseArtLayout:value=>clone(normaliseArtLayout(currentAdapter(),value)),
    edit,
    editSparseClip,
    beginTransaction,
    previewPoseDrag,
    commitPoseDrag,
    cancelPoseDrag,
    previewTransaction,
    commitTransaction,
    cancelTransaction,
    getSparseClip:()=>clone(currentSparseClip()),
    getSparseClipFor:(clipName,family=currentCharacter().family)=>{
      const name=String(clipName||'');
      return clone((family===currentCharacter().family&&customSparseBanks[selection.characterId]?.[name]) || sparseBanks?.[family]?.[name] || null);
    },
    evaluateClip:(clipName,phase,family=currentCharacter().family)=>{
      // Slot names play the animation assigned to that slot for this character.
      const asked=String(clipName||'');
      const name=family===currentCharacter().family&&BUILT_IN_SLOTS.includes(asked)?(slotAnimation(selection.characterId,asked)||asked):asked;
      const clip=(family===currentCharacter().family && customSparseBanks[selection.characterId]?.[name]) || sparseBanks?.[family]?.[name];
      if(!clip)return null;
      return clone(evaluateSparsePose(clip,(((Number(phase)||0)%1)+1)%1*16,family));
    },
    getCompiledFrames:()=>clone(currentFrames()),
    getLegacySamples:()=>clone(legacySamplesAtOpen[currentCharacter().family][selection.clip]),
    compileSparseClip:clipData=>compileSparseClip(normaliseSparseClip(clipData,currentCharacter().family,selection.clip,currentFrames()),currentCharacter().family),
    evaluateSparsePose:(clipData,frame)=>evaluateSparsePose(normaliseSparseClip(clipData,currentCharacter().family,selection.clip,currentFrames()),frame,currentCharacter().family),
    getAuthoringPose:()=>clone(evaluateSparsePose(currentSparseClip(),selection.frame,currentCharacter().family,{resolveContacts:false})),
    getJumpAuthoringLift:phase=>jumpAuthoringLift(phase),
    isJumpClip:name=>isJumpClip(name),
    jumpTiming:()=>jumpTiming(displaySparseClip()),
    // Lift-off / landing of the animation the Jump action plays (Quick Play).
    jumpTimingOf:()=>{
      const name=slotAnimation(selection.characterId,'jump')||'jump';
      return jumpTiming(customSparseBanks[selection.characterId]?.[name]||sparseBanks[currentCharacter().family]?.[name]);
    },
    setConversionPreview,
    clearConversionPreview,
    adoptConversionPreview,
    setFrame,
    setPhase,
    setPlaying,
    setHint:text=>{hint.textContent=String(text||'');},
    subscribe:fn=>{if(typeof fn==='function'){listeners.add(fn);return()=>listeners.delete(fn);}return()=>{};},
    registerSessionParticipant,
    setPlayFrameProvider:fn=>{playFrameProvider=typeof fn==='function'?fn:null;lastPlayFrame=null;draw();},
    // Quick Play's held test box: fn({ctx,pose,view,gridView,restRig,setup}).
    setHeldItemDrawer:fn=>{heldItemDrawer=typeof fn==='function'?fn:null;},
    // Props (anim-lab-props.js): items to draw among the parts, and the pose
    // the Props stage shows (null = rest pose).
    setPropItemsProvider:fn=>{propItemsProvider=typeof fn==='function'?fn:null;draw();},
    setSetupPoseProvider:fn=>{setupPoseProvider=typeof fn==='function'?fn:null;draw();},
    drawPlaybackFrame:()=>draw(true),
    project:(pt,view)=>project(pt,view),
    redraw:()=>{draw();notify();},
    refreshSessionUI:()=>updateUi(),
    redrawOnly:()=>draw(),
    setOverlay:(name,value)=>{if(name in overlays){overlays[name]=!!value;draw();updateUi();notify();}},
    getOverlay:name=>!!overlays[name],
    setArtOpacity:value=>{artOpacity=clamp(Number(value)||0,0,1);draw();},
    getArtOpacity:()=>artOpacity,
    setSelectedMarkers:markers=>{selectedMarkers=Array.isArray(markers)?markers.filter(p=>Number.isFinite(p?.x)&&Number.isFinite(p?.y)).map(clone):[];draw();},
    setUnderlayRenderer:fn=>{underlayDraw=typeof fn==='function'?fn:null;draw();},
    registerUnderlayRenderer:(id,fn)=>{
      const key=String(id||'').trim();
      if(!key||typeof fn!=='function')return()=>{};
      underlayRenderers.set(key,fn);draw();
      return()=>{if(underlayRenderers.get(key)===fn)underlayRenderers.delete(key);draw();};
    },
    setPluginRenderer:fn=>{pluginDraw=typeof fn==='function'?fn:null;draw();},
    registerPluginRenderer:(id,fn)=>{
      const key=String(id||'').trim();
      if(!key||typeof fn!=='function')return()=>{};
      pluginRenderers.set(key,fn);draw();
      return()=>{if(pluginRenderers.get(key)===fn)pluginRenderers.delete(key);draw();};
    },
    registerArtRenderer:(id,fn)=>{
      const key=String(id||'').trim();
      if(!key||typeof fn!=='function')return()=>{};
      artRenderers.set(key,fn);draw();
      return()=>{if(artRenderers.get(key)===fn)artRenderers.delete(key);draw();};
    },
    geometry:pose=>currentAdapter().rig.geometry(pose||currentPose(),displayRestRig()),
    // A joint's path over the clip being edited: 64 samples plus the 16 frames;
    // cached until the clip, rig or joint changes.
    samplePath:point=>{
      const clip=displaySparseClip(),restRig=displayRestRig(),family=currentCharacter().family,adapter=currentAdapter();
      if(pathCache&&pathCache.clip===clip&&pathCache.restRig===restRig&&pathCache.point===point)return pathCache.result;
      const at=f=>adapter.rig.geometry(evaluateSparsePose(clip,f,family),restRig)?.[point];
      const result={points:Array.from({length:64},(_,i)=>at(i/4)).filter(Boolean),frames:Array.from({length:16},(_,f)=>at(f)).filter(Boolean)};
      pathCache={clip,restRig,point,result};return result;
    },
    normalisePose:pose=>normaliseCurrentFrame(pose),
    getStaticReference:()=>clone(currentStaticReference()),
    setStaticReference,
    clamp,
    fitView,
    save:saveCurrent,
    discard:discardCurrent
  };
  window.AnimLabCore = Object.freeze(api);

  resetCheckpoint();
  draw(); notify(); requestAnimationFrame(animate);
})();
