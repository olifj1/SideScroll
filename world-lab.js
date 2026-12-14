(() => {
  'use strict';
  const projectUrl = window.SideScrollProject?.url || (url => url); // projects.js: keeps ?project= on navigation

  // SideScroll v1.0.140: Terrain Surface timeline shows the real A -> B material crossfade inside blend ranges.

  const STORAGE = {
    elements:'sidescroll.world-elements.v1',
    pending:'sidescroll.world-lab.pending-puzzle-moves.v1',
    groupMoves:'sidescroll.world-lab.pending-world-group-moves.v1',
    puzzleState:'sidescroll.puzzle-groups.state.v1',
    puzzleStarts:'sidescroll.puzzle-groups.starts.v1',
    puzzleLibrary:'sidescroll.puzzle-groups.library.v1',
    puzzleWorkshop:'sidescroll.puzzle-groups.workshop.v1',
    puzzleExclusions:'sidescroll-puzzle-exclusions-v1',
    inventory:'sidescroll.inventory.v1',
    collectables:'sidescroll.collectibles.setup.v1',
    terrain:'sidescroll.terrain-sections.v1',
    player:'sidescroll.player.position.v1',
    playerHints:'sidescroll-player-hints-v1',
    scene:'sidescroll.scene.v1',
    playerStart:'sidescroll.world.player-start.v1',
    assetBehaviours:'sidescroll.asset-behaviours.v1',
    assetCollisions:'sidescroll.asset-collisions.v1',
    assetClimbPaths:'sidescroll.asset-climb-paths.v1',
    assetMechanisms:'sidescroll.asset-mechanisms.v3',
    assetSockets:'sidescroll.asset-sockets.v1',
    assetStates:'sidescroll.asset-states.v1',
    assetLayout:'sidescroll.asset-layout.v1',
    cameraTune:'sidescroll-camera-tune-v1',
    cameraFollow:'sidescroll-camera-follow-v1',
    renderFog:'sidescroll.render.fog.v1',
    renderPost:'sidescroll.render.post.v1',
    audio:'sidescroll.audio.settings.v1',
    conceptLab:'ss-concept-lab-state-v1',
    designLab:'sidescroll-design-doc-working-v2',
    designLabLegacy:'sidescroll-design-doc-working-v1',
    animClips:'gamehub.walklab.anim.v6',
    animWalk:'gamehub.walklab.anim.v4',
    biomes:'sidescroll.biomes.v1',
    terrainSurfaces:'sidescroll.terrain-surfaces.v1'
  };
  const Seq=window.SideScrollSequences||null;
  const AssetLib=window.SideScrollAssetLibrary||null;

  const SECTION_LENGTH = 10;
  const RANGE_SNAP = 1;
  // v1.0.78: World Lab is an authoring canvas, not a view clipped to current content.
  // Keep a generous future runway and extend it automatically as the user pans right.
  const WORLD_MIN_SPAN = 300;
  const WORLD_EXTEND_STEP = 200;
  // The old baked game design (baked-game-design.js) was retired on 7 Nov 2026:
  // built-in content now comes from project-defaults-data.js via localStorage.
  const baked = {};
  const puzzleConfig = window.SideScrollPuzzleConfig || { groups:{}, markers:[] };
  const RANGE_TYPES = new Set(['biome-region','biome-transition','dressing-group','audio-zone','vfx-zone']);
  const TYPE_TRACK = {
    'biome-region':'legacy',
    'biome-transition':'legacy',
    'dressing-group':'dressing',
    'explicit-dressing':'dressing',
    'landmark':'other',
    'story-node':'other',
    'camera-node':'other',
    'checkpoint':'other',
    'audio-zone':'other',
    'vfx-zone':'other'
  };
  const TYPE_LABEL = {
    'biome-region':'Biome Region',
    'biome-transition':'Biome Transition',
    'dressing-group':'Dressing Group',
    'explicit-dressing':'Explicit Dressing',
    'landmark':'Terraform Machine / Landmark',
    'story-node':'Story Trigger',
    'camera-node':'Camera Sequence Node',
    'checkpoint':'Spawn / Checkpoint',
    'audio-zone':'Audio Zone',
    'vfx-zone':'VFX / Anomaly Zone'
  };


  // v1.0.90: continuous biome system.  Environmental assets have exactly one
  // biome owner or are Global / Unbound.  Only two biome datasets may be active
  // at a time; transition weights are complementary and always sum to 100%.
  const BIOME_DEFS = {
    woodland:{id:'woodland',label:'Woodland',colour:'#799c72'},
    mountain:{id:'mountain',label:'Mountain',colour:'#9a8669'}
  };
  const BUILTIN_BIOME_IDS = Object.keys(BIOME_DEFS);
  const GLOBAL_BIOME_OWNER = 'global';
  const BIOME_ASSET_CATALOG = [
    ...['tree01','tree02','tree03','tree04','tree05','tree06','tree07','tree08'].map((name,i)=>({name,label:`Tree ${i+1}`,category:'Large tree',owner:'woodland',density:1.42,max:3})),
    ...['ground01','ground02','ground03','ground04','ground05','ground06','ground07','ground08','ground09','ground10','ground11','ground12'].map((name,i)=>({name,label:`Ground ${i+1}`,category:i===8||i===9?'Rock / ground':'Grass / foliage',owner:'woodland',density:[5.6,4.7,4.5,4.3,3.0,4.5,3.0,2.2,3.4,1.5,4.9,3.9][i],max:[9,8,8,8,5,8,5,4,6,3,8,7][i]})),
    {name:'mountain-climb-rock-01',label:'Climb Rock · Prototype',category:'Climbable feature',owner:'global',density:0,max:0},
    ...['mountain-cliff-01','mountain-cliff-02','mountain-cliff-03','mountain-cliff-04'].map((name,i)=>({name,label:`Cliff ${String(i+1).padStart(2,'0')}`,category:'Climbable feature',owner:'global',density:0,max:0})),
    ...['mountain-rock-01','mountain-rock-02','mountain-rock-03','mountain-rock-04'].map((name,i)=>({name,label:`Mountain Rock ${i+1}`,category:'Rock dressing',owner:'mountain',density:[3.0,2.5,1.8,2.4][i],max:[5,4,3,4][i]})),
    ...['mountain-tree-01','mountain-tree-02'].map((name,i)=>({name,label:`Scrub Tree ${i+1}`,category:'Small tree',owner:'mountain',density:[0.8,0.6][i],max:2})),
    ...['mountain-grass-01','mountain-grass-02','mountain-grass-03'].map((name,i)=>({name,label:`Dry Grass ${i+1}`,category:'Dry grass',owner:'mountain',density:[5.0,3.5,3.0][i],max:[8,6,5][i]}))
  ];
  const BIOME_ASSET_BY_NAME = new Map(BIOME_ASSET_CATALOG.map(item=>[item.name,item]));
  const DEFAULT_BIOME_CURVE = {y1:1/3,y2:2/3};
  const DEFAULT_STREAM_PADDING = {preload:12,unload:12};

  const TERRAIN_SURFACE_DEFS = {
    'woodland-dirt':{id:'woodland-dirt',label:'Woodland Dirt',colour:'#7f6b54',preview:'terrain-dirt.png?v=1.0.62',description:'Existing SideScroll dirt surface. Kept as the default so existing terrain does not change.'},
    'woodland-soil':{id:'woodland-soil',label:'Woodland Soil',colour:'#8b7355',preview:'terrain-surface-woodland-soil.png?v=1.0.139',description:'Painterly woodland earth with small stones, sparse muted growth and organic debris.'},
    'village-cobble':{id:'village-cobble',label:'Village Cobble',colour:'#827967',preview:'terrain-surface-village-cobble.png?v=1.0.139',description:'Worn irregular village cobbles with earth-filled gaps and restrained moss.'},
    'rocky-ground':{id:'rocky-ground',label:'Rocky Gravel',colour:'#807662',preview:'terrain-surface-rocky-gravel.png?v=1.0.139',description:'Compact rocky gravel with dense pebbles and fractured stone.'},
    'mountain-trail':{id:'mountain-trail',label:'Mountain Trail',colour:'#9b7a4d',preview:'terrain-surface-mountain-trail.png?v=1.0.139',description:'Dry ochre upland trail with exposed rock and sparse straw/olive growth.'},
    'wetland-mud':{id:'wetland-mud',label:'Wetland Mud',colour:'#5f513a',preview:'terrain-surface-wetland-mud.png?v=1.0.139',description:'Dark soft mud with damp patches, embedded stones and dead marsh growth.'},
    'pale-gravel':{id:'pale-gravel',label:'Pale Gravel',colour:'#aaa18f',preview:'terrain-surface-pale-gravel.png?v=1.0.139',description:'Pale barren gravel for sparse exposed or moonlike terrain.'},
    'snow-ground':{id:'snow-ground',label:'Snow Ground',colour:'#c3ccd0',preview:'terrain-surface-snow-ground.png?v=1.0.139',description:'Muted trampled snow with exposed grit, stones and occasional dry grass.'}
  };

  const state = {
    minX:-20,
    maxX:300,
    scale:10,
    selected:null,
    drag:null,
    playheadX:null,
    elements:loadElements(),
    biomes:loadBiomeState(),
    terrainSurfaces:loadTerrainSurfaceState(),
    pending:loadJson(STORAGE.pending,{}),
    groupMoves:loadJson(STORAGE.groupMoves,{}),
    userLibrary:null,
    puzzleState:null,
    puzzleStarts:null,
    terrain:null,
    scene:null,
    terrainExpanded:false,
    history:[],
    puzzles:[],
    worldGroups:[]
  };

  const $ = id => document.getElementById(id);
  const els = {
    status:$('wl-status'),
    world:$('wl-world'),
    scroll:$('wl-scroll'),
    sectionGrid:$('wl-section-grid'),
    ruler:$('wl-ruler'),
    trackBiome:$('wl-track-biome'),
    trackSurface:$('wl-track-surface'),
    trackSection:$('wl-track-section'),
    trackTerrainNear:$('wl-track-terrain-near'),
    trackTerrainFarA:$('wl-track-terrain-far-a'),
    trackTerrainFarB:$('wl-track-terrain-far-b'),
    terrainToggle:$('wl-terrain-toggle'),
    terrainLinkHeight:$('wl-link-height'),
    trackPuzzle:$('wl-track-puzzle'),
    trackGroups:$('wl-track-groups'),
    trackSequences:$('wl-track-sequences'),
    startLine:$('wl-start-line'),
    startFlag:$('wl-start-flag'),
    trackDressing:$('wl-track-dressing'),
    trackOther:$('wl-track-other'),
    playerLine:$('wl-player-line'),
    playhead:$('wl-playhead'),
    playheadPosition:$('wl-playhead-position'),
    playFromHere:$('wl-play-from-here'),
    selection:$('wl-selection'),
    zoom:$('wl-zoom'),
    zoomValue:$('wl-zoom-value'),
    min:$('wl-min'),
    max:$('wl-max'),
    fit:$('wl-fit'),
    undo:$('wl-undo'),
    refresh:$('wl-refresh'),
    dataToggle:$('wl-data-toggle'),
    dataMenu:$('wl-data-menu'),
    dataClose:$('wl-data-close'),
    dataScrim:$('wl-data-scrim'),
    importBtn:$('wl-import'),
    resetWorld:$('wl-reset-world'),
    importFile:$('wl-import-file'),
    newType:$('wl-new-type'),
    newLabel:$('wl-new-label'),
    newStart:$('wl-new-start'),
    newEnd:$('wl-new-end'),
    newOwner:$('wl-new-owner'),
    addElement:$('wl-add-element'),
    biomeManage:$('wl-biome-manage'),
    biomeNew:$('wl-biome-new'),
    profileNewMain:$('wl-profile-new-main'),
    biomeOpen:$('wl-biome-open'),
    biomeProfileButtons:$('wl-biome-profile-buttons'),
    biomeFrom:$('wl-biome-from'),
    biomeTo:$('wl-biome-to'),
    biomeToProfile:$('wl-biome-to-profile'),
    biomeStart:$('wl-biome-start'),
    biomeEnd:$('wl-biome-end'),
    biomeAdd:$('wl-add-biome-transition'),
    biomeSummary:$('wl-biome-summary'),
    surfaceDefault:$('wl-surface-default'),
    surfaceFrom:$('wl-surface-from'),
    surfaceTo:$('wl-surface-to'),
    surfaceStart:$('wl-surface-start'),
    surfaceEnd:$('wl-surface-end'),
    surfaceAdd:$('wl-add-surface-transition'),
    surfaceSummary:$('wl-surface-summary'),
    surfaceLibrary:$('wl-surface-library'),
    surfaceDefaultPreview:$('wl-surface-default-preview'),
    surfaceDefaultPreviewLabel:$('wl-surface-default-preview-label'),
    surfaceTargetPreview:$('wl-surface-target-preview'),
    surfaceTargetPreviewLabel:$('wl-surface-target-preview-label'),
    toast:$('wl-toast')
  };


  function init(){
    bindUi();
    refreshGameData();
    fitWorld(true);
    render();
    window.addEventListener('pageshow',()=>{refreshGameData();render();});
    document.addEventListener('visibilitychange',()=>{if(!document.hidden){refreshGameData();render();}});
  }

  function bindUi(){
    els.zoom.addEventListener('input',()=>{state.scale=Number(els.zoom.value)||10;render();});
    els.min.addEventListener('change',()=>{
      state.minX=number(els.min.value,state.minX);
      if(state.maxX<=state.minX+20)state.maxX=state.minX+20;
      syncViewInputs();render();
    });
    els.max.addEventListener('change',()=>{
      state.maxX=number(els.max.value,state.maxX);
      if(state.maxX<=state.minX+20)state.maxX=state.minX+20;
      syncViewInputs();render();
    });
    els.fit.addEventListener('click',()=>fitWorld(false));
    els.undo?.addEventListener('click',undoLast);
    bindPinchZoom();
    els.scroll.addEventListener('scroll', maybeExtendWorldOnScroll, {passive:true});
    els.refresh.addEventListener('click',()=>{refreshGameData();fitWorld(false);toast('Game data refreshed.');});
    els.terrainToggle?.addEventListener('click',()=>{state.terrainExpanded=!state.terrainExpanded;render();});
    els.terrainLinkHeight?.addEventListener('change',()=>{
      const terrain=normaliseTerrainState(state.terrain);
      terrain.linkSubsequent=!!els.terrainLinkHeight.checked;
      state.terrain=terrain;
      saveJson(STORAGE.terrain,terrain);
      renderSelection();
    });
    els.playFromHere.addEventListener('click',playFromHere);
    bindPlayheadDrag();
    bindStartDrag();

    els.dataToggle.addEventListener('click',()=>{els.dataMenu.hidden?openDataMenu():closeDataMenu();});
    els.dataClose.addEventListener('click',closeDataMenu);
    els.dataScrim.addEventListener('click',closeDataMenu);
    document.addEventListener('keydown',event=>{if(event.key==='Escape')closeDataMenu();});
    els.importBtn.addEventListener('click',()=>els.importFile.click());
    els.importFile.addEventListener('change',importCompleteGameDesign);
    els.resetWorld.addEventListener('click',()=>{
      if(confirm('Clear all World Elements? Puzzle placement is not affected.')){
        state.elements=[];
        saveElements();
        state.selected=null;
        render();
      }
    });
    els.addElement.addEventListener('click',addElement);
    els.biomeStart?.addEventListener('input',syncBiomeAddPreview);
    els.biomeTo?.addEventListener('change',()=>{refreshBiomeToProfileOptions();syncBiomeAddPreview();});
    els.biomeToProfile?.addEventListener('change',syncBiomeAddPreview);
    els.biomeManage?.addEventListener('change',()=>refreshBiomeLibraryUi({preferredManage:els.biomeManage.value}));
    els.biomeNew?.addEventListener('click',createBiome);
    els.profileNewMain?.addEventListener('click',()=>{
      const id=els.biomeManage?.value||state.biomes.defaultBiome;
      createBiomeProfile(id,{sourceProfile:'default',duplicate:false});
    });
    els.biomeOpen?.addEventListener('click',()=>{
      const id=els.biomeManage?.value||state.biomes.defaultBiome;
      select('biome-profile',biomeProfileKey(id,'default'));
    });
    els.biomeAdd?.addEventListener('click',addBiomeTransition);
    els.surfaceDefault?.addEventListener('change',()=>{
      pushHistory('Change default terrain surface');
      state.terrainSurfaces.defaultSurface=els.surfaceDefault.value;
      state.terrainSurfaces=normaliseTerrainSurfaceState(state.terrainSurfaces);
      saveTerrainSurfaceState();render();toast(`Default surface → ${surfaceLabel(state.terrainSurfaces.defaultSurface)}.`);
    });
    els.surfaceStart?.addEventListener('input',syncSurfaceAddPreview);
    els.surfaceTo?.addEventListener('change',()=>{syncSurfaceAddPreview();renderSurfaceLibrary();});
    els.surfaceAdd?.addEventListener('click',addTerrainSurfaceTransition);
    refreshBiomeLibraryUi();
    syncBiomeAddPreview();
    refreshTerrainSurfaceUi();
  }

  function openDataMenu(){
    els.dataMenu.hidden=false;
    els.dataScrim.hidden=false;
    els.dataToggle.setAttribute('aria-expanded','true');
  }

  function closeDataMenu(){
    els.dataMenu.hidden=true;
    els.dataScrim.hidden=true;
    els.dataToggle.setAttribute('aria-expanded','false');
  }

  function refreshGameData(){
    state.elements = loadElements();
    state.biomes = loadBiomeState();
    state.terrainSurfaces = loadTerrainSurfaceState();
    state.userLibrary = normaliseLibrary(loadJson(STORAGE.puzzleLibrary, baked?.puzzles?.localLibrary || {groups:{},templates:{},markers:[]}));
    state.puzzleState = loadJson(STORAGE.puzzleState,{});
    state.puzzleStarts = loadJson(STORAGE.puzzleStarts,baked?.puzzles?.savedStarts || {});
    state.pending = loadJson(STORAGE.pending,{});
    state.groupMoves = loadJson(STORAGE.groupMoves,{});
    state.terrain = normaliseTerrainState(loadJson(STORAGE.terrain,{}));
    state.scene = normaliseSceneState(loadJson(STORAGE.scene,{added:[],overrides:{},worldGroups:[],worldGroupTemplates:[]}));
    state.puzzles = buildPuzzleMarkers();
    state.worldGroups = buildWorldGroupEntries();
    state.seqData = Seq ? Seq.load() : {events:[],templates:[],placed:[]};
    state.sequences = buildSequenceEntries();
    state.playerStart = loadPlayerStart();

    if(!Number.isFinite(state.playheadX)){
      const savedPlayer=loadJson(STORAGE.player,null);
      state.playheadX=Number.isFinite(Number(savedPlayer?.x))?Number(savedPlayer.x):0;
    }

    if(els.terrainLinkHeight)els.terrainLinkHeight.checked=state.terrain.linkSubsequent!==false;
    const pendingCount=Object.keys(state.pending||{}).length;
    const assetCount=sceneDressingEntries().length;
    const groupCount=state.worldGroups.length;
    const groupMoveCount=Object.keys(state.groupMoves||{}).length;
    const transitionCount=state.biomes?.transitions?.length||0;
    const surfaceTransitionCount=state.terrainSurfaces?.transitions?.length||0;
    els.status.textContent=`${state.puzzles.length} puzzles · ${groupCount} World Group${groupCount===1?'':'s'} · ${(state.sequences||[]).length} sequence${(state.sequences||[]).length===1?'':'s'} · ${transitionCount} biome/profile transition${transitionCount===1?'':'s'} · ${surfaceTransitionCount} surface blend${surfaceTransitionCount===1?'':'s'} · ${state.elements.filter(e=>TYPE_TRACK[e.type]!=='legacy').length} World Elements${assetCount?` · ${assetCount} standalone world asset${assetCount===1?'':'s'}`:''}${pendingCount||groupMoveCount?` · ${pendingCount+groupMoveCount} queued move${pendingCount+groupMoveCount===1?'':'s'}`:''}`;
    refreshBiomeLibraryUi();
    syncBiomeAddPreview();
    refreshTerrainSurfaceUi();
    syncUndoUi();
  }


  function defaultBiomeProfile(id){
    const assets={};
    for(const asset of BIOME_ASSET_CATALOG){
      if(asset.owner===id)assets[asset.name]={density:Number(asset.density)||0,max:Math.max(0,Math.round(Number(asset.max)||0))};
    }
    return{id:'default',label:'Default',assets};
  }

  function defaultBiomeState(){
    const assetOwners={};
    const profiles={};
    for(const id of BUILTIN_BIOME_IDS)profiles[id]={default:defaultBiomeProfile(id)};
    for(const asset of BIOME_ASSET_CATALOG)assetOwners[asset.name]=asset.owner;
    return {
      version:3,
      defs:Object.fromEntries(Object.entries(BIOME_DEFS).map(([id,def])=>[id,{...def,builtIn:true}])),
      defaultBiome:'woodland',
      defaultProfile:'default',
      maxActiveBiomes:2,
      stream:{...DEFAULT_STREAM_PADDING},
      transitions:[],
      assetOwners,
      profiles
    };
  }

  function sanitiseBiomeId(value){
    return String(value||'biome').trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')||'biome';
  }

  function sanitiseProfileId(value){
    return String(value||'profile').trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')||'profile';
  }

  function normaliseProfileAssets(rawAssets,biomeId,assetOwners,fallbackAssets={}){
    const assets={};
    for(const asset of BIOME_ASSET_CATALOG){
      if(assetOwners[asset.name]!==biomeId)continue;
      const entry=rawAssets?.[asset.name]||fallbackAssets?.[asset.name]||asset;
      assets[asset.name]={
        density:RigClamp(number(entry?.density,asset.density||0),0,100),
        max:Math.max(0,Math.round(number(entry?.max,asset.max||0)))
      };
    }
    return assets;
  }

  // Near-side rows (set in the game's editor; near-rows.js) are kept as they are.
  function nearRowsOf(profile){
    const rows=window.SideScrollNearRows?.normalise(profile?.nearRows);
    return rows?{nearRows:rows}:(profile?.nearRows?{nearRows:clone(profile.nearRows)}:{});
  }

  function normaliseBiomeState(raw){
    const defaults=defaultBiomeState();
    const src=raw&&typeof raw==='object'?clone(raw):{};

    const defs=Object.fromEntries(Object.entries(BIOME_DEFS).map(([id,def])=>[id,{...def,builtIn:true}]));
    const rawDefs=src.defs&&typeof src.defs==='object'?src.defs:{};
    for(const [rawId,rawDef] of Object.entries(rawDefs)){
      if(!rawDef||typeof rawDef!=='object')continue;
      const id=sanitiseBiomeId(rawDef.id||rawId);
      if(BIOME_DEFS[id])continue;
      defs[id]={
        id,
        label:String(rawDef.label||rawId||'Biome').slice(0,60),
        colour:String(rawDef.colour||'#7d8b91'),
        builtIn:false
      };
    }
    const biomeIds=Object.keys(defs);

    const out={
      version:3,
      defs,
      defaultBiome:defs[src.defaultBiome]?src.defaultBiome:defaults.defaultBiome,
      defaultProfile:'default',
      maxActiveBiomes:2,
      stream:{
        preload:RigClamp(number(src?.stream?.preload,defaults.stream.preload),0,80),
        unload:RigClamp(number(src?.stream?.unload,defaults.stream.unload),0,80)
      },
      transitions:[],
      assetOwners:{...defaults.assetOwners,...(src.assetOwners&&typeof src.assetOwners==='object'?src.assetOwners:{})},
      profiles:{}
    };

    for(const asset of BIOME_ASSET_CATALOG){
      const owner=out.assetOwners[asset.name];
      if(owner!==GLOBAL_BIOME_OWNER&&!defs[owner])out.assetOwners[asset.name]=asset.owner;
    }

    for(const id of biomeIds){
      out.profiles[id]={};
      const rawBiome=src?.profiles?.[id];
      const builtinFallback=defaults.profiles?.[id]?.default?.assets||{};

      if(rawBiome?.assets&&typeof rawBiome.assets==='object'){
        out.profiles[id].default={
          id:'default',
          label:String(rawBiome.label||'Default'),
          assets:normaliseProfileAssets(rawBiome.assets,id,out.assetOwners,builtinFallback),
          ...nearRowsOf(rawBiome)
        };
      }else if(rawBiome&&typeof rawBiome==='object'){
        for(const [rawId,profile] of Object.entries(rawBiome)){
          if(!profile||typeof profile!=='object')continue;
          const pid=rawId==='default'?'default':sanitiseProfileId(rawId);
          out.profiles[id][pid]={
            id:pid,
            label:String(profile.label||(pid==='default'?'Default':rawId)).slice(0,60),
            assets:normaliseProfileAssets(profile.assets,id,out.assetOwners,builtinFallback),
            ...nearRowsOf(profile)
          };
        }
      }

      if(!out.profiles[id].default){
        out.profiles[id].default={
          id:'default',
          label:'Default',
          assets:normaliseProfileAssets(null,id,out.assetOwners,builtinFallback)
        };
      }

      for(const profile of Object.values(out.profiles[id])){
        profile.assets=normaliseProfileAssets(profile.assets,id,out.assetOwners,out.profiles[id].default.assets);
      }
    }

    const requestedDefault=String(src.defaultProfile||'default');
    out.defaultProfile=out.profiles[out.defaultBiome]?.[requestedDefault]?requestedDefault:'default';

    const rawTransitions=Array.isArray(src.transitions)?src.transitions:[];
    const transitions=rawTransitions.map((item,index)=>{
      const start=snapTo(number(item?.startX,100+index*80),RANGE_SNAP);
      const end=Math.max(start+RANGE_SNAP,snapTo(number(item?.endX,start+30),RANGE_SNAP));
      const fallbackTo=biomeIds.find(id=>id!==out.defaultBiome)||out.defaultBiome;
      const to=defs[item?.to]?item.to:fallbackTo;
      const rawToProfile=String(item?.toProfile||'default');
      return{
        id:String(item?.id||uniqueId('biome')),
        from:defs[item?.from]?item.from:out.defaultBiome,
        fromProfile:String(item?.fromProfile||'default'),
        to,
        toProfile:out.profiles[to]?.[rawToProfile]?rawToProfile:'default',
        startX:start,endX:end,
        curve:{
          y1:RigClamp(number(item?.curve?.y1,DEFAULT_BIOME_CURVE.y1),0,1),
          y2:RigClamp(number(item?.curve?.y2,DEFAULT_BIOME_CURVE.y2),0,1)
        }
      };
    }).sort((a,b)=>a.startX-b.startX);

    let current={biome:out.defaultBiome,profile:out.defaultProfile};
    let previousEnd=-Infinity;
    for(const item of transitions){
      if(item.startX<previousEnd+RANGE_SNAP)item.startX=previousEnd+RANGE_SNAP;
      if(item.endX<item.startX+RANGE_SNAP)item.endX=item.startX+Math.max(20,RANGE_SNAP);

      item.from=current.biome;
      item.fromProfile=out.profiles[current.biome]?.[current.profile]?current.profile:'default';
      if(!out.profiles[item.to]?.[item.toProfile])item.toProfile='default';

      if(item.to===item.from&&item.toProfile===item.fromProfile){
        const altProfile=Object.keys(out.profiles[item.to]||{}).find(pid=>pid!==item.fromProfile);
        if(altProfile)item.toProfile=altProfile;
        else{
          const altBiome=biomeIds.find(id=>id!==item.from)||item.from;
          item.to=altBiome;item.toProfile='default';
        }
      }

      current={biome:item.to,profile:item.toProfile};
      previousEnd=item.endX;
      out.transitions.push(item);
    }
    return out;
  }

  function loadBiomeState(){return normaliseBiomeState(loadJson(STORAGE.biomes,null));}
  function saveBiomeState(){
    state.biomes=normaliseBiomeState(state.biomes);
    saveJson(STORAGE.biomes,state.biomes);
    const assetCount=sceneDressingEntries().length,transitionCount=state.biomes?.transitions?.length||0,surfaceTransitionCount=state.terrainSurfaces?.transitions?.length||0;
    if(els.status)els.status.textContent=`${state.puzzles.length} puzzles · ${transitionCount} biome/profile transition${transitionCount===1?'':'s'} · ${surfaceTransitionCount} surface blend${surfaceTransitionCount===1?'':'s'} · ${state.elements.filter(e=>TYPE_TRACK[e.type]!=='legacy').length} World Elements${assetCount?` · ${assetCount} placed world asset${assetCount===1?'':'s'}`:''}`;
    refreshBiomeLibraryUi();
    syncBiomeAddPreview();
    syncUndoUi();
  }

  // A surface the author imported: its picture is on this device (indexeddb) until published, then a file in assets/ (bundled).
  function cleanSurfaceArt(art){
    if(!art||typeof art!=='object')return null;
    const base={...(Number.isFinite(art.width)?{width:art.width}:{}),...(Number.isFinite(art.height)?{height:art.height}:{})};
    if(art.kind==='indexeddb'&&typeof art.id==='string'&&art.id)return{kind:'indexeddb',id:art.id,...base};
    if(art.kind==='bundled'&&typeof art.file==='string'&&/^[\w.-]+\.png$/.test(art.file))return{kind:'bundled',file:art.file,...base};
    return null;
  }
  function defaultTerrainSurfaceState(){
    return {version:1,defs:clone(TERRAIN_SURFACE_DEFS),defaultSurface:'woodland-dirt',transitions:[]};
  }
  function normaliseTerrainSurfaceState(raw){
    const defaults=defaultTerrainSurfaceState(),src=raw&&typeof raw==='object'?clone(raw):{},defs=clone(TERRAIN_SURFACE_DEFS);
    const rawDefs=src.defs&&typeof src.defs==='object'?src.defs:{};
    for(const [id,def] of Object.entries(rawDefs))if(!defs[id]&&def&&typeof def==='object'){const art=cleanSurfaceArt(def.art);defs[id]={id,label:String(def.label||id).slice(0,60),colour:String(def.colour||'#7d8587'),...(def.plain===true?{plain:true}:{}),...(art?{art}:{})};}
    const ids=Object.keys(defs),out={version:1,defs,defaultSurface:defs[src.defaultSurface]?src.defaultSurface:defaults.defaultSurface,transitions:[]};
    const rawTransitions=(Array.isArray(src.transitions)?src.transitions:[]).map((item,index)=>({item,index,start:snapTo(number(item?.startX,100+index*80),RANGE_SNAP)})).sort((a,b)=>a.start-b.start);
    let previousEnd=-Infinity,current=out.defaultSurface;
    for(let orderIndex=0;orderIndex<rawTransitions.length;orderIndex++){
      const source=rawTransitions[orderIndex],index=source.index,rawItem=source.item||{};let start=source.start;let end=Math.max(start+RANGE_SNAP,snapTo(number(rawItem.endX,start+30),RANGE_SNAP));
      if(start<previousEnd+RANGE_SNAP)start=previousEnd+RANGE_SNAP;if(end<start+RANGE_SNAP)end=start+Math.max(10,RANGE_SNAP);
      let to=defs[rawItem.to]?rawItem.to:ids.find(id=>id!==current)||current;if(to===current)to=ids.find(id=>id!==current)||current;
      const item={id:String(rawItem.id||uniqueId('surface')),from:current,to,startX:start,endX:end};out.transitions.push(item);current=to;previousEnd=end;
    }
    return out;
  }
  function loadTerrainSurfaceState(){return normaliseTerrainSurfaceState(loadJson(STORAGE.terrainSurfaces,null));}
  function saveTerrainSurfaceState(){state.terrainSurfaces=normaliseTerrainSurfaceState(state.terrainSurfaces);saveJson(STORAGE.terrainSurfaces,state.terrainSurfaces);refreshTerrainSurfaceUi();syncSurfaceAddPreview();syncUndoUi();}
  function surfaceDefs(){return state.terrainSurfaces?.defs||TERRAIN_SURFACE_DEFS;} function surfaceIds(){return Object.keys(surfaceDefs());} function surfaceDef(id){return surfaceDefs()[id]||null;} function surfaceLabel(id){return surfaceDef(id)?.label||id||'Surface';} function surfaceColour(id){return surfaceDef(id)?.colour||'#7d8587';} function surfacePreview(id){const def=surfaceDef(id);if(def?.art?.kind==='bundled')return (window.SideScrollAssetPath||(url=>url))(def.art.file);if(def?.art?.kind==='indexeddb')return surfaceArtUrls.get(id)||'';return (window.SideScrollAssetPath||(url=>url))(def?.preview||'');} function surfaceDescription(id){return surfaceDef(id)?.description||'';}
  function surfacePreviewStyle(id){const url=surfacePreview(id),colour=surfaceColour(id);return url?`background-color:${colour};background-image:url('${escapeAttr(url)}')`:`background:${colour}`;}
  function applySurfacePreview(el,labelEl,id){if(!el)return;const url=surfacePreview(id);el.style.backgroundImage=url?`url('${url}')`:'';el.style.backgroundColor=surfaceColour(id);el.title=surfaceDescription(id)||surfaceLabel(id);if(labelEl)labelEl.textContent=surfaceLabel(id);}
  function findSurfaceTransition(id){return state.terrainSurfaces?.transitions?.find(item=>item.id===id)||null;} function surfaceTransitionAt(x){return (state.terrainSurfaces?.transitions||[]).find(item=>x>=item.startX&&x<=item.endX)||null;}
  function surfaceStateBefore(x){let current=state.terrainSurfaces?.defaultSurface||'woodland-dirt';for(const item of state.terrainSurfaces?.transitions||[]){if(x<item.startX)break;if(x<=item.endX)return item.from;current=item.to;}return current;}
  function surfaceStateAt(x){const transition=surfaceTransitionAt(x);if(transition){const t=RigClamp((x-transition.startX)/Math.max(.001,transition.endX-transition.startX),0,1);return{from:transition.from,to:transition.to,t,transition};}const id=surfaceStateBefore(x);return{from:id,to:id,t:0,transition:null};}
  // Imported textures: object URLs for pictures on this device (resolved once, then the library is drawn again).
  const surfaceArtUrls=new Map();
  function resolveSurfaceArtUrls(){
    if(!AssetLib)return;
    for(const id of surfaceIds()){
      const art=surfaceDef(id)?.art;
      if(art?.kind!=='indexeddb'||surfaceArtUrls.has(id))continue;
      surfaceArtUrls.set(id,'');
      AssetLib.artUrl({art}).then(url=>{surfaceArtUrls.set(id,url);renderSurfaceLibrary();applySurfacePreview(els.surfaceDefaultPreview,els.surfaceDefaultPreviewLabel,state.terrainSurfaces.defaultSurface);applySurfacePreview(els.surfaceTargetPreview,els.surfaceTargetPreviewLabel,els.surfaceTo?.value||'');}).catch(()=>surfaceArtUrls.delete(id));
    }
  }
  // A picture → a PNG of at most 1024 px on its longest side (the game tiles it at 1024 anyway) and its average colour.
  function textureFromFile(file){
    return new Promise((resolve,reject)=>{
      if(!file||!/^image\//i.test(file.type||'')&&!/\.(png|jpe?g|webp)$/i.test(file.name||''))return reject(Error('Choose a picture (PNG, JPG or WebP).'));
      const url=URL.createObjectURL(file),image=new Image();
      image.onload=()=>{
        try{
          const k=Math.min(1,1024/Math.max(image.naturalWidth,image.naturalHeight)),w=Math.max(1,Math.round(image.naturalWidth*k)),h=Math.max(1,Math.round(image.naturalHeight*k));
          const c=document.createElement('canvas');c.width=w;c.height=h;c.getContext('2d').drawImage(image,0,0,w,h);
          const t=document.createElement('canvas');t.width=t.height=8;const tx=t.getContext('2d',{willReadFrequently:true});tx.drawImage(image,0,0,8,8);
          const d=tx.getImageData(0,0,8,8).data;let r=0,g=0,b=0;for(let i=0;i<d.length;i+=4){r+=d[i];g+=d[i+1];b+=d[i+2];}
          const n=d.length/4,hex='#'+[r,g,b].map(v=>Math.round(v/n).toString(16).padStart(2,'0')).join('');
          URL.revokeObjectURL(url);
          c.toBlob(blob=>blob?resolve({blob,width:w,height:h,colour:hex}):reject(Error('That picture could not be converted.')),'image/png');
        }catch(error){URL.revokeObjectURL(url);reject(error);}
      };
      image.onerror=()=>{URL.revokeObjectURL(url);reject(Error('That file could not be read as a picture.'));};
      image.src=url;
    });
  }
  const isCustomSurface=id=>!!surfaceDef(id)?.art;
  async function importSurfaceTexture(file){
    if(!AssetLib){alert('Imported pictures are unavailable on this page.');return;}
    try{
      const tex=await textureFromFile(file);
      const art_id=await AssetLib.putArt(tex.blob);
      const id=`custom-${Date.now().toString(36)}-${Math.floor(Math.random()*46655).toString(36)}`;
      const label=String(file.name||'Texture').replace(/\.[^.]+$/,'').replace(/[-_]+/g,' ').trim().slice(0,60)||'Texture';
      state.terrainSurfaces.defs[id]={id,label,colour:tex.colour,description:'Imported texture.',art:{kind:'indexeddb',id:art_id,width:tex.width,height:tex.height}};
      saveTerrainSurfaceState();
      if(els.surfaceTo){els.surfaceTo.value=id;syncSurfaceAddPreview();renderSurfaceLibrary();}
    }catch(error){alert(error.message||String(error));}
  }
  function renderSurfaceManage(){
    const box=$('wl-surface-manage');if(!box)return;
    const id=els.surfaceTo?.value||'';
    if(!isCustomSurface(id)){box.hidden=true;box.replaceChildren();return;}
    box.hidden=false;box.replaceChildren();
    const name=document.createElement('strong');name.textContent=surfaceLabel(id);
    const rename=document.createElement('button');rename.type='button';rename.textContent='Rename';
    rename.addEventListener('click',()=>{const next=prompt('Name for this texture',surfaceLabel(id));if(next&&next.trim()){surfaceDef(id).label=next.trim().slice(0,60);saveTerrainSurfaceState();renderSurfaceLibrary();}});
    const remove=document.createElement('button');remove.type='button';remove.textContent='Remove';
    remove.addEventListener('click',async()=>{
      const used=state.terrainSurfaces.defaultSurface===id||state.terrainSurfaces.transitions.some(t=>t.from===id||t.to===id);
      if(used){alert('This texture is in use: it is the default surface or part of a surface blend. Change those first.');return;}
      if(!confirm(`Remove “${surfaceLabel(id)}”? Its picture is deleted from this device.`))return;
      const art=surfaceDef(id).art;delete state.terrainSurfaces.defs[id];surfaceArtUrls.delete(id);
      if(art.kind==='indexeddb'&&!surfaceIds().some(o=>surfaceDef(o)?.art?.id===art.id))await AssetLib?.deleteArt(art.id).catch(()=>{});
      saveTerrainSurfaceState();
    });
    box.append(name,rename,remove);
  }
  function renderSurfaceLibrary(){if(!els.surfaceLibrary)return;const selected=els.surfaceTo?.value||'';els.surfaceLibrary.innerHTML=surfaceIds().map(id=>{const def=surfaceDef(id);return `<button type="button" class="wl-surface-card${id===selected?' selected':''}" data-surface-id="${escapeAttr(id)}" title="${escapeAttr(surfaceDescription(id)||surfaceLabel(id))}"><span class="wl-surface-card-thumb" style="${surfacePreviewStyle(id)}"></span><span class="wl-surface-card-copy"><strong>${escapeHtml(surfaceLabel(id))}</strong><small>${escapeHtml(surfaceDescription(id))}</small></span></button>`;}).join('');els.surfaceLibrary.querySelectorAll('[data-surface-id]').forEach(button=>button.addEventListener('click',()=>{const id=button.dataset.surfaceId;if(els.surfaceTo&&surfaceDef(id)){els.surfaceTo.value=id;syncSurfaceAddPreview();renderSurfaceLibrary();}}));renderSurfaceManage();}
  $('wl-surface-import')?.addEventListener('click',()=>$('wl-surface-file')?.click());
  $('wl-surface-file')?.addEventListener('change',async event=>{const file=event.target.files?.[0];event.target.value='';if(file)await importSurfaceTexture(file);});
  function refreshTerrainSurfaceUi(){if(!state.terrainSurfaces)return;const ids=surfaceIds();if(els.surfaceDefault){els.surfaceDefault.innerHTML=ids.map(id=>`<option value="${escapeAttr(id)}">${escapeHtml(surfaceLabel(id))}</option>`).join('');els.surfaceDefault.value=surfaceDef(state.terrainSurfaces.defaultSurface)?state.terrainSurfaces.defaultSurface:ids[0];}if(els.surfaceTo){const previous=els.surfaceTo.value;els.surfaceTo.innerHTML=ids.map(id=>`<option value="${escapeAttr(id)}">${escapeHtml(surfaceLabel(id))}</option>`).join('');els.surfaceTo.value=surfaceDef(previous)?previous:(ids.find(id=>id!==state.terrainSurfaces.defaultSurface)||ids[0]);}applySurfacePreview(els.surfaceDefaultPreview,els.surfaceDefaultPreviewLabel,state.terrainSurfaces.defaultSurface);applySurfacePreview(els.surfaceTargetPreview,els.surfaceTargetPreviewLabel,els.surfaceTo?.value||ids[0]);renderSurfaceLibrary();resolveSurfaceArtUrls();}
  function syncSurfaceAddPreview(){if(!els.surfaceSummary)return;const x=number(els.surfaceStart?.value,100),inside=surfaceTransitionAt(x),from=surfaceStateBefore(x),to=els.surfaceTo?.value||from;els.surfaceSummary.textContent=inside?`That start point is already inside ${surfaceLabel(inside.from)} → ${surfaceLabel(inside.to)}. Move it outside the existing blend.`:`${surfaceLabel(from)} is active at ${round(x,1)} m · target: ${surfaceLabel(to)}.`;if(els.surfaceFrom)els.surfaceFrom.value=surfaceLabel(from);applySurfacePreview(els.surfaceTargetPreview,els.surfaceTargetPreviewLabel,to);}
  function addTerrainSurfaceTransition(){const start=snapTo(number(els.surfaceStart?.value,100),RANGE_SNAP),end=Math.max(start+RANGE_SNAP,snapTo(number(els.surfaceEnd?.value,start+20),RANGE_SNAP)),list=state.terrainSurfaces.transitions||[];if(surfaceTransitionAt(start)||surfaceTransitionAt(end-.001)||list.some(t=>start<t.endX&&end>t.startX)){toast('Terrain surface blends cannot overlap.');return;}const from=surfaceStateBefore(start),to=els.surfaceTo?.value;if(!surfaceDef(to)){toast('Choose a valid target surface.');return;}if(to===from){toast('Choose a different target surface.');return;}pushHistory('Add terrain surface transition');const item={id:uniqueId('surface'),from,to,startX:start,endX:end};state.terrainSurfaces.transitions.push(item);state.terrainSurfaces=normaliseTerrainSurfaceState(state.terrainSurfaces);saveTerrainSurfaceState();state.selected={kind:'surface-transition',id:item.id};render();toast(`${surfaceLabel(from)} → ${surfaceLabel(to)} surface blend added.`);}

  function biomeDefs(){return state.biomes?.defs||BIOME_DEFS;}
  function biomeIds(){return Object.keys(biomeDefs());}
  function biomeDef(id){return biomeDefs()[id]||null;}
  function biomeIsBuiltIn(id){return !!BIOME_DEFS[id];}
  function biomeLabel(id){return id===GLOBAL_BIOME_OWNER?'Global / Unbound':(biomeDef(id)?.label||id||'Biome');}
  function biomeColour(id){return biomeDef(id)?.colour||'#7d8b91';}
  function profileRecord(biomeId,profileId='default'){return state.biomes?.profiles?.[biomeId]?.[profileId]||state.biomes?.profiles?.[biomeId]?.default||null;}
  function profileLabel(biomeId,profileId='default'){return profileRecord(biomeId,profileId)?.label||profileId||'Default';}
  function biomeProfileKey(biomeId,profileId='default'){return `${biomeId}::${profileId||'default'}`;}
  function parseBiomeProfileKey(value){
    if(value===GLOBAL_BIOME_OWNER)return{biome:GLOBAL_BIOME_OWNER,profile:null};
    const [biome,profile='default']=String(value||'').split('::');
    return{biome,profile:state.biomes?.profiles?.[biome]?.[profile]?profile:'default'};
  }
  function biomeStateLabel(biomeId,profileId='default'){return `${biomeLabel(biomeId)} / ${profileLabel(biomeId,profileId)}`;}

  function transitionProgress(item,x){
    if(x<=item.startX)return 0;if(x>=item.endX)return 1;
    const t=RigClamp((x-item.startX)/Math.max(.001,item.endX-item.startX),0,1),u=1-t;
    return RigClamp(3*u*u*t*item.curve.y1+3*u*t*t*item.curve.y2+t*t*t,0,1);
  }
  function biomeTransitionAt(x){return (state.biomes?.transitions||[]).find(item=>x>=item.startX&&x<=item.endX)||null;}

  function biomeStatesAt(x){
    let current={biome:state.biomes?.defaultBiome||'woodland',profile:state.biomes?.defaultProfile||'default'};
    for(const item of state.biomes?.transitions||[]){
      if(x<item.startX)return[{...current,weight:1}];
      if(x<=item.endX){
        const t=transitionProgress(item,x);
        return[
          {biome:item.from,profile:item.fromProfile||'default',weight:1-t},
          {biome:item.to,profile:item.toProfile||'default',weight:t}
        ];
      }
      current={biome:item.to,profile:item.toProfile||'default'};
    }
    return[{...current,weight:1}];
  }

  function biomeWeightsAt(x){
    const weights={};
    for(const stateAt of biomeStatesAt(x))weights[stateAt.biome]=(weights[stateAt.biome]||0)+stateAt.weight;
    return weights;
  }
  function dominantBiomeAt(x){
    const states=biomeStatesAt(x);let best=states[0]||{biome:state.biomes.defaultBiome,profile:state.biomes.defaultProfile,weight:1};
    for(const item of states)if(item.weight>best.weight)best=item;
    return best.biome;
  }
  function dominantBiomeStateAt(x){
    const states=biomeStatesAt(x);let best=states[0]||{biome:state.biomes.defaultBiome,profile:state.biomes.defaultProfile,weight:1};
    for(const item of states)if(item.weight>best.weight)best=item;
    return{biome:best.biome,profile:best.profile};
  }
  function biomeStateBefore(x){
    const trans=biomeTransitionAt(x);
    if(trans)return{biome:trans.from,profile:trans.fromProfile||'default'};
    return dominantBiomeStateAt(x-0.001);
  }
  function dominantBiomeBefore(x){return biomeStateBefore(x).biome;}

  function streamWindowForTransition(index){
    const list=state.biomes?.transitions||[];const item=list[index];if(!item)return null;
    const prev=list[index-1]||null,next=list[index+1]||null;
    const gapBefore=prev?Math.max(0,item.startX-prev.endX):Infinity;
    const gapAfter=next?Math.max(0,next.startX-item.endX):Infinity;
    const splitBefore=prev?prev.endX+gapBefore*.5:-Infinity;
    const splitAfter=next?item.endX+gapAfter*.5:Infinity;
    return{
      loadX:Math.max(item.startX-number(state.biomes?.stream?.preload,12),splitBefore),
      unloadX:Math.min(item.endX+number(state.biomes?.stream?.unload,12),splitAfter)
    };
  }
  function loadedBiomesAt(x){
    const list=state.biomes?.transitions||[];
    for(let i=0;i<list.length;i++){
      const item=list[i];
      if(x>=item.startX&&x<=item.endX)return [...new Set([item.from,item.to])];
    }
    const current=dominantBiomeStateAt(x);
    for(let i=0;i<list.length;i++){
      const item=list[i],win=streamWindowForTransition(i);
      if(item.from===item.to)continue;
      if(x>=win.loadX&&x<item.startX&&current.biome===item.from)return [...new Set([item.from,item.to])];
      if(x>item.endX&&x<=win.unloadX&&current.biome===item.to)return [...new Set([item.from,item.to])];
    }
    return[current.biome];
  }
  function biomeOwnerForAsset(name){return state.biomes?.assetOwners?.[name]||BIOME_ASSET_BY_NAME.get(name)?.owner||GLOBAL_BIOME_OWNER;}
  function profileEntry(id,profileId,name){
    // Backwards-compatible two-argument form: profileEntry(biome,name)
    if(name===undefined){name=profileId;profileId='default';}
    const profile=profileRecord(id,profileId);
    if(!profile)return null;
    profile.assets||={};
    if(!profile.assets[name]){
      const def=BIOME_ASSET_BY_NAME.get(name);
      profile.assets[name]={density:Number(def?.density)||0,max:Math.max(0,Math.round(Number(def?.max)||0))};
    }
    return profile.assets[name];
  }

  function uniqueBiomeId(label){
    const defs=biomeDefs(),base=sanitiseBiomeId(label);
    if(!defs[base])return base;
    let i=2;while(defs[`${base}-${i}`])i+=1;return`${base}-${i}`;
  }

  function createBiome(){
    const entered=prompt('New biome name','New Biome');if(entered==null)return;
    const label=String(entered).trim();if(!label)return;
    const id=uniqueBiomeId(label);
    pushHistory('Create biome');
    state.biomes.defs||={};
    state.biomes.defs[id]={id,label:label.slice(0,60),colour:'#7d8b91',builtIn:false};
    state.biomes.profiles||={};
    state.biomes.profiles[id]={default:{id:'default',label:'Default',assets:{}}};
    saveBiomeState();
    refreshBiomeLibraryUi({preferredManage:id,preferredTo:id});
    select('biome-profile',biomeProfileKey(id,'default'));
    toast(`${label} biome created · assign assets, then add profiles as needed.`);
  }

  function biomeIsUsed(id){
    if(state.biomes.defaultBiome===id)return true;
    return (state.biomes.transitions||[]).some(item=>item.from===id||item.to===id);
  }

  function renameBiome(id){
    const def=biomeDef(id);if(!def||biomeIsBuiltIn(id))return;
    const entered=prompt('Biome name',def.label);if(entered==null)return;
    const label=String(entered).trim();if(!label)return;
    pushHistory('Rename biome');
    state.biomes.defs[id].label=label.slice(0,60);
    saveBiomeState();refreshBiomeLibraryUi({preferredManage:id,preferredTo:id});
    render();select('biome-profile',biomeProfileKey(id,'default'));toast('Biome renamed.');
  }

  function deleteBiome(id){
    const def=biomeDef(id);if(!def||biomeIsBuiltIn(id)||biomeIsUsed(id))return;
    const owned=BIOME_ASSET_CATALOG.filter(asset=>biomeOwnerForAsset(asset.name)===id);
    if(!confirm(`Delete ${def.label}?${owned.length?` ${owned.length} assigned asset${owned.length===1?'':'s'} will become Global / Unbound.`:''}`))return;
    pushHistory('Delete biome');
    for(const asset of owned)state.biomes.assetOwners[asset.name]=GLOBAL_BIOME_OWNER;
    delete state.biomes.profiles[id];
    delete state.biomes.defs[id];
    saveBiomeState();refreshBiomeLibraryUi({preferredManage:state.biomes.defaultBiome});
    state.selected=null;render();toast(`${def.label} deleted.`);
  }

  function refreshBiomeLibraryUi({preferredManage=null,preferredTo=null}={}){
    const ids=biomeIds();
    if(els.biomeManage){
      const prev=preferredManage||els.biomeManage.value||state.biomes.defaultBiome;
      els.biomeManage.innerHTML=ids.map(id=>`<option value="${escapeAttr(id)}">${escapeHtml(biomeLabel(id))}</option>`).join('');
      els.biomeManage.value=biomeDef(prev)?prev:state.biomes.defaultBiome;
    }
    if(els.biomeTo){
      const prev=preferredTo||els.biomeTo.value;
      els.biomeTo.innerHTML=ids.map(id=>`<option value="${escapeAttr(id)}">${escapeHtml(biomeLabel(id))}</option>`).join('');
      if(prev&&biomeDef(prev))els.biomeTo.value=prev;
      else{
        const x=number(els.biomeStart?.value,100),from=biomeStateBefore(x);
        els.biomeTo.value=ids.find(id=>id!==from.biome)||from.biome;
      }
    }
    if(els.biomeProfileButtons){
      els.biomeProfileButtons.innerHTML='';
      for(const id of ids){
        const button=document.createElement('button');button.type='button';
        button.dataset.biomeProfile=biomeProfileKey(id,'default');
        button.textContent=`${biomeLabel(id)} Profiles`;
        button.addEventListener('click',()=>select('biome-profile',button.dataset.biomeProfile));
        els.biomeProfileButtons.appendChild(button);
      }
      const global=document.createElement('button');global.type='button';global.dataset.biomeProfile='global';global.textContent='Global / Unbound';
      global.addEventListener('click',()=>select('biome-profile','global'));
      els.biomeProfileButtons.appendChild(global);
    }
    refreshBiomeToProfileOptions();
  }

  function refreshBiomeToProfileOptions(preferred=null){
    if(!els.biomeToProfile||!els.biomeTo)return;
    const biome=els.biomeTo.value;
    const profiles=state.biomes?.profiles?.[biome]||{};
    const previous=preferred||els.biomeToProfile.value;
    els.biomeToProfile.innerHTML=Object.values(profiles).map(profile=>`<option value="${escapeAttr(profile.id)}">${escapeHtml(profile.label)}</option>`).join('');
    if(profiles[previous])els.biomeToProfile.value=previous;
    else if(profiles.default)els.biomeToProfile.value='default';
  }

  function syncBiomeAddPreview(){
    if(!els.biomeStart)return;
    const x=number(els.biomeStart.value,100);
    const inside=biomeTransitionAt(x);
    const from=inside?{biome:inside.from,profile:inside.fromProfile||'default'}:biomeStateBefore(x);
    if(els.biomeFrom)els.biomeFrom.value=inside?'Inside an existing transition':biomeStateLabel(from.biome,from.profile);
    refreshBiomeToProfileOptions();
    if(!inside&&els.biomeTo?.value===from.biome&&els.biomeToProfile?.value===from.profile){
      const alt=Object.keys(state.biomes.profiles?.[from.biome]||{}).find(pid=>pid!==from.profile);
      if(alt)els.biomeToProfile.value=alt;
    }
    if(els.biomeSummary){
      const toBiome=els.biomeTo?.value,toProfile=els.biomeToProfile?.value||'default';
      const loaded=loadedBiomesAt(x).map(biomeLabel).join(' + ');
      els.biomeSummary.textContent=inside
        ? `That start point is already inside ${biomeStateLabel(inside.from,inside.fromProfile)} → ${biomeStateLabel(inside.to,inside.toProfile)}. Move it outside the existing transition.`
        : `${biomeStateLabel(from.biome,from.profile)} is active at ${round(x,1)} m · target: ${biomeStateLabel(toBiome,toProfile)} · loaded asset sets: ${loaded}.`;
    }
  }

  function addBiomeTransition(){
    const start=snapTo(number(els.biomeStart?.value,100),RANGE_SNAP);
    const end=Math.max(start+RANGE_SNAP,snapTo(number(els.biomeEnd?.value,start+30),RANGE_SNAP));
    if(biomeTransitionAt(start)||biomeTransitionAt(end-0.001)||(state.biomes.transitions||[]).some(t=>start<t.endX&&end>t.startX)){
      toast('Biome/profile transitions cannot overlap.');return;
    }
    const from=biomeStateBefore(start);
    const to=els.biomeTo?.value,toProfile=els.biomeToProfile?.value||'default';
    if(!biomeDef(to)||!profileRecord(to,toProfile)){toast('Choose a valid target biome/profile.');return;}
    if(to===from.biome&&toProfile===from.profile){toast('Choose a different biome or a different profile.');return;}
    pushHistory('Add biome/profile transition');
    const item={id:uniqueId('biome'),from:from.biome,fromProfile:from.profile,to,toProfile,startX:start,endX:end,curve:{...DEFAULT_BIOME_CURVE}};
    state.biomes.transitions.push(item);
    state.biomes=normaliseBiomeState(state.biomes);
    saveBiomeState();
    state.selected={kind:'biome-transition',id:item.id};
    render();toast(`${biomeStateLabel(from.biome,from.profile)} → ${biomeStateLabel(to,toProfile)} transition added.`);
  }

  function findBiomeTransition(id){return state.biomes?.transitions?.find(item=>item.id===id)||null;}
  function RigClamp(v,min,max){return Math.max(min,Math.min(max,number(v,min)));}

  function normaliseLibrary(raw){
    const lib=clone(raw)||{};
    lib.groups||={};lib.templates||={};lib.markers||=[];
    const seen=new Set(),out=[];
    for(const m of lib.markers){
      if(!m?.id||!m?.group||!Number.isFinite(Number(m.x))||seen.has(m.id))continue;
      seen.add(m.id);
      out.push({...m,x:Number(m.x),local:true});
    }
    lib.markers=out;
    return lib;
  }

  function normaliseSceneState(raw){
    const scene=raw&&typeof raw==='object'?clone(raw):{};
    scene.added=Array.isArray(scene.added)?scene.added:[];
    scene.overrides=scene.overrides&&typeof scene.overrides==='object'?scene.overrides:{};
    scene.worldGroups=Array.isArray(scene.worldGroups)?scene.worldGroups:[];
    scene.worldGroupTemplates=Array.isArray(scene.worldGroupTemplates)?scene.worldGroupTemplates:[];
    return scene;
  }

  function buildWorldGroupEntries(){
    const scene=state.scene||{added:[],worldGroups:[]},members=scene.added||[];
    return (scene.worldGroups||[]).filter(group=>group?.id).map(group=>{
      const owned=members.filter(item=>item&&!item.deleted&&!item.puzzleInstanceId&&item.worldGroupId===group.id&&Number.isFinite(Number(item.x)));
      let minX=Infinity,maxX=-Infinity;
      for(const item of owned){const half=Math.max(.1,Math.abs(number(item.sx,1)))*.5;minX=Math.min(minX,Number(item.x)-half);maxX=Math.max(maxX,Number(item.x)+half);}
      const actualX=number(group.x,Number.isFinite(minX)?(minX+maxX)*.5:0);
      if(!Number.isFinite(minX)){minX=actualX-.6;maxX=actualX+.6;}
      const queued=state.groupMoves?.[group.id],x=Number.isFinite(Number(queued?.x))?Number(queued.x):actualX,dx=x-actualX;
      const exclusion=group.exclusion&&typeof group.exclusion==='object'?group.exclusion:null;
      return{kind:'world-group',id:String(group.id),label:String(group.label||'World Group'),x,actualX,z:number(group.z,0),minX:minX+dx,maxX:maxX+dx,minLocal:minX-actualX,maxLocal:maxX-actualX,memberCount:owned.length,pending:!!queued,exclusion,templateId:group.templateId||null,raw:group};
    });
  }

  function findWorldGroup(id){return state.worldGroups.find(group=>group.id===id)||null;}

  // Imported assets (asset-library.js) are named by the author; built-in ones by their file name.
  function assetLabel(name){return AssetLib?.get(name)?.label||name||'World asset';}

  function sceneDressingEntries(){
    // World ownership is independent of gameplay capability. A climbable rock,
    // ladder or other interactive environment asset still belongs on the World
    // Lab timeline when it is not owned by a puzzle instance.
    return (state.scene?.added||[])
      .filter(item=>item&&!item.deleted&&!item.puzzleInstanceId&&!item.worldGroupId&&Number.isFinite(Number(item.x)))
      .map(item=>({
        kind:'scene-dressing',
        id:String(item.id||`scene-${item.assetName||'asset'}-${item.x}`),
        label:assetLabel(item.assetName),
        x:Number(item.x),
        z:number(item.z,0),
        sx:Math.max(.1,Math.abs(number(item.sx,1))),
        sy:Math.max(.1,Math.abs(number(item.sy,1))),
        raw:item
      }));
  }

  function buildPuzzleMarkers(){
    const localLabels=new Set(
      state.userLibrary.markers
        .map(m=>(state.userLibrary.groups?.[m.group]?.label||'').trim().toLowerCase())
        .filter(Boolean)
    );
    const builtIns=(puzzleConfig.markers||[]).filter(m=>!localLabels.has((puzzleConfig.groups?.[m.group]?.label||'').trim().toLowerCase()));
    return [...builtIns,...state.userLibrary.markers].map(marker=>{
      const local=state.userLibrary.markers.some(m=>m.id===marker.id);
      const def=state.userLibrary.groups?.[marker.group]||puzzleConfig.groups?.[marker.group]||{};
      const actualX=local?Number(marker.x):number(state.puzzleState?.[marker.id]?.markerX,Number(marker.x)||0);
      const queued=state.pending?.[marker.id];
      const x=Number.isFinite(Number(queued?.x))?Number(queued.x):actualX;
      const start=marker.linkMode==='copy'
        ? state.puzzleStarts?.[marker.id]
        : (state.userLibrary.templates?.[marker.group]||state.puzzleStarts?.[marker.id]);
      const bounds=start?.bounds||def.bounds||null;
      const minLocal=Number.isFinite(Number(bounds?.minX))?Number(bounds.minX):-(Number(def.width)||8)/2;
      const maxLocal=Number.isFinite(Number(bounds?.maxX))?Number(bounds.maxX):(Number(def.width)||8)/2;
      const mods=Array.isArray(start?.worldModifiers)?start.worldModifiers:[];
      return {
        kind:'puzzle',id:marker.id,group:marker.group,label:def.label||marker.group,
        x,actualX,local,minX:x+minLocal,maxX:x+maxLocal,minLocal,maxLocal,pending:!!queued,worldModifiers:mods
      };
    });
  }

  function modifierEntries(){
    const list=[];
    for(const puzzle of state.puzzles){
      (puzzle.worldModifiers||[]).forEach((mod,index)=>{
        if(!mod||typeof mod!=='object')return;
        const type=String(mod.type||'modifier');
        const centre=puzzle.x+number(mod.centerX,number(mod.x,0));
        const width=Math.max(0.2,number(mod.width,number(mod.settings?.width,type==='river'?4.8:0.8)));
        const startX=centre-width/2;
        const endX=centre+width/2;
        list.push({
          id:`${puzzle.id}:${index}`,
          kind:'modifier',
          index,
          type,
          puzzleId:puzzle.id,
          puzzleLabel:puzzle.label,
          ownerRole:mod.ownerRole||'',
          centre,
          width,
          startX,
          endX,
          relativeCenter:number(mod.centerX,number(mod.x,0)),
          raw:mod
        });
      });
    }
    return list;
  }

  function fitWorld(initial){
    const values=[];
    for(const p of state.puzzles)values.push(p.minX,p.maxX,p.x);
    for(const g of state.worldGroups)values.push(g.minX,g.maxX,g.x);
    for(const e of state.elements)if(TYPE_TRACK[e.type]!=='legacy')values.push(number(e.startX,0),number(e.endX,e.startX));
    for(const t of state.biomes?.transitions||[])values.push(number(t.startX,0),number(t.endX,t.startX));
    for(const d of sceneDressingEntries())values.push(d.x-d.sx*.5,d.x+d.sx*.5);
    for(const m of modifierEntries())values.push(m.startX,m.endX);
    if(Number.isFinite(state.playheadX))values.push(state.playheadX);
    const lo=values.length?Math.min(...values):-10;
    const hi=values.length?Math.max(...values):100;
    state.minX=Math.floor((lo-15)/10)*10;
    state.maxX=Math.ceil((hi+20)/10)*10;
    // Always leave enough empty world ahead to keep authoring beyond the last
    // existing puzzle/section. More runway is appended when the scroll nears it.
    if(state.maxX-state.minX<WORLD_MIN_SPAN)state.maxX=state.minX+WORLD_MIN_SPAN;
    syncViewInputs();
    render();
  }

  function syncViewInputs(){
    els.min.value=round(state.minX,1);
    els.max.value=round(state.maxX,1);
    els.zoom.value=String(state.scale);
    els.zoomValue.textContent=`${state.scale} px/m`;
    els.playheadPosition.textContent=`${round(state.playheadX,1)} m`;
  }

  function maybeExtendWorldOnScroll(){
    const scroller=els.scroll;
    if(!scroller)return;
    const remaining=scroller.scrollWidth-scroller.clientWidth-scroller.scrollLeft;
    const threshold=Math.max(180,scroller.clientWidth*.22);
    if(remaining>threshold)return;
    const keepLeft=scroller.scrollLeft;
    state.maxX+=WORLD_EXTEND_STEP;
    render();
    scroller.scrollLeft=keepLeft;
  }

  function worldWidth(){return Math.max(500,(state.maxX-state.minX)*state.scale);}
  function xToPx(x){return (Number(x)-state.minX)*state.scale;}
  function pxToX(px){return state.minX+px/state.scale;}
  function sectionIndexAt(x){return Math.floor((number(x,0)+SECTION_LENGTH/2)/SECTION_LENGTH);}
  function sectionBounds(index){const center=Number(index)*SECTION_LENGTH;return {index:Number(index),center,min:center-SECTION_LENGTH/2,max:center+SECTION_LENGTH/2};}

  const TERRAIN_LAYERS={
    path:{id:'path',label:'Path',follow:1,radius:0},
    near:{id:'near',label:'Near Strip',follow:1,radius:0},
    farA:{id:'farA',label:'Far Strip A',follow:.88,radius:1},
    farB:{id:'farB',label:'Far Strip B',follow:.62,radius:2}
  };
  const TERRAIN_DETAIL_IDS=['near','farA','farB'];

  function normaliseTerrainLayers(raw){
    const source=raw&&typeof raw==='object'?raw:{};
    const out={};
    for(const id of TERRAIN_DETAIL_IDS){
      const item=source[id]&&typeof source[id]==='object'?source[id]:{};
      out[id]={
        offsets:item.offsets&&typeof item.offsets==='object'?{...item.offsets}:{},
        modes:item.modes&&typeof item.modes==='object'?{...item.modes}:{},
        heights:item.heights&&typeof item.heights==='object'?{...item.heights}:{}
      };
    }
    return out;
  }

  function sparseNumberAt(map,index,fallback=0,min=-80,max=100){
    const target=Math.trunc(number(index,0));let best=-Infinity,value=fallback;
    for(const [keyRaw,valueRaw] of Object.entries(map||{})){
      const key=Math.trunc(number(keyRaw,NaN)),next=number(valueRaw,NaN);
      if(Number.isFinite(key)&&Number.isFinite(next)&&key<=target&&key>best){best=key;value=Math.max(min,Math.min(max,next));}
    }
    return value;
  }

  function terrainLayerModeInfo(index,layerId,terrain=state.terrain){
    const target=Math.trunc(number(index,0)),settings=terrain?.layers?.[layerId]||{};
    let best=-Infinity,mode='derived';
    for(const [keyRaw,modeRaw] of Object.entries(settings.modes||{})){
      const key=Math.trunc(number(keyRaw,NaN));
      if(Number.isFinite(key)&&key<=target&&key>best){best=key;mode=modeRaw==='explicit'?'explicit':'derived';}
    }
    return {mode,startIndex:best};
  }

  function terrainLayerOffsetAt(index,layerId,terrain=state.terrain){return sparseNumberAt(terrain?.layers?.[layerId]?.offsets,index,0,-40,40);}

  function terrainLayerDerivedHeight(index,layerId,terrain=state.terrain){
    const layer=TERRAIN_LAYERS[layerId]||TERRAIN_LAYERS.path;
    if(layer.id==='path')return terrainSectionHeight(index,terrain);
    const radius=Math.max(0,Math.trunc(layer.radius||0));let weighted=0,total=0;
    for(let d=-radius;d<=radius;d++){const w=radius?radius+1-Math.abs(d):1;weighted+=terrainSectionHeight(index+d,terrain)*w;total+=w;}
    return (total?weighted/total:terrainSectionHeight(index,terrain))*number(layer.follow,1)+terrainLayerOffsetAt(index,layerId,terrain);
  }

  function terrainLayerExplicitHeight(index,layerId,modeStart,terrain=state.terrain){
    const target=Math.trunc(number(index,0)),settings=terrain?.layers?.[layerId]||{};let best=-Infinity,value=null;
    for(const [keyRaw,valueRaw] of Object.entries(settings.heights||{})){
      const key=Math.trunc(number(keyRaw,NaN)),next=number(valueRaw,NaN);
      if(Number.isFinite(key)&&Number.isFinite(next)&&key>=modeStart&&key<=target&&key>best){best=key;value=Math.max(-80,Math.min(100,next));}
    }
    return value===null?terrainLayerDerivedHeight(Number.isFinite(modeStart)?modeStart:target,layerId,terrain):value;
  }


  function normaliseTerrainState(raw){
    const terrain=raw&&typeof raw==='object'?clone(raw):{};
    terrain.hidden=Array.isArray(terrain.hidden)?terrain.hidden:[];
    terrain.collisionDisabled=Array.isArray(terrain.collisionDisabled)?terrain.collisionDisabled:[];
    terrain.types=terrain.types&&typeof terrain.types==='object'?terrain.types:{};
    terrain.settings=terrain.settings&&typeof terrain.settings==='object'?terrain.settings:{};
    terrain.heights=terrain.heights&&typeof terrain.heights==='object'?terrain.heights:{};
    terrain.layers=normaliseTerrainLayers(terrain.layers);
    terrain.linkSubsequent=terrain.linkSubsequent!==false;
    return terrain;
  }

  function terrainSectionHeight(index,terrain=state.terrain){
    const target=Math.trunc(number(index,0));
    let best=-Infinity,value=0;
    for(const [key,raw] of Object.entries(terrain?.heights||{})){
      const i=Math.trunc(number(key,NaN));
      const h=number(raw,NaN);
      if(Number.isFinite(i)&&Number.isFinite(h)&&i<=target&&i>best){best=i;value=h;}
    }
    return Math.max(-50,Math.min(80,value));
  }

  function terrainLayerSectionHeight(index,layerId='path',terrain=state.terrain){
    const layer=TERRAIN_LAYERS[layerId]||TERRAIN_LAYERS.path;
    if(layer.id==='path')return terrainSectionHeight(index,terrain);
    const info=terrainLayerModeInfo(index,layer.id,terrain);
    return info.mode==='explicit'?terrainLayerExplicitHeight(index,layer.id,info.startIndex,terrain):terrainLayerDerivedHeight(index,layer.id,terrain);
  }

  function setTerrainLayerMode(index,layerId,mode){
    if(!TERRAIN_DETAIL_IDS.includes(layerId))return false;
    const i=Math.trunc(number(index,0));const terrain=normaliseTerrainState(state.terrain);const current=terrainLayerSectionHeight(i,layerId,terrain);const layer=terrain.layers[layerId];
    layer.modes[String(i)]=mode==='explicit'?'explicit':'derived';
    if(mode==='explicit'&&!(String(i) in layer.heights))layer.heights[String(i)]=round(current,3);
    state.terrain=terrain;saveJson(STORAGE.terrain,terrain);return true;
  }

  function setTerrainLayerOffset(index,layerId,offset){
    if(!TERRAIN_DETAIL_IDS.includes(layerId))return false;
    const i=Math.trunc(number(index,0));const terrain=normaliseTerrainState(state.terrain);terrain.layers[layerId].offsets[String(i)]=round(Math.max(-40,Math.min(40,number(offset,0))),3);state.terrain=terrain;saveJson(STORAGE.terrain,terrain);return true;
  }

  function setTerrainLayerExplicitHeight(index,layerId,height){
    if(!TERRAIN_DETAIL_IDS.includes(layerId))return false;
    const i=Math.trunc(number(index,0));const terrain=normaliseTerrainState(state.terrain);const layer=terrain.layers[layerId];layer.modes[String(i)]='explicit';layer.heights[String(i)]=round(Math.max(-80,Math.min(100,number(height,0))),3);state.terrain=terrain;saveJson(STORAGE.terrain,terrain);return true;
  }

  function setTerrainSectionHeight(index,nextHeight,linkSubsequent=state.terrain?.linkSubsequent!==false){
    const i=Math.trunc(number(index,0));
    const terrain=normaliseTerrainState(state.terrain);
    const old=terrainSectionHeight(i,terrain);
    const oldNext=terrainSectionHeight(i+1,terrain);
    const target=Math.max(-50,Math.min(80,number(nextHeight,old)));
    const delta=target-old;
    if(Math.abs(delta)<.0001)return false;
    const heights={...(terrain.heights||{})};
    if(linkSubsequent){
      for(const key of Object.keys(heights)){const k=Math.trunc(number(key,NaN));if(Number.isFinite(k)&&k>i)heights[String(k)]=round(number(heights[key],0)+delta,3);}
      heights[String(i)]=round(target,3);
    }else{
      heights[String(i)]=round(target,3);
      if(!(String(i+1) in heights))heights[String(i+1)]=round(oldNext,3);
    }
    terrain.heights=heights;
    terrain.linkSubsequent=!!linkSubsequent;
    state.terrain=terrain;
    saveJson(STORAGE.terrain,terrain);
    return true;
  }

  function render(){
    syncViewInputs();
    document.body.classList.toggle('wl-terrain-expanded',!!state.terrainExpanded);
    if(els.terrainToggle){els.terrainToggle.setAttribute('aria-expanded',String(!!state.terrainExpanded));const icon=els.terrainToggle.querySelector('i');if(icon)icon.textContent=state.terrainExpanded?'▴':'▾';}
    if(els.terrainLinkHeight)els.terrainLinkHeight.checked=state.terrain?.linkSubsequent!==false;
    const width=worldWidth();
    els.world.style.width=`${width}px`;
    renderGrid();
    renderBiomeTrack();
    renderTerrainSurfaceTrack();
    renderElements();
    renderSections();
    renderPuzzles();
    renderWorldGroups();
    renderSequences();
    renderPlayerStart();
    renderPlayhead();
    renderSelection();
  }

  function renderGrid(){
    els.sectionGrid.innerHTML='';
    els.ruler.innerHTML='';
    const first=Math.floor((state.minX+5)/SECTION_LENGTH);
    const last=Math.ceil((state.maxX+5)/SECTION_LENGTH);
    for(let index=first;index<=last;index++){
      const {min}=sectionBounds(index);
      const cell=document.createElement('div');
      cell.className='wl-section-grid-cell';
      cell.style.left=`${xToPx(min)}px`;
      cell.style.width=`${SECTION_LENGTH*state.scale}px`;
      els.sectionGrid.appendChild(cell);
    }
    const majorStep=state.scale>=14?10:(state.scale>=8?20:40);
    for(let x=Math.ceil(state.minX/majorStep)*majorStep;x<=state.maxX;x+=majorStep){
      const tick=document.createElement('div');
      tick.className='wl-ruler-tick';
      tick.style.left=`${xToPx(x)}px`;
      const b=document.createElement('b');
      b.textContent=`${round(x,0)}m`;
      tick.appendChild(b);
      els.ruler.appendChild(tick);
    }
  }


  function renderBiomeTrack(){
    const host=els.trackBiome;if(!host)return;host.innerHTML='';
    const trackHeight=116,topY=16,bottomY=101,usable=bottomY-topY;
    const yFor=w=>topY+(1-RigClamp(w,0,1))*usable;
    const list=state.biomes?.transitions||[];

    let cursor=state.minX,current={biome:state.biomes?.defaultBiome||'woodland',profile:state.biomes?.defaultProfile||'default'};
    const addBand=(from,to,stateAt)=>{
      const a=Math.max(state.minX,from),b=Math.min(state.maxX,to);if(!(b>a))return;
      const node=document.createElement('button');node.type='button';node.className='wl-biome-band';
      node.style.left=`${xToPx(a)}px`;node.style.width=`${Math.max(1,(b-a)*state.scale)}px`;
      node.style.background=`${biomeColour(stateAt.biome)}22`;
      node.innerHTML=`<span>${escapeHtml(biomeStateLabel(stateAt.biome,stateAt.profile))}</span>`;
      node.title=`${biomeStateLabel(stateAt.biome,stateAt.profile)} · ${round(a,1)} → ${round(b,1)} m`;
      node.addEventListener('click',event=>{event.stopPropagation();select('biome-profile',biomeProfileKey(stateAt.biome,stateAt.profile));});host.appendChild(node);
    };

    for(const item of list){
      addBand(cursor,item.startX,current);
      const a=Math.max(state.minX,item.startX),b=Math.min(state.maxX,item.endX);
      if(b>a){
        const sameBiome=item.from===item.to;
        const band=document.createElement('button');band.type='button';band.className=`wl-biome-transition-band${isSelected('biome-transition',item.id)?' selected':''}`;
        band.style.left=`${xToPx(a)}px`;band.style.width=`${Math.max(2,(b-a)*state.scale)}px`;
        band.style.background=sameBiome
          ? `${biomeColour(item.from)}2f`
          : `linear-gradient(90deg,${biomeColour(item.from)}22,${biomeColour(item.to)}22)`;
        band.innerHTML=`<span>${escapeHtml(biomeStateLabel(item.from,item.fromProfile))} → ${escapeHtml(biomeStateLabel(item.to,item.toProfile))}</span>`;
        band.title=`${biomeStateLabel(item.from,item.fromProfile)} → ${biomeStateLabel(item.to,item.toProfile)} · ${round(item.startX,1)} → ${round(item.endX,1)} m`;
        band.addEventListener('click',event=>{event.stopPropagation();select('biome-transition',item.id);});host.appendChild(band);

        if(!sameBiome){
          const index=list.indexOf(item),win=streamWindowForTransition(index);
          for(const marker of [{x:win.loadX,label:`LOAD ${biomeLabel(item.to).toUpperCase()}`},{x:win.unloadX,label:`DROP ${biomeLabel(item.from).toUpperCase()}`}]){
            if(marker.x<state.minX||marker.x>state.maxX)continue;
            const line=document.createElement('div');line.className='wl-biome-stream-marker';line.style.left=`${xToPx(marker.x)}px`;line.dataset.label=marker.label;host.appendChild(line);
          }
        }

        const startKey=document.createElement('button');startKey.type='button';startKey.className='wl-biome-key start';startKey.style.left=`${xToPx(item.startX)}px`;startKey.title='Transition start key · drag horizontally';
        const endKey=document.createElement('button');endKey.type='button';endKey.className='wl-biome-key end';endKey.style.left=`${xToPx(item.endX)}px`;endKey.title='Transition end key · drag horizontally';
        bindBiomeKeyDrag(startKey,item,'start');bindBiomeKeyDrag(endKey,item,'end');
        startKey.addEventListener('click',event=>{event.stopPropagation();select('biome-transition',item.id);});
        endKey.addEventListener('click',event=>{event.stopPropagation();select('biome-transition',item.id);});
        host.append(startKey,endKey);
      }
      current={biome:item.to,profile:item.toProfile||'default'};cursor=item.endX;
    }
    addBand(cursor,state.maxX,current);

    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('class','wl-biome-svg');svg.setAttribute('viewBox',`0 0 ${worldWidth()} ${trackHeight}`);svg.setAttribute('preserveAspectRatio','none');
    for(const w of [1,.5,0]){
      const line=document.createElementNS(svg.namespaceURI,'line');line.setAttribute('class','wl-biome-gridline');line.setAttribute('x1','0');line.setAttribute('x2',String(worldWidth()));line.setAttribute('y1',String(yFor(w)));line.setAttribute('y2',String(yFor(w)));svg.appendChild(line);
    }
    const sampleStep=Math.max(.5,Math.min(2,8/state.scale));
    for(const id of biomeIds()){
      let d='',first=true;
      for(let x=state.minX;x<=state.maxX+sampleStep*.5;x+=sampleStep){
        const xx=Math.min(state.maxX,x),w=biomeWeightsAt(xx)[id]||0;d+=`${first?'M':'L'} ${xToPx(xx).toFixed(2)} ${yFor(w).toFixed(2)} `;first=false;
      }
      const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('class',`wl-biome-line ${id}`);path.setAttribute('d',d.trim());path.style.stroke=biomeColour(id);svg.appendChild(path);
    }
    host.appendChild(svg);
    const top=document.createElement('span');top.className='wl-biome-axis-label top';top.textContent='100%';
    const bottom=document.createElement('span');bottom.className='wl-biome-axis-label bottom';bottom.textContent='0%';host.append(top,bottom);
  }


  function renderTerrainSurfaceTrack(){
    const host=els.trackSurface;if(!host)return;host.innerHTML='';const list=state.terrainSurfaces?.transitions||[];let cursor=state.minX,current=state.terrainSurfaces?.defaultSurface||'woodland-dirt';
    const addBand=(from,to,id)=>{const a=Math.max(state.minX,from),b=Math.min(state.maxX,to);if(!(b>a))return;const node=document.createElement('button');node.type='button';node.className='wl-surface-band';node.style.left=`${xToPx(a)}px`;node.style.width=`${Math.max(1,(b-a)*state.scale)}px`;const preview=surfacePreview(id);if(preview)node.style.backgroundImage=`linear-gradient(rgba(9,14,17,.12),rgba(9,14,17,.12)),url('${preview}')`;else node.style.background=surfaceColour(id);node.innerHTML=`<span>${escapeHtml(surfaceLabel(id))}</span>`;node.title=`${surfaceLabel(id)} · ${round(a,1)} → ${round(b,1)} m`;host.appendChild(node);};
    for(const item of list){addBand(cursor,item.startX,current);const a=Math.max(state.minX,item.startX),b=Math.min(state.maxX,item.endX);if(b>a){const band=document.createElement('button');band.type='button';band.className=`wl-surface-transition-band${isSelected('surface-transition',item.id)?' selected':''}`;band.style.left=`${xToPx(a)}px`;band.style.width=`${Math.max(2,(b-a)*state.scale)}px`;const fromLayer=document.createElement('i');fromLayer.className='wl-surface-transition-layer from';const toLayer=document.createElement('i');toLayer.className='wl-surface-transition-layer to';const shade=document.createElement('i');shade.className='wl-surface-transition-shade';const fromPreview=surfacePreview(item.from),toPreview=surfacePreview(item.to);if(fromPreview)fromLayer.style.backgroundImage=`url('${fromPreview}')`;else fromLayer.style.backgroundColor=surfaceColour(item.from);if(toPreview)toLayer.style.backgroundImage=`url('${toPreview}')`;else toLayer.style.backgroundColor=surfaceColour(item.to);const length=Math.max(.001,item.endX-item.startX),startMix=RigClamp((a-item.startX)/length,0,1),endMix=RigClamp((b-item.startX)/length,0,1),mask=`linear-gradient(90deg,rgba(0,0,0,${startMix.toFixed(4)}) 0%,rgba(0,0,0,${endMix.toFixed(4)}) 100%)`;toLayer.style.webkitMaskImage=mask;toLayer.style.maskImage=mask;const label=document.createElement('span');label.textContent=`${surfaceLabel(item.from)} → ${surfaceLabel(item.to)}`;band.append(fromLayer,toLayer,shade,label);band.title=`${surfaceLabel(item.from)} → ${surfaceLabel(item.to)} · ${round(item.startX,1)} → ${round(item.endX,1)} m`;band.addEventListener('click',event=>{event.stopPropagation();select('surface-transition',item.id);});host.appendChild(band);const startKey=document.createElement('button');startKey.type='button';startKey.className='wl-surface-key start';startKey.style.left=`${xToPx(item.startX)}px`;const endKey=document.createElement('button');endKey.type='button';endKey.className='wl-surface-key end';endKey.style.left=`${xToPx(item.endX)}px`;bindSurfaceKeyDrag(startKey,item,'start');bindSurfaceKeyDrag(endKey,item,'end');startKey.addEventListener('click',event=>{event.stopPropagation();select('surface-transition',item.id);});endKey.addEventListener('click',event=>{event.stopPropagation();select('surface-transition',item.id);});host.append(startKey,endKey);}current=item.to;cursor=item.endX;}addBand(cursor,state.maxX,current);
  }
  function bindSurfaceKeyDrag(handle,item,side){handle.addEventListener('pointerdown',event=>{if(event.button!==undefined&&event.button!==0)return;event.preventDefault();event.stopPropagation();handle.setPointerCapture?.(event.pointerId);pushHistory(`Move surface ${side} key`);select('surface-transition',item.id,false);const startClient=event.clientX,origStart=item.startX,origEnd=item.endX,list=state.terrainSurfaces.transitions,index=list.indexOf(item),prev=list[index-1]||null,next=list[index+1]||null;let moved=false;const move=e=>{const delta=(e.clientX-startClient)/state.scale;if(Math.abs(e.clientX-startClient)>2)moved=true;if(side==='start')item.startX=RigClamp(snapTo(origStart+delta,RANGE_SNAP),prev?prev.endX+RANGE_SNAP:-99999,item.endX-RANGE_SNAP);else item.endX=RigClamp(snapTo(origEnd+delta,RANGE_SNAP),item.startX+RANGE_SNAP,next?next.startX-RANGE_SNAP:99999);handle.style.left=`${xToPx(side==='start'?item.startX:item.endX)}px`;};const end=()=>{handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',end);handle.removeEventListener('pointercancel',end);if(moved){state.terrainSurfaces=normaliseTerrainSurfaceState(state.terrainSurfaces);saveTerrainSurfaceState();toast(`Surface ${side} moved to ${round(side==='start'?item.startX:item.endX,1)} m.`);}render();};handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',end);handle.addEventListener('pointercancel',end);});}

  function bindBiomeKeyDrag(handle,item,side){
    handle.addEventListener('pointerdown',event=>{
      if(event.button!==undefined&&event.button!==0)return;
      event.preventDefault();event.stopPropagation();handle.setPointerCapture?.(event.pointerId);
      pushHistory(`Move biome ${side} key`);select('biome-transition',item.id,false);
      const startClient=event.clientX,origStart=item.startX,origEnd=item.endX,list=state.biomes.transitions,index=list.indexOf(item),prev=list[index-1]||null,next=list[index+1]||null;
      let moved=false;
      const move=e=>{
        const delta=(e.clientX-startClient)/state.scale;if(Math.abs(e.clientX-startClient)>2)moved=true;
        if(side==='start')item.startX=RigClamp(snapTo(origStart+delta,RANGE_SNAP),prev?prev.endX+RANGE_SNAP:-99999,item.endX-RANGE_SNAP);
        else item.endX=RigClamp(snapTo(origEnd+delta,RANGE_SNAP),item.startX+RANGE_SNAP,next?next.startX-RANGE_SNAP:99999);
        handle.style.left=`${xToPx(side==='start'?item.startX:item.endX)}px`;
      };
      const end=()=>{
        handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',end);handle.removeEventListener('pointercancel',end);
        if(moved){state.biomes=normaliseBiomeState(state.biomes);saveBiomeState();toast(`Biome key moved to ${round(side==='start'?item.startX:item.endX,1)} m.`);}render();
      };
      handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',end);handle.addEventListener('pointercancel',end);
    });
  }

  function renderElements(){
    for(const el of [els.trackDressing,els.trackOther])el.innerHTML='';
    for(const item of state.elements){
      const track=TYPE_TRACK[item.type]||'other';
      // Legacy finite biome blocks are preserved in storage/export for safety,
      // but the continuous biome track supersedes them from v1.0.90 onward.
      if(track==='legacy')continue;
      const host=track==='dressing'?els.trackDressing:els.trackOther;
      host.appendChild(makeWorldElementNode(item,track));
    }
    for(const item of sceneDressingEntries()) els.trackDressing.appendChild(makeSceneDressingNode(item));
  }

  function makeSceneDressingNode(item){
    const node=document.createElement('button');
    node.type='button';
    node.className=`wl-item dressing scene-dressing${isSelected('scene-dressing',item.id)?' selected':''}`;
    node.style.left=`${xToPx(item.x-item.sx*.5)}px`;
    node.style.width=`${Math.max(14,item.sx*state.scale)}px`;
    node.textContent=item.label;
    node.title=`World asset · ${item.label} · ${round(item.x,2)} m${item.raw?.gameplayType?` · ${item.raw.gameplayType}`:''}`;
    node.addEventListener('click',event=>{event.stopPropagation();select('scene-dressing',item.id);});
    return node;
  }

  function makeWorldElementNode(item,track){
    const node=document.createElement('div');
    const range=RANGE_TYPES.has(item.type);
    node.className=`wl-item ${track}${range?' range':' point'}${isSelected('element',item.id)?' selected':''}`;
    node.dataset.kind='element';
    node.dataset.id=item.id;
    if(range){
      const left=makeResizeHandle(item,'left');
      const label=document.createElement('span');
      label.className='wl-item-label';
      label.textContent=item.label||TYPE_LABEL[item.type]||item.type;
      const right=makeResizeHandle(item,'right');
      node.append(left,label,right);
    }else{
      node.dataset.short=item.label||TYPE_LABEL[item.type]||item.type;
    }
    positionWorldElementNode(node,item);
    bindDraggable(node,{kind:'element',id:item.id});
    node.addEventListener('click',e=>{if(state.drag?.moved)return;select('element',item.id);e.stopPropagation();});
    return node;
  }

  function positionWorldElementNode(node,item){
    const range=RANGE_TYPES.has(item.type);
    const start=number(item.startX,0);
    const end=range?Math.max(start+RANGE_SNAP,number(item.endX,start+RANGE_SNAP)):start;
    node.style.left=`${xToPx(start)}px`;
    if(range)node.style.width=`${Math.max(12,(end-start)*state.scale)}px`;
    node.title=`${item.label||item.type} · ${round(start,1)}m${range?` → ${round(end,1)}m · ${round(end-start,1)}m long`:''}`;
  }

  function makeResizeHandle(item,side){
    const handle=document.createElement('button');
    handle.type='button';
    handle.className=`wl-resize-handle ${side}`;
    handle.setAttribute('aria-label',`${side==='left'?'Move start':'Move end'} of ${item.label||TYPE_LABEL[item.type]||item.type}`);
    handle.title=side==='left'?'Drag to resize start':'Drag to resize end';
    bindRangeResize(handle,item,side);
    handle.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();select('element',item.id);});
    return handle;
  }

  function bindRangeResize(handle,item,side){
    handle.addEventListener('pointerdown',event=>{
      if(event.button!==undefined&&event.button!==0)return;
      if(!isSelected('element',item.id))return;
      pushHistory('Resize world element');
      event.preventDefault();event.stopPropagation();
      handle.setPointerCapture?.(event.pointerId);
      const startClient=event.clientX;
      const originalStart=number(item.startX,0);
      const originalEnd=Math.max(originalStart+RANGE_SNAP,number(item.endX,originalStart+RANGE_SNAP));
      state.drag={kind:'element-resize',id:item.id,side,startClient,startX:originalStart,startEnd:originalEnd,moved:false};
      select('element',item.id,false);
      const node=handle.closest('.wl-item');
      const move=e=>{
        if(!state.drag)return;
        const rawDelta=(e.clientX-startClient)/state.scale;
        if(Math.abs(e.clientX-startClient)>2)state.drag.moved=true;
        if(side==='left'){
          item.startX=Math.min(originalEnd-RANGE_SNAP,snapTo(originalStart+rawDelta,RANGE_SNAP));
          item.endX=originalEnd;
        }else{
          item.startX=originalStart;
          item.endX=Math.max(originalStart+RANGE_SNAP,snapTo(originalEnd+rawDelta,RANGE_SNAP));
        }
        if(node)positionWorldElementNode(node,item);
        renderSelection();
      };
      const end=()=>{
        handle.removeEventListener('pointermove',move);
        handle.removeEventListener('pointerup',end);
        handle.removeEventListener('pointercancel',end);
        const moved=state.drag?.moved;
        state.drag=null;
        if(moved){saveElements();toast(`Range ${round(item.startX,0)}–${round(item.endX,0)} m.`);}
        render();
      };
      handle.addEventListener('pointermove',move);
      handle.addEventListener('pointerup',end);
      handle.addEventListener('pointercancel',end);
    });
  }

  function renderTerrainProfile(host,layerId,first,last,minHeight,maxHeight,{showSections=false}={}){
    if(!host)return;
    const rowHeight=showSections?90:72;
    const topPad=10,bottomPad=10;
    const usable=Math.max(12,rowHeight-topPad-bottomPad);
    const lo=minHeight,hi=maxHeight;
    const span=Math.max(2,hi-lo);
    const yFor=h=>topPad+(hi-h)/span*usable;
    const points=[];
    for(let index=first-1;index<=last+1;index++){
      const x=sectionBounds(index).center;
      const h=terrainLayerSectionHeight(index,layerId);
      points.push({index,x,h,px:xToPx(x),py:yFor(h)});
    }
    for(let i=0;i<points.length-1;i++){
      const a=points[i],b=points[i+1];
      const dx=b.px-a.px,dy=b.py-a.py;
      const line=document.createElement('div');
      line.className=`wl-terrain-profile-line ${layerId}`;
      line.style.left=`${a.px}px`;line.style.top=`${a.py}px`;line.style.width=`${Math.hypot(dx,dy)}px`;line.style.transform=`rotate(${Math.atan2(dy,dx)}rad)`;
      host.appendChild(line);
    }
    for(const point of points.filter(p=>p.index>=first&&p.index<=last)){
      const dot=document.createElement('button');
      dot.type='button';
      const modeInfo=layerId==='path'?{mode:'derived'}:terrainLayerModeInfo(point.index,layerId);
      const explicit=modeInfo.mode==='explicit';
      dot.className=`wl-terrain-height-point ${layerId}${explicit?' explicit':''}${showSections&&isSelected('section',String(point.index))?' selected':''}`;
      dot.style.left=`${point.px}px`;dot.style.top=`${point.py}px`;
      dot.title=`${TERRAIN_LAYERS[layerId]?.label||layerId} · S${point.index} · ${point.h>=0?'+':''}${round(point.h,2)} m${explicit?' · explicit':''}`;
      dot.innerHTML=`<span>${point.h>=0?'+':''}${round(point.h,1)}${explicit?' E':''}</span>`;
      if(showSections)dot.addEventListener('click',event=>{event.stopPropagation();select('section',String(point.index));});
      else dot.tabIndex=-1;
      host.appendChild(dot);
    }
  }

  function renderSections(){
    els.trackSection.innerHTML='';
    if(els.trackTerrainNear)els.trackTerrainNear.innerHTML='';
    if(els.trackTerrainFarA)els.trackTerrainFarA.innerHTML='';
    if(els.trackTerrainFarB)els.trackTerrainFarB.innerHTML='';
    const modifiers=modifierEntries();
    const first=Math.floor((state.minX+5)/SECTION_LENGTH);
    const last=Math.ceil((state.maxX+5)/SECTION_LENGTH);

    const layerIds=state.terrainExpanded?['path','near','farA','farB']:['path'];
    const visibleHeights=[];
    for(const layerId of layerIds)for(let i=first-1;i<=last+1;i++)visibleHeights.push(terrainLayerSectionHeight(i,layerId));
    let minHeight=visibleHeights.length?Math.min(...visibleHeights):-1;
    let maxHeight=visibleHeights.length?Math.max(...visibleHeights):1;
    if(maxHeight-minHeight<2){const mid=(maxHeight+minHeight)*.5;minHeight=mid-1;maxHeight=mid+1;}else{minHeight-=.75;maxHeight+=.75;}

    for(let index=first;index<=last;index++){
      const bounds=sectionBounds(index);
      const type=state.terrain?.types?.[String(index)]||'normal';
      const hidden=Array.isArray(state.terrain?.hidden)&&state.terrain.hidden.map(Number).includes(index);
      const collisionDisabled=Array.isArray(state.terrain?.collisionDisabled)&&state.terrain.collisionDisabled.map(Number).includes(index);
      const modified=modifiers.some(mod=>mod.endX>bounds.min&&mod.startX<bounds.max);
      const height=terrainSectionHeight(index);
      const node=document.createElement('button');
      node.type='button';
      node.className=`wl-section-box${type!=='normal'?' special':''}${modified?' modified':''}${hidden?' hidden-section':''}${collisionDisabled?' no-collision':''}${isSelected('section',String(index))?' selected':''}`;
      node.style.left=`${xToPx(bounds.min)}px`;
      node.style.width=`${SECTION_LENGTH*state.scale}px`;
      node.innerHTML=`<strong>S${index}</strong><small>${height>=0?'+':''}${round(height,1)} m${modified?' · MOD':''}</small>`;
      node.title=`Section ${index} · ${round(bounds.min,1)} to ${round(bounds.max,1)} m · path ${height>=0?'+':''}${round(height,2)} m`;
      node.addEventListener('click',e=>{select('section',String(index));e.stopPropagation();});
      els.trackSection.appendChild(node);
    }

    renderTerrainProfile(els.trackSection,'path',first,last,minHeight,maxHeight,{showSections:true});
    if(state.terrainExpanded){
      renderTerrainProfile(els.trackTerrainNear,'near',first,last,minHeight,maxHeight);
      renderTerrainProfile(els.trackTerrainFarA,'farA',first,last,minHeight,maxHeight);
      renderTerrainProfile(els.trackTerrainFarB,'farB',first,last,minHeight,maxHeight);
    }

    for(const modifier of modifiers){
      const node=document.createElement('button');
      node.type='button';
      node.className=`wl-section-modifier ${modifier.type==='river'?'river':'generic'}${isSelected('modifier',modifier.id)?' selected':''}`;
      node.style.left=`${xToPx(modifier.startX)}px`;
      node.style.width=`${Math.max(22,modifier.width*state.scale)}px`;
      node.textContent=`${modifier.type.toUpperCase()} · ${modifier.puzzleLabel}`;
      node.title=`${modifier.puzzleLabel} ${modifier.type} · ${round(modifier.startX,1)} → ${round(modifier.endX,1)} m`;
      node.addEventListener('click',e=>{select('modifier',modifier.id);e.stopPropagation();});
      els.trackSection.appendChild(node);
    }
  }

  function renderPuzzles(){
    els.trackPuzzle.innerHTML='';
    for(const puzzle of state.puzzles){
      const width=Math.max(14,(puzzle.maxX-puzzle.minX)*state.scale);
      const node=document.createElement('div');
      node.className=`wl-item puzzle${puzzle.pending?' pending':''}${isSelected('puzzle',puzzle.id)?' selected':''}`;
      node.dataset.kind='puzzle';
      node.dataset.id=puzzle.id;
      node.style.left=`${xToPx(puzzle.minX)}px`;
      node.style.width=`${width}px`;
      node.textContent=puzzle.label;
      node.title=`${puzzle.label} · marker ${round(puzzle.x,2)}m`;
      bindDraggable(node,{kind:'puzzle',id:puzzle.id});
      node.addEventListener('click',e=>{if(state.drag?.moved)return;select('puzzle',puzzle.id);e.stopPropagation();});
      els.trackPuzzle.appendChild(node);
    }
  }

  function renderWorldGroups(){
    if(!els.trackGroups)return;els.trackGroups.innerHTML='';
    for(const group of state.worldGroups){
      const node=document.createElement('button');node.type='button';
      node.className=`wl-item world-group range${group.pending?' pending':''}${isSelected('world-group',group.id)?' selected':''}`;
      node.dataset.kind='world-group';node.dataset.id=group.id;
      node.style.left=`${xToPx(group.minX)}px`;node.style.width=`${Math.max(18,(group.maxX-group.minX)*state.scale)}px`;
      node.textContent=group.label;node.title=`World Group · ${group.label} · ${group.memberCount} assets · ${round(group.minX,1)} → ${round(group.maxX,1)} m`;
      bindDraggable(node,{kind:'world-group',id:group.id});
      node.addEventListener('click',event=>{if(state.drag?.moved)return;select('world-group',group.id);event.stopPropagation();});
      els.trackGroups.appendChild(node);
    }
  }

  // ---- Sequences (sequence-data.js): placed story sequences along the journey ----
  function buildSequenceEntries(){
    if(!Seq)return [];
    const data=state.seqData;
    return data.placed.map(p=>{
      const body=Seq.bodyOf(data,p);
      let lo=Infinity,hi=-Infinity;
      for(const c of body.components||[]){
        const half=c.kind==='zone'?Math.max(.25,number(c.width,2)/2):.6;
        lo=Math.min(lo,number(c.dx,0)-half);hi=Math.max(hi,number(c.dx,0)+half);
      }
      if(!Number.isFinite(lo)){lo=-1;hi=1;}
      const template=p.template?data.templates.find(t=>t.id===p.template):null;
      return{kind:'sequence',id:p.id,label:p.name||'Sequence',x:number(p.x,0),minLocal:lo,maxLocal:hi,minX:number(p.x,0)+lo,maxX:number(p.x,0)+hi,
        template:template?.name||null,body};
    });
  }
  function findSequence(id){return state.sequences.find(s=>s.id===id)||null;}
  function saveSequenceX(id,x){
    if(!Seq)return;
    const data=Seq.load(),p=data.placed.find(item=>item.id===id);
    if(!p)return;
    const before=p.x;
    p.x=round(number(x,p.x),2);
    Seq.save(data);
    // Characters this device's play progress has already moved stand at absolute
    // positions: move them with their sequence.
    const delta=p.x-before;
    if(delta&&Seq.loadProgress){
      const progress=Seq.loadProgress();let shifted=false;
      for(const [key,value] of Object.entries(progress.components||{}))
        if(key.startsWith(`${id}:`)&&Number.isFinite(value?.x)){value.x=round(value.x+delta,3);shifted=true;}
      if(shifted)Seq.saveProgress(progress);
    }
    state.seqData=Seq.load();state.sequences=buildSequenceEntries();
    toast(`${p.name||'Sequence'} moved to ${round(p.x,1)} m.`);
  }
  function renderSequences(){
    if(!els.trackSequences)return;els.trackSequences.innerHTML='';
    for(const seq of state.sequences){
      const node=document.createElement('button');node.type='button';
      node.className=`wl-item sequence range${isSelected('sequence',seq.id)?' selected':''}`;
      node.dataset.kind='sequence';node.dataset.id=seq.id;
      node.style.left=`${xToPx(seq.minX)}px`;node.style.width=`${Math.max(18,(seq.maxX-seq.minX)*state.scale)}px`;
      node.textContent=seq.template?`${seq.label} · ${seq.template}`:seq.label;
      node.title=`Sequence · ${seq.label} · anchor ${round(seq.x,1)} m · ${round(seq.minX,1)} → ${round(seq.maxX,1)} m`;
      bindDraggable(node,{kind:'sequence',id:seq.id});
      node.addEventListener('click',event=>{if(state.drag?.moved)return;select('sequence',seq.id);event.stopPropagation();});
      els.trackSequences.appendChild(node);
    }
  }
  function renderSequenceSelection(seq){
    const data=state.seqData,events=new Map(data.events.map(e=>[e.id,e]));
    const comps=seq.body.components||[],logic=seq.body.logic||[];
    const compName=id=>comps.find(c=>c.id===id)?.name||'?';
    const KIND={character:'Character',mark:'Mark',zone:'Zone',object:'Object'};
    const whenText=w=>{
      switch(w?.type){
        case 'load':return'When the sequence loads';
        case 'enter':return`When the player walks into ${compName(w.zone)}`;
        case 'leave':return`When the player leaves ${compName(w.zone)}`;
        case 'action':return`When Action is pressed in ${compName(w.zone)}${w.label?` (“${w.label}”)`:''}`;
        case 'finish':return'When another line finishes';
        case 'flag':return`When flag “${w.flag||'?'}” is set`;
        default:return'When …';
      }
    };
    const reads=new Set(),sets=new Set();
    for(const line of logic){
      if(line.when?.type==='flag'&&line.when.flag)reads.add(line.when.flag);
      if(line.condition?.flag)reads.add(line.condition.flag);
      for(const step of events.get(line.event)?.steps||[])if(step.type==='flag'&&step.flag)sets.add(step.flag);
    }
    const list=items=>items.length?`<ul class="wl-seq-list">${items.map(i=>`<li>${i}</li>`).join('')}</ul>`:'<p class="muted">None.</p>';
    els.selection.innerHTML=`<h2>${escapeHtml(seq.label)}</h2>
      <p class="muted">Sequence${seq.template?` · instance of template “${escapeHtml(seq.template)}”`:' · unique'} · covers ${round(seq.minX,1)} → ${round(seq.maxX,1)} m</p>
      <div class="wl-selection-form"><label>Anchor X<input id="wl-seq-x" type="number" step="0.1" inputmode="decimal" value="${round(seq.x,2)}"></label></div>
      <h3>Components</h3>${list(comps.map(c=>`${escapeHtml(KIND[c.kind]||c.kind)} · <strong>${escapeHtml(c.name||'')}</strong> · ${round(seq.x+number(c.dx,0),1)} m${c.kind==='zone'?` · ${round(number(c.width,2),1)} m wide`:''}`))}
      <h3>Logic</h3>${list(logic.map(l=>`${escapeHtml(whenText(l.when))} → <strong>${escapeHtml(events.get(l.event)?.name||'no event')}</strong>${l.once?' · once':''}`))}
      <p class="muted">Flags read: ${reads.size?[...reads].map(escapeHtml).join(', '):'none'} · flags set: ${sets.size?[...sets].map(escapeHtml).join(', '):'none'}</p>
      <p class="muted">Drag the bar (tap it first) or type an anchor to move the whole sequence. Components and logic are edited in the game: Edit → Story.</p>
      <div class="wl-actions"><button class="primary" id="wl-seq-open">Open in game</button><button id="wl-seq-playhead">Move playhead here</button></div>`;
    $('wl-seq-x').addEventListener('change',e=>{const x=Number(e.target.value);if(!Number.isFinite(x))return;pushHistory('Move sequence');saveSequenceX(seq.id,x);render();});
    $('wl-seq-open').addEventListener('click',()=>{location.href=projectUrl(`play.html?worldX=${encodeURIComponent(seq.x)}&from=world-lab`);});
    $('wl-seq-playhead').addEventListener('click',()=>{state.playheadX=round(seq.minX-2,2);select('playhead','player');});
  }

  // ---- Player start: where a new game (or Delete save) begins ---------------------
  function loadPlayerStart(){
    const raw=loadJson(STORAGE.playerStart,null);
    return raw&&Number.isFinite(Number(raw.x))?{x:Number(raw.x),facing:raw.facing===-1?-1:1}:null;
  }
  function savePlayerStart(start){
    if(start&&Number.isFinite(Number(start.x)))saveJson(STORAGE.playerStart,{x:round(Number(start.x),2),facing:start.facing===-1?-1:1});
    else localStorage.removeItem(STORAGE.playerStart);
    state.playerStart=loadPlayerStart();
  }
  function renderPlayerStart(){
    if(!els.startLine)return;
    const x=state.playerStart?state.playerStart.x:0;
    els.startLine.hidden=x<state.minX||x>state.maxX;
    els.startLine.style.left=`${xToPx(x)}px`;
    els.startLine.classList.toggle('unset',!state.playerStart);
    els.startFlag.classList.toggle('selected',isSelected('player-start','start'));
    els.startFlag.querySelector('span').textContent=state.playerStart?(state.playerStart.facing===-1?'◀ START':'START ▶'):'START';
    els.startFlag.title=state.playerStart?`Player start · ${round(x,2)} m`:'Player start · not set (a new game starts at 0 m)';
  }
  function bindStartDrag(){
    const node=els.startFlag;if(!node)return;
    node.addEventListener('pointerdown',event=>{
      if(event.button!==undefined&&event.button!==0)return;
      if(!isSelected('player-start','start'))return;
      event.preventDefault();event.stopPropagation();node.setPointerCapture?.(event.pointerId);
      const startClient=event.clientX,startX=state.playerStart?state.playerStart.x:0;let moved=false;
      const move=e=>{
        const delta=(e.clientX-startClient)/state.scale;
        if(!moved&&Math.abs(e.clientX-startClient)>3){moved=true;pushHistory('Move player start');}
        if(!moved)return;
        state.playerStart={x:round(startX+delta,2),facing:state.playerStart?.facing||1};
        renderPlayerStart();renderSelection();
      };
      const end=()=>{
        node.removeEventListener('pointermove',move);node.removeEventListener('pointerup',end);node.removeEventListener('pointercancel',end);
        if(moved){savePlayerStart(state.playerStart);toast(`Player start set to ${round(state.playerStart.x,1)} m.`);render();}
      };
      node.addEventListener('pointermove',move);node.addEventListener('pointerup',end);node.addEventListener('pointercancel',end);
    });
    node.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();select('player-start','start');});
  }
  function renderPlayerStartSelection(){
    const s=state.playerStart;
    els.selection.innerHTML=`<h2>Player start</h2>
      <p class="muted">Where a new game begins (and where Delete save goes back to). Players who have a save carry on from it. ${s?'':'Not set yet: a new game starts at 0 m facing right.'}</p>
      <div class="wl-selection-form"><label>World X<input id="wl-start-x" type="number" step="0.1" inputmode="decimal" value="${s?round(s.x,2):0}"></label>
      <label>Facing<select id="wl-start-facing"><option value="1"${s?.facing!==-1?' selected':''}>Right</option><option value="-1"${s?.facing===-1?' selected':''}>Left</option></select></label></div>
      <p class="muted">Tap START, then drag it along the journey, or type a position.</p>
      <div class="wl-actions"><button class="primary" id="wl-start-playhead">Set to the playhead (${round(number(state.playheadX,0),1)} m)</button>${s?'<button id="wl-start-clear">Clear</button>':''}</div>`;
    const apply=(patch,label)=>{pushHistory(label);savePlayerStart({x:s?s.x:0,facing:s?.facing||1,...patch});render();};
    $('wl-start-x').addEventListener('change',e=>{const x=Number(e.target.value);if(Number.isFinite(x))apply({x},'Move player start');});
    $('wl-start-facing').addEventListener('change',e=>apply({facing:Number(e.target.value)},'Turn player start'));
    $('wl-start-playhead').addEventListener('click',()=>apply({x:round(number(state.playheadX,0),2)},'Move player start'));
    $('wl-start-clear')?.addEventListener('click',()=>{pushHistory('Clear player start');savePlayerStart(null);render();});
  }

  function renderPlayhead(){
    const x=number(state.playheadX,0);
    els.playheadPosition.textContent=`${round(x,1)} m`;
    if(x<state.minX||x>state.maxX){
      els.playerLine.hidden=true;
      return;
    }
    els.playerLine.hidden=false;
    els.playerLine.style.left=`${xToPx(x)}px`;
    els.playhead.classList.toggle('selected',isSelected('playhead','player'));
    els.playhead.title=`Play from ${round(x,2)} m`;
  }

  function bindPlayheadDrag(){
    const node=els.playhead;
    node.addEventListener('pointerdown',event=>{
      if(event.button!==undefined&&event.button!==0)return;
      event.preventDefault();event.stopPropagation();
      node.setPointerCapture?.(event.pointerId);
      const startClient=event.clientX;
      const startX=number(state.playheadX,0);
      let moved=false;
      const move=e=>{
        const delta=(e.clientX-startClient)/state.scale;
        if(Math.abs(e.clientX-startClient)>2)moved=true;
        state.playheadX=round(Math.max(state.minX,Math.min(state.maxX,startX+delta)),2);
        renderPlayhead();
        if(isSelected('playhead','player'))renderSelection();
      };
      const end=()=>{
        node.removeEventListener('pointermove',move);
        node.removeEventListener('pointerup',end);
        node.removeEventListener('pointercancel',end);
        state.selected={kind:'playhead',id:'player'};
        renderSelection();
        if(moved)toast(`Playhead set to ${round(state.playheadX,1)} m.`);
      };
      node.addEventListener('pointermove',move);
      node.addEventListener('pointerup',end);
      node.addEventListener('pointercancel',end);
    });
    node.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();select('playhead','player');});
  }

  function playFromHere(){
    const x=round(state.playheadX,3);
    if(!Number.isFinite(x)){toast('Choose a valid playhead position first.');return;}
    const saved=loadJson(STORAGE.player,{});
    saveJson(STORAGE.player,{...saved,x,facing:saved?.facing===-1?-1:1,savedAt:Date.now(),source:'world-lab'});
    // replace() avoids leaving a broken transient launch URL in the back stack.
    location.href=projectUrl(`play.html?worldX=${encodeURIComponent(x)}&from=world-lab`);
  }

  function bindDraggable(node,ref){
    node.addEventListener('pointerdown',event=>{
      if(event.button!==undefined&&event.button!==0)return;
      // First tap/release only selects. This deliberately leaves native timeline
      // panning untouched until a second gesture begins on the selected block.
      if(!isSelected(ref.kind,ref.id))return;
      pushHistory(ref.kind==='puzzle'?'Move puzzle':(ref.kind==='world-group'?'Move World Group':(ref.kind==='sequence'?'Move sequence':'Move world element')));
      event.preventDefault();event.stopPropagation();
      node.setPointerCapture?.(event.pointerId);
      const startClient=event.clientX;
      let startX,startEnd;
      if(ref.kind==='puzzle'){
        const p=findPuzzle(ref.id);startX=p.x;startEnd=null;
      }else if(ref.kind==='world-group'){
        const group=findWorldGroup(ref.id);startX=group.x;startEnd=null;
      }else if(ref.kind==='sequence'){
        startX=findSequence(ref.id).x;startEnd=null;
      }else{
        const item=findElement(ref.id);startX=number(item.startX,0);startEnd=number(item.endX,startX);
      }
      const groupStart=ref.kind==='world-group'?findWorldGroup(ref.id):null;
      state.drag={...ref,startClient,startX,startEnd,startMin:groupStart?.minX,startMax:groupStart?.maxX,moved:false};
      const move=e=>{
        if(!state.drag)return;
        const delta=(e.clientX-startClient)/state.scale;
        if(Math.abs(e.clientX-startClient)>3)state.drag.moved=true;
        if(ref.kind==='puzzle'){
          const p=findPuzzle(ref.id);
          if(p){
            p.x=round(startX+delta,3);
            p.minX=p.x+p.minLocal;
            p.maxX=p.x+p.maxLocal;
            node.style.left=`${xToPx(p.minX)}px`;
            renderSections();
            renderSelection();
          }
        }else if(ref.kind==='sequence'){
          const seq=findSequence(ref.id);
          if(seq){seq.x=round(startX+delta,2);seq.minX=seq.x+seq.minLocal;seq.maxX=seq.x+seq.maxLocal;node.style.left=`${xToPx(seq.minX)}px`;renderSelection();}
        }else if(ref.kind==='world-group'){
          const group=findWorldGroup(ref.id);
          if(group){group.x=round(startX+delta,3);group.minX=round(state.drag.startMin+delta,3);group.maxX=round(state.drag.startMax+delta,3);node.style.left=`${xToPx(group.minX)}px`;renderSelection();}
        }else{
          const item=findElement(ref.id);
          if(item){
            if(RANGE_TYPES.has(item.type)){
              const snappedStart=snapTo(startX+delta,RANGE_SNAP);
              const snappedLength=Math.max(RANGE_SNAP,snapTo(startEnd-startX,RANGE_SNAP));
              item.startX=snappedStart;
              item.endX=round(snappedStart+snappedLength,3);
            }else{
              item.startX=round(startX+delta,3);
              item.endX=item.startX;
            }
            positionWorldElementNode(node,item);
            renderSelection();
          }
        }
      };
      const end=()=>{
        node.removeEventListener('pointermove',move);
        node.removeEventListener('pointerup',end);
        node.removeEventListener('pointercancel',end);
        if(!state.drag)return;
        const moved=state.drag.moved;
        if(moved){
          if(ref.kind==='puzzle'){
            const p=findPuzzle(ref.id);queuePuzzleMove(p.id,p.x);
          }else if(ref.kind==='world-group'){
            const group=findWorldGroup(ref.id);queueWorldGroupMove(group.id,group.x);
          }else if(ref.kind==='sequence'){
            const seq=findSequence(ref.id);saveSequenceX(seq.id,seq.x);
          }else saveElements();
        }
        state.drag=null;
        render();
      };
      node.addEventListener('pointermove',move);
      node.addEventListener('pointerup',end);
      node.addEventListener('pointercancel',end);
    });
  }

  function select(kind,id,rerender=true){state.selected={kind,id};if(rerender)render();}
  function isSelected(kind,id){return state.selected?.kind===kind&&String(state.selected?.id)===String(id);}

  function renderSelection(){
    if(!state.selected){
      els.selection.innerHTML='<h2>Selection</h2><p class="muted">Tap a section, terrain modifier, puzzle, World Group or World Element above.</p>';
      return;
    }
    if(state.selected.kind==='biome-transition'){
      const item=findBiomeTransition(state.selected.id);
      if(!item){state.selected=null;return renderSelection();}
      return renderBiomeTransitionSelection(item);
    }
    if(state.selected.kind==='biome-profile')return renderBiomeProfileSelection(state.selected.id);
    if(state.selected.kind==='surface-transition'){const item=findSurfaceTransition(state.selected.id);if(!item){state.selected=null;return renderSelection();}return renderSurfaceTransitionSelection(item);}
    if(state.selected.kind==='sequence'){const item=findSequence(state.selected.id);if(!item){state.selected=null;return renderSelection();}return renderSequenceSelection(item);}
    if(state.selected.kind==='player-start')return renderPlayerStartSelection();
    if(state.selected.kind==='puzzle'){
      const p=findPuzzle(state.selected.id);
      if(!p){state.selected=null;return renderSelection();}
      return renderPuzzleSelection(p);
    }
    if(state.selected.kind==='world-group'){
      const group=findWorldGroup(state.selected.id);
      if(!group){state.selected=null;return renderSelection();}
      return renderWorldGroupSelection(group);
    }
    if(state.selected.kind==='element'){
      const item=findElement(state.selected.id);
      if(!item){state.selected=null;return renderSelection();}
      return renderElementSelection(item);
    }
    if(state.selected.kind==='scene-dressing'){
      const item=sceneDressingEntries().find(entry=>entry.id===state.selected.id);
      if(!item){state.selected=null;return renderSelection();}
      return renderSceneDressingSelection(item);
    }
    if(state.selected.kind==='section')return renderSectionSelection(Number(state.selected.id));
    if(state.selected.kind==='modifier'){
      const mod=findModifier(state.selected.id);
      if(!mod){state.selected=null;return renderSelection();}
      return renderModifierSelection(mod);
    }
    if(state.selected.kind==='playhead')return renderPlayheadSelection();
  }


  function curvePreviewSvg(item){
    const y1=RigClamp(item?.curve?.y1,0,1),y2=RigClamp(item?.curve?.y2,0,1);
    const points=[];
    for(let i=0;i<=40;i++){
      const t=i/40,u=1-t,v=3*u*u*t*y1+3*u*t*t*y2+t*t*t;
      points.push([8+t*184,72-v*62]);
    }
    const d=points.map((p,i)=>`${i?'L':'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
    const inv=points.map((p,i)=>{const v=(72-p[1])/62;return `${i?'L':'M'}${p[0].toFixed(1)},${(10+v*62).toFixed(1)}`;}).join(' ');
    return `<svg viewBox="0 0 200 82" preserveAspectRatio="none"><line x1="8" y1="72" x2="192" y2="10"></line><line x1="8" y1="41" x2="192" y2="41"></line><path d="${d}"></path><path class="inverse" d="${inv}"></path></svg>`;
  }

  function renderBiomeTransitionSelection(item){
    const index=state.biomes.transitions.indexOf(item),win=streamWindowForTransition(index);
    const sameBiome=item.from===item.to;
    const toProfileOptions=Object.values(state.biomes.profiles?.[item.to]||{}).map(profile=>`<option value="${escapeAttr(profile.id)}"${profile.id===item.toProfile?' selected':''}>${escapeHtml(profile.label)}</option>`).join('');
    els.selection.innerHTML=`<h2>${escapeHtml(biomeStateLabel(item.from,item.fromProfile))} → ${escapeHtml(biomeStateLabel(item.to,item.toProfile))}</h2>
      <p class="muted">${sameBiome?'Same-biome profile blend · one asset dataset remains loaded.':'Continuous two-biome transition · biome percentages remain coupled and total 100%.'}</p>
      <div class="wl-biome-status-pills">${sameBiome
        ? `<span class="wl-pill">Profile blend only</span><span class="wl-pill">Blend ${round(item.startX,1)} → ${round(item.endX,1)} m</span>`
        : `<span class="wl-pill">Load ${escapeHtml(biomeLabel(item.to))} ${round(win.loadX,1)} m</span><span class="wl-pill">Blend ${round(item.startX,1)} → ${round(item.endX,1)} m</span><span class="wl-pill">Drop ${escapeHtml(biomeLabel(item.from))} ${round(win.unloadX,1)} m</span>`}</div>
      <div class="wl-selection-form">
        <label>From<input value="${escapeAttr(biomeStateLabel(item.from,item.fromProfile))}" readonly></label>
        <label>To biome<select id="wl-biome-edit-to">${biomeIds().map(id=>`<option value="${id}"${id===item.to?' selected':''}>${escapeHtml(biomeLabel(id))}</option>`).join('')}</select></label>
        <label>To profile<select id="wl-biome-edit-profile">${toProfileOptions}</select></label>
        <label>Start / X<input id="wl-biome-edit-start" type="number" step="1" value="${round(item.startX,2)}"></label>
        <label>End / X<input id="wl-biome-edit-end" type="number" step="1" value="${round(item.endX,2)}"></label>
        <label class="wide">Start Bezier handle <b id="wl-biome-y1-label">${round(item.curve.y1*100,0)}%</b><input id="wl-biome-y1" type="range" min="0" max="100" step="1" value="${round(item.curve.y1*100,0)}"></label>
        <label class="wide">End Bezier handle <b id="wl-biome-y2-label">${round(item.curve.y2*100,0)}%</b><input id="wl-biome-y2" type="range" min="0" max="100" step="1" value="${round(item.curve.y2*100,0)}"></label>
        <label>Preload incoming before start<input id="wl-biome-preload" type="number" min="0" max="80" step="1" value="${round(state.biomes.stream.preload,1)}"></label>
        <label>Keep outgoing after end<input id="wl-biome-unload" type="number" min="0" max="80" step="1" value="${round(state.biomes.stream.unload,1)}"></label>
      </div>
      <div class="wl-biome-curve-preview" id="wl-biome-curve-preview">${curvePreviewSvg(item)}</div>
      <p class="muted">The same curve transfers profile values as well as biome weight. A same-biome transition blends Density/Max between its two profiles without loading another biome pack.</p>
      <div class="wl-actions"><button class="primary" id="wl-save-biome-transition">Save Transition</button><button id="wl-biome-playhead">Move playhead to start</button><button class="danger" id="wl-delete-biome-transition">Delete</button></div>`;

    const refreshEditProfiles=preferred=>{
      const biome=$('wl-biome-edit-to').value,profiles=state.biomes.profiles?.[biome]||{},selectEl=$('wl-biome-edit-profile');
      const prev=preferred||selectEl.value;
      selectEl.innerHTML=Object.values(profiles).map(profile=>`<option value="${escapeAttr(profile.id)}">${escapeHtml(profile.label)}</option>`).join('');
      selectEl.value=profiles[prev]?prev:'default';
    };
    $('wl-biome-edit-to').addEventListener('change',()=>refreshEditProfiles());

    const preview=()=>{
      const y1=number($('wl-biome-y1').value,33)/100,y2=number($('wl-biome-y2').value,67)/100;
      $('wl-biome-y1-label').textContent=`${round(y1*100,0)}%`;$('wl-biome-y2-label').textContent=`${round(y2*100,0)}%`;
      $('wl-biome-curve-preview').innerHTML=curvePreviewSvg({...item,curve:{y1,y2}});
    };
    $('wl-biome-y1').addEventListener('input',preview);$('wl-biome-y2').addEventListener('input',preview);
    $('wl-save-biome-transition').addEventListener('click',()=>{
      pushHistory('Edit biome/profile transition');
      const start=snapTo(number($('wl-biome-edit-start').value,item.startX),RANGE_SNAP),end=snapTo(number($('wl-biome-edit-end').value,item.endX),RANGE_SNAP);
      const list=state.biomes.transitions,index=list.indexOf(item),prev=list[index-1],next=list[index+1];
      if(end<=start||(prev&&start<=prev.endX)||(next&&end>=next.startX)){toast('Transition must stay between its neighbours and have a positive length.');return;}
      const to=$('wl-biome-edit-to').value,toProfile=$('wl-biome-edit-profile').value||'default';
      if(to===item.from&&toProfile===(item.fromProfile||'default')){toast('Choose a different biome or profile from the source state.');return;}
      item.startX=start;item.endX=end;item.to=to;item.toProfile=toProfile;
      item.curve={y1:number($('wl-biome-y1').value,33)/100,y2:number($('wl-biome-y2').value,67)/100};
      state.biomes.stream.preload=RigClamp(number($('wl-biome-preload').value,12),0,80);
      state.biomes.stream.unload=RigClamp(number($('wl-biome-unload').value,12),0,80);
      state.biomes=normaliseBiomeState(state.biomes);saveBiomeState();render();toast('Biome/profile transition saved.');
    });
    $('wl-biome-playhead').addEventListener('click',()=>{state.playheadX=item.startX;select('playhead','player');});
    $('wl-delete-biome-transition').addEventListener('click',()=>{
      if(!confirm(`Delete ${biomeStateLabel(item.from,item.fromProfile)} → ${biomeStateLabel(item.to,item.toProfile)} transition?`))return;
      pushHistory('Delete biome/profile transition');state.biomes.transitions=state.biomes.transitions.filter(t=>t.id!==item.id);state.biomes=normaliseBiomeState(state.biomes);state.selected=null;saveBiomeState();render();toast('Biome/profile transition deleted.');
    });
  }


  function renderSurfaceTransitionSelection(item){
    const ids=surfaceIds();els.selection.innerHTML=`<h2>${escapeHtml(surfaceLabel(item.from))} → ${escapeHtml(surfaceLabel(item.to))}</h2><p class="muted">Continuous Terrain Surface blend. It is independent of 10 m Section boundaries and is the same record exposed in Terrain Edit.</p><div class="wl-biome-status-pills"><span class="wl-pill">Blend ${round(item.startX,1)} → ${round(item.endX,1)} m</span><span class="wl-pill">Two active surfaces</span></div><div class="wl-surface-blend-preview"><div><span class="wl-surface-preview-tile" style="${surfacePreviewStyle(item.from)}"></span><small>${escapeHtml(surfaceLabel(item.from))}</small></div><div><span class="wl-surface-preview-tile" id="wl-surface-edit-preview" style="${surfacePreviewStyle(item.to)}"></span><small id="wl-surface-edit-preview-label">${escapeHtml(surfaceLabel(item.to))}</small></div></div><div class="wl-selection-form"><label>From<input value="${escapeAttr(surfaceLabel(item.from))}" readonly></label><label>To surface<select id="wl-surface-edit-to">${ids.map(id=>`<option value="${escapeAttr(id)}"${id===item.to?' selected':''}>${escapeHtml(surfaceLabel(id))}</option>`).join('')}</select></label><label>Blend start / X<input id="wl-surface-edit-start" type="number" step="1" value="${round(item.startX,2)}"></label><label>Blend end / X<input id="wl-surface-edit-end" type="number" step="1" value="${round(item.endX,2)}"></label></div><div class="wl-actions"><button class="primary" id="wl-save-surface-transition">Save Surface Blend</button><button id="wl-surface-playhead">Move playhead to start</button><button class="danger" id="wl-delete-surface-transition">Delete</button></div>`;
    $('wl-surface-edit-to').addEventListener('change',()=>applySurfacePreview($('wl-surface-edit-preview'),$('wl-surface-edit-preview-label'),$('wl-surface-edit-to').value));
    $('wl-save-surface-transition').addEventListener('click',()=>{pushHistory('Edit terrain surface transition');const start=snapTo(number($('wl-surface-edit-start').value,item.startX),RANGE_SNAP),end=snapTo(number($('wl-surface-edit-end').value,item.endX),RANGE_SNAP),list=state.terrainSurfaces.transitions,index=list.indexOf(item),prev=list[index-1],next=list[index+1];if(end<=start||(prev&&start<=prev.endX)||(next&&end>=next.startX)){toast('Surface blend must stay between its neighbours and have a positive length.');return;}const to=$('wl-surface-edit-to').value;if(!surfaceDef(to)||to===item.from){toast('Choose a target surface different from the source.');return;}item.startX=start;item.endX=end;item.to=to;state.terrainSurfaces=normaliseTerrainSurfaceState(state.terrainSurfaces);saveTerrainSurfaceState();render();toast('Terrain surface blend saved.');});
    $('wl-surface-playhead').addEventListener('click',()=>{state.playheadX=item.startX;select('playhead','player');});$('wl-delete-surface-transition').addEventListener('click',()=>{if(!confirm(`Delete ${surfaceLabel(item.from)} → ${surfaceLabel(item.to)} surface blend?`))return;pushHistory('Delete terrain surface transition');state.terrainSurfaces.transitions=state.terrainSurfaces.transitions.filter(t=>t.id!==item.id);state.terrainSurfaces=normaliseTerrainSurfaceState(state.terrainSurfaces);state.selected=null;saveTerrainSurfaceState();render();toast('Terrain surface blend deleted.');});
  }

  function profileIsUsed(biomeId,profileId){
    if(state.biomes.defaultBiome===biomeId&&state.biomes.defaultProfile===profileId)return true;
    return (state.biomes.transitions||[]).some(item=>
      (item.from===biomeId&&(item.fromProfile||'default')===profileId)||
      (item.to===biomeId&&(item.toProfile||'default')===profileId)
    );
  }

  function uniqueProfileId(biomeId,label){
    const profiles=state.biomes.profiles?.[biomeId]||{};
    const base=sanitiseProfileId(label);
    if(!profiles[base])return base;
    let i=2;while(profiles[`${base}-${i}`])i+=1;return`${base}-${i}`;
  }

  function createBiomeProfile(biomeId,{sourceProfile='default',duplicate=false}={}){
    const profiles=state.biomes.profiles?.[biomeId];if(!profiles)return;
    const source=profiles[sourceProfile]||profiles.default;
    const suggested=duplicate?`${source.label} Copy`:'New Profile';
    const entered=prompt('Profile name',suggested);if(entered==null)return;
    const label=String(entered).trim();if(!label)return;
    const id=uniqueProfileId(biomeId,label);
    const base=duplicate?source:profiles.default;
    pushHistory(duplicate?'Duplicate biome profile':'Create biome profile');
    profiles[id]={id,label:label.slice(0,60),assets:clone(base.assets||{})};
    saveBiomeState();
    refreshBiomeLibraryUi({preferredManage:biomeId,preferredTo:biomeId});
    if(els.biomeToProfile)els.biomeToProfile.value=id;
    select('biome-profile',biomeProfileKey(biomeId,id));
    toast(`${biomeLabel(biomeId)} / ${label} created.`);
  }

  function renderBiomeProfileSelection(key){
    if(key==='global')return renderGlobalBiomeAssetsSelection();
    const parsed=parseBiomeProfileKey(key),id=parsed.biome,profileId=parsed.profile;
    if(!biomeDef(id)){state.selected=null;return renderSelection();}
    const profile=profileRecord(id,profileId);if(!profile){state.selected=null;return renderSelection();}
    const owned=BIOME_ASSET_CATALOG.filter(asset=>biomeOwnerForAsset(asset.name)===id);
    const totalDensity=owned.reduce((sum,asset)=>sum+number(profileEntry(id,profileId,asset.name)?.density,0),0);
    const assignable=BIOME_ASSET_CATALOG.filter(asset=>biomeOwnerForAsset(asset.name)!==id);
    const profileOptions=Object.values(state.biomes.profiles?.[id]||{}).map(p=>`<option value="${escapeAttr(p.id)}"${p.id===profileId?' selected':''}>${escapeHtml(p.label)}</option>`).join('');
    const canDelete=profileId!=='default'&&!profileIsUsed(id,profileId);

    els.selection.innerHTML=`<h2>${escapeHtml(biomeLabel(id))} / ${escapeHtml(profile.label)}</h2>
      <p class="muted">Profiles share the same ${escapeHtml(biomeLabel(id))} asset ownership but can use different Density and Max values. Transitioning between two profiles of this biome blends those values without loading another biome pack.</p>
      <div class="wl-selection-form">
        <label class="wide">Profile<select id="wl-biome-profile-select">${profileOptions}</select></label>
        <label class="wide">Assign / move asset<select id="wl-biome-assign"><option value="">Choose an asset…</option>${assignable.map(asset=>`<option value="${escapeAttr(asset.name)}">${escapeHtml(asset.label)} · ${escapeHtml(biomeLabel(biomeOwnerForAsset(asset.name))||'Global')}</option>`).join('')}</select></label>
      </div>
      <div class="wl-actions">
        <button class="primary" id="wl-profile-new">＋ New Profile</button>
        <button id="wl-profile-duplicate">Duplicate Profile</button>
        <button id="wl-profile-rename">Rename Profile</button>
        <button class="danger" id="wl-profile-delete"${canDelete?'':' disabled'}>Delete Profile</button>
        ${biomeIsBuiltIn(id)?'':`<button id="wl-biome-rename">Rename Biome</button><button class="danger" id="wl-biome-delete"${biomeIsUsed(id)?' disabled':''}>Delete Biome</button>`}
        <button id="wl-biome-assign-btn">Assign asset to ${escapeHtml(biomeLabel(id))}</button>
        <button data-profile-open="global">Global / Unbound</button>
      </div>
      <div class="wl-biome-status-pills"><span class="wl-pill">${owned.length} assigned assets</span><span class="wl-pill">${round(totalDensity,1)} target placements / 10 m</span>${profileIsUsed(id,profileId)?'<span class="wl-pill">Used by world</span>':''}</div>
      <div class="wl-biome-asset-table">${owned.map(asset=>biomeAssetRowHtml(asset,id,profileId)).join('')||'<p class="muted">No assets assigned.</p>'}</div>
      <p class="muted">The Default profile is permanent. Other profiles can be deleted only while no transition refers to them. For settlement approaches, duplicate Default, reduce trees/ground dressing as needed, then transition Woodland → Woodland using that new profile.</p>`;

    $('wl-biome-profile-select').addEventListener('change',()=>select('biome-profile',biomeProfileKey(id,$('wl-biome-profile-select').value)));
    $('wl-profile-new').addEventListener('click',()=>createBiomeProfile(id,{sourceProfile:'default',duplicate:false}));
    $('wl-profile-duplicate').addEventListener('click',()=>createBiomeProfile(id,{sourceProfile:profileId,duplicate:true}));
    $('wl-profile-rename').addEventListener('click',()=>{
      const entered=prompt('Profile name',profile.label);if(entered==null)return;const label=String(entered).trim();if(!label)return;
      pushHistory('Rename biome profile');profile.label=label.slice(0,60);saveBiomeState();render();select('biome-profile',biomeProfileKey(id,profileId));toast('Profile renamed.');
    });
    $('wl-profile-delete').addEventListener('click',()=>{
      if(profileId==='default'||profileIsUsed(id,profileId))return;
      if(!confirm(`Delete ${biomeStateLabel(id,profileId)}?`))return;
      pushHistory('Delete biome profile');delete state.biomes.profiles[id][profileId];saveBiomeState();refreshBiomeLibraryUi({preferredManage:id,preferredTo:id});select('biome-profile',biomeProfileKey(id,'default'));toast('Profile deleted.');
    });
    $('wl-biome-rename')?.addEventListener('click',()=>renameBiome(id));
    $('wl-biome-delete')?.addEventListener('click',()=>deleteBiome(id));

    bindBiomeAssetRows(id,profileId);
    $('wl-biome-assign-btn').addEventListener('click',()=>{
      const name=$('wl-biome-assign').value;if(!name)return;pushHistory('Assign biome asset');assignAssetOwner(name,id);saveBiomeState();renderSelection();renderBiomeTrack();toast(`${BIOME_ASSET_BY_NAME.get(name)?.label||name} → ${biomeLabel(id)}.`);
    });
    els.selection.querySelectorAll('[data-profile-open]').forEach(button=>button.addEventListener('click',()=>select('biome-profile',button.dataset.profileOpen)));
  }

  function biomeAssetRowHtml(asset,owner,profileId='default'){
    const entry=biomeDef(owner)?profileEntry(owner,profileId,asset.name):null;
    return `<div class="wl-biome-asset-row" data-biome-asset="${escapeAttr(asset.name)}">
      <div><strong>${escapeHtml(asset.label)}</strong><small>${escapeHtml(asset.category)} · ${escapeHtml(asset.name)}</small></div>
      <label class="owner">Owner<select data-asset-owner>${[...biomeIds(),GLOBAL_BIOME_OWNER].map(id=>`<option value="${id}"${id===owner?' selected':''}>${id===GLOBAL_BIOME_OWNER?'Global':biomeLabel(id)}</option>`).join('')}</select></label>
      ${entry?`<label>Density / 10m<input data-asset-density type="number" min="0" max="100" step="0.1" value="${round(entry.density,2)}"></label><label>Max / 10m<input data-asset-max type="number" min="0" max="100" step="1" value="${Math.round(entry.max)}"></label>`:'<span></span><span></span>'}
    </div>`;
  }

  function renderGlobalBiomeAssetsSelection(){
    const owned=BIOME_ASSET_CATALOG.filter(asset=>biomeOwnerForAsset(asset.name)===GLOBAL_BIOME_OWNER);
    const assignable=BIOME_ASSET_CATALOG.filter(asset=>biomeOwnerForAsset(asset.name)!==GLOBAL_BIOME_OWNER);
    els.selection.innerHTML=`<h2>Global / Unbound Environment</h2>
      <p class="muted">These assets sit outside biome profiles and remain available for manual placement everywhere.</p>
      <div class="wl-biome-status-pills"><span class="wl-pill">${owned.length} global assets</span><span class="wl-pill">No procedural profile</span></div>
      <div class="wl-selection-form"><label class="wide">Make asset Global / Unbound<select id="wl-biome-assign"><option value="">Choose an asset…</option>${assignable.map(asset=>`<option value="${escapeAttr(asset.name)}">${escapeHtml(asset.label)} · ${escapeHtml(biomeLabel(biomeOwnerForAsset(asset.name)))}</option>`).join('')}</select></label></div>
      <div class="wl-actions"><button id="wl-biome-assign-btn">Make Global / Unbound</button>${biomeIds().map(id=>`<button data-profile-open="${escapeAttr(biomeProfileKey(id,'default'))}">${escapeHtml(biomeLabel(id))} Profiles</button>`).join('')}</div>
      <div class="wl-biome-asset-table">${owned.map(asset=>biomeAssetRowHtml(asset,GLOBAL_BIOME_OWNER)).join('')||'<p class="muted">No global assets.</p>'}</div>`;
    bindBiomeAssetRows(null,null);
    $('wl-biome-assign-btn').addEventListener('click',()=>{const name=$('wl-biome-assign').value;if(!name)return;pushHistory('Make environment asset global');assignAssetOwner(name,GLOBAL_BIOME_OWNER);saveBiomeState();renderSelection();toast(`${BIOME_ASSET_BY_NAME.get(name)?.label||name} is Global / Unbound.`);});
    els.selection.querySelectorAll('[data-profile-open]').forEach(button=>button.addEventListener('click',()=>select('biome-profile',button.dataset.profileOpen)));
  }

  function assignAssetOwner(name,owner){
    if(!BIOME_ASSET_BY_NAME.has(name))return;
    for(const id of biomeIds()){
      for(const profile of Object.values(state.biomes.profiles?.[id]||{}))delete profile.assets?.[name];
    }
    state.biomes.assetOwners[name]=owner;
    if(biomeDef(owner)){
      const def=BIOME_ASSET_BY_NAME.get(name);
      for(const profile of Object.values(state.biomes.profiles?.[owner]||{})){
        profile.assets||={};
        profile.assets[name]={density:Number(def.density)||0,max:Math.max(0,Math.round(Number(def.max)||0))};
      }
    }
  }

  function bindBiomeAssetRows(biomeId,profileId){
    els.selection.querySelectorAll('[data-biome-asset]').forEach(row=>{
      const name=row.dataset.biomeAsset,ownerSelect=row.querySelector('[data-asset-owner]'),density=row.querySelector('[data-asset-density]'),max=row.querySelector('[data-asset-max]');
      ownerSelect?.addEventListener('change',()=>{pushHistory('Change biome asset owner');assignAssetOwner(name,ownerSelect.value);saveBiomeState();renderSelection();toast(`${BIOME_ASSET_BY_NAME.get(name)?.label||name} ownership updated.`);});
      density?.addEventListener('change',()=>{const owner=biomeId||biomeOwnerForAsset(name),entry=profileEntry(owner,profileId||'default',name);if(!entry)return;pushHistory('Change biome profile density');entry.density=RigClamp(number(density.value,entry.density),0,100);saveBiomeState();renderSelection();});
      max?.addEventListener('change',()=>{const owner=biomeId||biomeOwnerForAsset(name),entry=profileEntry(owner,profileId||'default',name);if(!entry)return;pushHistory('Change biome profile cap');entry.max=Math.max(0,Math.round(number(max.value,entry.max)));saveBiomeState();renderSelection();});
    });
  }


  function renderPuzzleSelection(p){
    const mods=(p.worldModifiers||[]).map(mod=>`<span class="wl-pill">${escapeHtml(mod.type||'modifier')}</span>`).join('')||'<span class="muted">No owned modifier recorded in the current start snapshot.</span>';
    els.selection.innerHTML=`<h2>${escapeHtml(p.label)}</h2><p class="muted">Puzzle Instance · ${escapeHtml(p.id)}</p><div>${mods}</div>
      <div class="wl-selection-form"><label>Marker X<input id="wl-puzzle-x" type="number" step="0.1" value="${round(p.x,3)}"></label><label>Extent<input type="text" readonly value="${round(p.minX,1)} → ${round(p.maxX,1)} m"></label></div>
      ${p.pending?`<p class="muted">Move queued from ${round(p.actualX,2)} m to ${round(p.x,2)} m. The game applies it through its normal puzzle-move system on next load.</p>`:''}
      <div class="wl-actions"><button class="primary" id="wl-queue-puzzle">${p.pending?'Update queued move':'Queue move'}</button><button id="wl-open-game">Jump to Game</button><button id="wl-playhead-to-puzzle">Move playhead here</button>${p.pending?'<button id="wl-cancel-move">Cancel queued move</button>':''}</div>`;
    $('wl-queue-puzzle').addEventListener('click',()=>{
      pushHistory('Queue puzzle move');
      const x=number($('wl-puzzle-x').value,p.x);
      queuePuzzleMove(p.id,x);refreshGameData();select('puzzle',p.id);toast('Puzzle move queued.');
    });
    $('wl-open-game').addEventListener('click',()=>{
      const x=number($('wl-puzzle-x').value,p.x);
      if(Math.abs(x-p.actualX)>.0001)queuePuzzleMove(p.id,x);
      location.href=projectUrl(`play.html?worldX=${encodeURIComponent(x)}&from=world-lab`);
    });
    $('wl-playhead-to-puzzle').addEventListener('click',()=>{state.playheadX=p.x;select('playhead','player');});
    $('wl-cancel-move')?.addEventListener('click',()=>{
      pushHistory('Cancel puzzle move');
      delete state.pending[p.id];saveJson(STORAGE.pending,state.pending);refreshGameData();select('puzzle',p.id);toast('Queued move cancelled.');
    });
  }

  function renderWorldGroupSelection(group){
    const ex=group.exclusion&&typeof group.exclusion==='object'?group.exclusion:null;
    const exclusionText=ex?.enabled!==false&&ex?`${round(number(ex.width,0),1)} × ${round(number(ex.depth,0),1)} m`:'Off';
    els.selection.innerHTML=`<h2>${escapeHtml(group.label)}</h2><p class="muted">World Group · ${escapeHtml(group.id)}</p>
      <div class="wl-biome-status-pills"><span class="wl-pill">${group.memberCount} ${group.memberCount===1?'asset':'assets'}</span><span class="wl-pill">Exclusion ${escapeHtml(exclusionText)}</span>${group.templateId?'<span class="wl-pill">Template instance</span>':''}</div>
      <div class="wl-selection-form"><label>Anchor X<input id="wl-world-group-x" type="number" step="0.1" value="${round(group.x,3)}"></label><label>Extent<input type="text" readonly value="${round(group.minX,1)} → ${round(group.maxX,1)} m"></label><label>Depth Z<input type="text" readonly value="${round(group.z,2)}"></label><label>Status<input type="text" readonly value="${group.pending?'Move queued':'Placed'}"></label></div>
      ${group.pending?`<p class="muted">Move queued from ${round(group.actualX,2)} m to ${round(group.x,2)} m. The game applies it using the normal terrain-aware World Group move on next load.</p>`:'<p class="muted">Drag the selected group block horizontally to adjust pacing. The move is queued so the game can re-ground every child correctly when it loads.</p>'}
      <div class="wl-actions"><button class="primary" id="wl-queue-world-group">${group.pending?'Update queued move':'Queue move'}</button><button id="wl-open-world-group">Jump to Game</button><button id="wl-playhead-world-group">Move playhead here</button>${group.pending?'<button id="wl-cancel-world-group">Cancel queued move</button>':''}</div>`;
    $('wl-queue-world-group').addEventListener('click',()=>{pushHistory('Queue World Group move');const x=number($('wl-world-group-x').value,group.x);queueWorldGroupMove(group.id,x);refreshGameData();select('world-group',group.id);toast('World Group move queued.');});
    $('wl-open-world-group').addEventListener('click',()=>{const x=number($('wl-world-group-x').value,group.x);if(Math.abs(x-group.actualX)>.0001)queueWorldGroupMove(group.id,x);location.href=projectUrl(`play.html?worldX=${encodeURIComponent(x)}&from=world-lab`);});
    $('wl-playhead-world-group').addEventListener('click',()=>{state.playheadX=group.x;select('playhead','player');});
    $('wl-cancel-world-group')?.addEventListener('click',()=>{pushHistory('Cancel World Group move');cancelWorldGroupMove(group.id);select('world-group',group.id);toast('Queued World Group move cancelled.');});
  }

  function terrainLayerControlHtml(index,layerId){
    const info=terrainLayerModeInfo(index,layerId);
    const explicit=info.mode==='explicit';
    const offset=terrainLayerOffsetAt(index,layerId);
    const height=terrainLayerSectionHeight(index,layerId);
    const label=TERRAIN_LAYERS[layerId]?.label||layerId;
    const sliderValue=explicit?height:offset;
    return `<div class="wl-layer-control" data-layer="${layerId}">
      <div class="wl-layer-control-head"><strong>${escapeHtml(label)}</strong><span>${explicit?'Explicit':'Linked'} · ${height>=0?'+':''}${round(height,2)} m</span></div>
      <div class="wl-selection-form compact">
        <label>Mode<select data-layer-mode="${layerId}"><option value="derived"${explicit?'':' selected'}>Linked to Path</option><option value="explicit"${explicit?' selected':''}>Explicit</option></select></label>
        <label class="wl-layer-slider"><span>${explicit?'Height':'Offset'} <b data-layer-live="${layerId}">${sliderValue>=0?'+':''}${round(sliderValue,2)} m</b></span><input data-layer-value="${layerId}" type="range" step="${explicit?'0.1':'0.05'}" min="${explicit?'-50':'-6'}" max="${explicit?'80':'6'}" value="${round(sliderValue,2)}"></label>
      </div>
      <small>${explicit?'Holds its own world height from this section until you link it again.':'Offset is held from this section forward while the strip follows the Path profile.'}</small>
    </div>`;
  }

  function renderSectionSelection(index){
    const bounds=sectionBounds(index);
    const type=state.terrain?.types?.[String(index)]||'normal';
    const settings=state.terrain?.settings?.[String(index)]||{};
    const hidden=Array.isArray(state.terrain?.hidden)&&state.terrain.hidden.map(Number).includes(index);
    const collisionDisabled=Array.isArray(state.terrain?.collisionDisabled)&&state.terrain.collisionDisabled.map(Number).includes(index);
    const mods=modifierEntries().filter(mod=>mod.endX>bounds.min&&mod.startX<bounds.max);
    const modRows=mods.length?mods.map(mod=>`<button class="wl-mod-row" type="button" data-mod-id="${escapeAttr(mod.id)}"><strong>${escapeHtml(mod.type.toUpperCase())}</strong><span>${escapeHtml(mod.puzzleLabel)} · ${round(mod.startX,1)} → ${round(mod.endX,1)} m</span></button>`).join(''):'<p class="muted">No puzzle-owned terrain modifiers intersect this section.</p>';
    const height=terrainSectionHeight(index);
    const linked=state.terrain?.linkSubsequent!==false;
    els.selection.innerHTML=`<h2>Section ${index}</h2><p class="muted">Runtime terrain chunk · master path-height point</p>
      <div class="wl-selection-form">
        <label>Centre<input readonly value="${round(bounds.center,1)} m"></label>
        <label>Range<input readonly value="${round(bounds.min,1)} → ${round(bounds.max,1)} m"></label>
        <label>Path height<input id="wl-section-height" type="number" step="0.1" min="-50" max="80" value="${round(height,2)}"></label>
        <label>Link later sections<select id="wl-section-link"><option value="1"${linked?' selected':''}>On</option><option value="0"${linked?'':' selected'}>Off</option></select></label>
        <label>Base terrain<input readonly value="${escapeAttr(type)}"></label>
        <label>Hidden<input readonly value="${hidden?'Yes':'No'}"></label>
        <label>Collision disabled<input readonly value="${collisionDisabled?'Yes':'No'}"></label>
      </div>
      <h3>Depth layers</h3>
      <p class="muted">Linked strips follow the Path using their normal smoothing plus an authored offset. Switch a strip to Explicit when you want it to stop following the climb and hold its own elevation.</p>
      <div class="wl-layer-controls">${TERRAIN_DETAIL_IDS.map(id=>terrainLayerControlHtml(index,id)).join('')}</div>
      <h3>Active modifiers</h3><div class="wl-mod-list">${modRows}</div>
      <div class="wl-actions"><button class="primary" id="wl-section-height-apply">Apply height</button><button id="wl-section-playhead">Move playhead to centre</button></div>`;
    els.selection.querySelectorAll('[data-mod-id]').forEach(button=>button.addEventListener('click',()=>select('modifier',button.dataset.modId)));
    $('wl-section-height-apply').addEventListener('click',()=>{
      pushHistory('Change terrain height');
      const link=$('wl-section-link').value!=='0';
      state.terrain.linkSubsequent=link;
      if(els.terrainLinkHeight)els.terrainLinkHeight.checked=link;
      const changed=setTerrainSectionHeight(index,number($('wl-section-height').value,height),link);
      if(changed){render();toast(link?'Height changed · later sections shifted.':'Height changed locally.');}else renderSelection();
    });
    $('wl-section-link').addEventListener('change',()=>{state.terrain.linkSubsequent=$('wl-section-link').value!=='0';saveJson(STORAGE.terrain,state.terrain);if(els.terrainLinkHeight)els.terrainLinkHeight.checked=state.terrain.linkSubsequent;});
    els.selection.querySelectorAll('[data-layer-mode]').forEach(selectEl=>selectEl.addEventListener('change',()=>{
      const layerId=selectEl.dataset.layerMode;pushHistory(`Change ${TERRAIN_LAYERS[layerId]?.label||layerId} mode`);setTerrainLayerMode(index,layerId,selectEl.value);render();toast(`${TERRAIN_LAYERS[layerId]?.label||layerId} → ${selectEl.value==='explicit'?'Explicit':'Linked'}.`);
    }));
    els.selection.querySelectorAll('[data-layer-value]').forEach(input=>{
      input.addEventListener('input',()=>{
        const layerId=input.dataset.layerValue;const live=els.selection.querySelector(`[data-layer-live="${layerId}"]`);const value=number(input.value,0);
        if(live)live.textContent=`${value>=0?'+':''}${round(value,2)} m`;
      });
      input.addEventListener('change',()=>{
        const layerId=input.dataset.layerValue;const info=terrainLayerModeInfo(index,layerId);pushHistory(`Change ${TERRAIN_LAYERS[layerId]?.label||layerId}`);
        if(info.mode==='explicit')setTerrainLayerExplicitHeight(index,layerId,number(input.value,terrainLayerSectionHeight(index,layerId)));
        else setTerrainLayerOffset(index,layerId,number(input.value,terrainLayerOffsetAt(index,layerId)));
        render();toast(`${TERRAIN_LAYERS[layerId]?.label||layerId} updated.`);
      });
    });
    $('wl-section-playhead').addEventListener('click',()=>{state.playheadX=bounds.center;select('playhead','player');});
  }

  function renderModifierSelection(mod){
    const raw=mod.raw||{};
    const first=sectionIndexAt(mod.startX+0.0001);
    const last=sectionIndexAt(mod.endX-0.0001);
    const affected=first===last?`S${first}`:`S${first} → S${last}`;
    const detail=[];
    if(Number.isFinite(Number(raw.bedDepth)))detail.push(`<span class="wl-pill">Bed depth ${round(raw.bedDepth,2)} m</span>`);
    if(Number.isFinite(Number(raw.waterAboveBed)))detail.push(`<span class="wl-pill">Water above bed ${round(raw.waterAboveBed,2)} m</span>`);
    if(Number.isFinite(Number(raw.bankMargin)))detail.push(`<span class="wl-pill">Bank margin ${round(raw.bankMargin,2)} m</span>`);
    if(raw.collisionGap!==undefined)detail.push(`<span class="wl-pill">Collision gap ${raw.collisionGap?'Yes':'No'}</span>`);
    if(raw.bankDressing?.enabled)detail.push(`<span class="wl-pill">Bank dressing ${escapeHtml(raw.bankDressing.style||'enabled')}</span>`);
    els.selection.innerHTML=`<h2>${escapeHtml(mod.type.toUpperCase())} Modifier</h2><p class="muted">Owned by ${escapeHtml(mod.puzzleLabel)}</p>
      <div class="wl-selection-form">
        <label>World centre<input readonly value="${round(mod.centre,3)} m"></label>
        <label>Relative centre<input readonly value="${round(mod.relativeCenter,3)} m"></label>
        <label>World range<input readonly value="${round(mod.startX,2)} → ${round(mod.endX,2)} m"></label>
        <label>Width<input readonly value="${round(mod.width,2)} m"></label>
        <label>Affected sections<input readonly value="${affected}"></label>
        <label>Owner role<input readonly value="${escapeAttr(mod.ownerRole||'—')}"></label>
      </div>
      <div>${detail.join('')||'<span class="muted">No additional modifier properties.</span>'}</div>
      <div class="wl-actions"><button class="primary" id="wl-mod-owner">Select owner puzzle</button><button id="wl-mod-playhead">Move playhead here</button></div>`;
    $('wl-mod-owner').addEventListener('click',()=>select('puzzle',mod.puzzleId));
    $('wl-mod-playhead').addEventListener('click',()=>{state.playheadX=mod.centre;select('playhead','player');});
  }

  function renderPlayheadSelection(){
    els.selection.innerHTML=`<h2>Playhead</h2><p class="muted">Temporary test-start position for player mode.</p>
      <div class="wl-selection-form"><label>World X<input id="wl-playhead-x" type="number" step="0.1" value="${round(state.playheadX,2)}"></label></div>
      <div class="wl-actions"><button class="primary" id="wl-playhead-go">Play From Here</button><button id="wl-playhead-set">Set position</button></div>`;
    $('wl-playhead-set').addEventListener('click',()=>{state.playheadX=number($('wl-playhead-x').value,state.playheadX);render();toast('Playhead moved.');});
    $('wl-playhead-go').addEventListener('click',()=>{state.playheadX=number($('wl-playhead-x').value,state.playheadX);playFromHere();});
  }

  function renderElementSelection(item){
    const range=RANGE_TYPES.has(item.type);
    els.selection.innerHTML=`<h2>${escapeHtml(item.label||TYPE_LABEL[item.type]||item.type)}</h2><p class="muted">${escapeHtml(TYPE_LABEL[item.type]||item.type)} · ${escapeHtml(item.id)}</p>
      <div class="wl-selection-form"><label>Label<input id="wl-el-label" value="${escapeAttr(item.label||'')}"></label><label>Type<select id="wl-el-type">${Object.entries(TYPE_LABEL).map(([v,l])=>`<option value="${v}"${v===item.type?' selected':''}>${escapeHtml(l)}</option>`).join('')}</select></label><label>Start / X<input id="wl-el-start" type="number" step="${range?RANGE_SNAP:0.1}" value="${round(item.startX,3)}"></label><label>End / X<input id="wl-el-end" type="number" step="${range?RANGE_SNAP:0.1}" value="${round(item.endX,3)}"${range?'':' disabled'}></label><label>Owner<input id="wl-el-owner" value="${escapeAttr(item.owner||'world')}"></label><label class="wide">Notes<textarea id="wl-el-notes">${escapeHtml(item.notes||'')}</textarea></label></div>
      <div class="wl-actions"><button class="primary" id="wl-save-element">Save</button><button id="wl-jump-element">Jump to Game</button><button id="wl-element-playhead">Move playhead here</button><button class="danger" id="wl-delete-element">Delete</button></div>`;
    $('wl-save-element').addEventListener('click',()=>{
      pushHistory('Edit world element');
      item.label=$('wl-el-label').value.trim()||TYPE_LABEL[item.type]||item.type;
      item.type=$('wl-el-type').value;
      if(RANGE_TYPES.has(item.type)){
        item.startX=snapTo(number($('wl-el-start').value,item.startX),RANGE_SNAP);
        item.endX=Math.max(item.startX+RANGE_SNAP,snapTo(number($('wl-el-end').value,item.endX),RANGE_SNAP));
      }else{
        item.startX=number($('wl-el-start').value,item.startX);
        item.endX=item.startX;
      }
      item.owner=$('wl-el-owner').value.trim()||'world';
      item.notes=$('wl-el-notes').value;
      saveElements();render();toast('World Element saved.');
    });
    $('wl-jump-element').addEventListener('click',()=>{location.href=projectUrl(`play.html?worldX=${encodeURIComponent(item.startX)}&from=world-lab`);});
    $('wl-element-playhead').addEventListener('click',()=>{state.playheadX=item.startX;select('playhead','player');});
    $('wl-delete-element').addEventListener('click',()=>{
      if(!confirm(`Delete ${item.label||TYPE_LABEL[item.type]||item.type}?`))return;
      pushHistory('Delete world element');
      state.elements=state.elements.filter(e=>e.id!==item.id);
      state.selected=null;
      saveElements();render();
    });
  }

  function queuePuzzleMove(id,x){
    if(!Number.isFinite(Number(x)))return;
    state.pending[id]={x:Number(x),queuedAt:Date.now()};
    saveJson(STORAGE.pending,state.pending);
    const p=findPuzzle(id);
    if(p){p.x=Number(x);p.minX=p.x+p.minLocal;p.maxX=p.x+p.maxLocal;p.pending=true;}
    render();
  }


  function queueWorldGroupMove(groupId,x){
    state.groupMoves||={};state.groupMoves[groupId]={x:round(number(x,0),3),updatedAt:Date.now()};saveJson(STORAGE.groupMoves,state.groupMoves);
    const group=findWorldGroup(groupId);if(group){group.pending=true;group.x=state.groupMoves[groupId].x;group.minX=group.x+group.minLocal;group.maxX=group.x+group.maxLocal;}
  }

  function cancelWorldGroupMove(groupId){
    if(!state.groupMoves?.[groupId])return;
    delete state.groupMoves[groupId];saveJson(STORAGE.groupMoves,state.groupMoves);refreshGameData();
  }

  function addElement(){
    pushHistory('Add world element');
    const type=els.newType.value;
    const label=els.newLabel.value.trim()||TYPE_LABEL[type]||type;
    const range=RANGE_TYPES.has(type);
    const rawStart=number(els.newStart.value,0);
    const start=range?snapTo(rawStart,RANGE_SNAP):rawStart;
    const end=range?Math.max(start+RANGE_SNAP,snapTo(number(els.newEnd.value,start+10),RANGE_SNAP)):start;
    const item={id:uniqueId('world'),type,label,startX:start,endX:end,owner:els.newOwner.value.trim()||'world',notes:'',createdAt:Date.now()};
    state.elements.push(item);
    saveElements();
    state.selected={kind:'element',id:item.id};
    render();toast('World Element added.');
  }

  function loadElements(){
    const raw=loadJson(STORAGE.elements,null);
    const list=Array.isArray(raw)?raw:(Array.isArray(raw?.elements)?raw.elements:[]);
    return list.filter(e=>e&&e.id&&e.type).map(e=>({...e,startX:number(e.startX,0),endX:number(e.endX,e.startX)}));
  }

  function saveElements(){
    saveJson(STORAGE.elements,{version:1,updatedAt:Date.now(),elements:state.elements});
    const assetCount=sceneDressingEntries().length,groupCount=state.worldGroups.length,transitionCount=state.biomes?.transitions?.length||0,surfaceTransitionCount=state.terrainSurfaces?.transitions?.length||0;
    els.status.textContent=`${state.puzzles.length} puzzles · ${groupCount} World Group${groupCount===1?'':'s'} · ${(state.sequences||[]).length} sequence${(state.sequences||[]).length===1?'':'s'} · ${transitionCount} biome/profile transition${transitionCount===1?'':'s'} · ${surfaceTransitionCount} surface blend${surfaceTransitionCount===1?'':'s'} · ${state.elements.filter(e=>TYPE_TRACK[e.type]!=='legacy').length} World Elements${assetCount?` · ${assetCount} standalone world asset${assetCount===1?'':'s'}`:''}`;
    syncUndoUi();
  }

  function exportStore(key,fallback=null){
    return loadJson(key,fallback);
  }

  // v204: capture the puzzle sandbox's independent saved keys without
  // parsing or dropping legacy fields. This supplements the structured world
  // handoff, rather than changing the legacy v2 mappings.
  function capturePuzzleLabStorage(){
    const saved=[];
    for(let i=0;i<localStorage.length;i++){
      const key=localStorage.key(i);
      if(!/^sidescroll\.puzzle-lab\./i.test(key))continue;
      const value=localStorage.getItem(key);
      if(value!==null)saved.push({key,value});
    }
    return saved.sort((a,b)=>a.key.localeCompare(b.key));
  }

  // The "Export Complete Game" file was retired on 7 Nov 2026: Project Backup
  // (everything on the phone) and the Publish Lab (publishing) replace it. The
  // import below still restores files exported before then.

  function writeImportedStore(key,value){
    if(value===undefined)return;
    try{
      if(value===null)localStorage.removeItem(key);
      else localStorage.setItem(key,JSON.stringify(value));
    }catch(_){}
  }

  async function importCompleteGameDesign(event){
    const file=event.target.files?.[0];
    if(!file)return;
    try{
      const parsed=JSON.parse(await file.text());
      if(parsed?.format==='SideScrollWorldElements'){
        const list=Array.isArray(parsed.elements)?parsed.elements:[];
        if(!confirm('This is an older World Elements-only export. Import its World Elements into the current project?'))return;
        writeImportedStore(STORAGE.elements,{version:1,updatedAt:Date.now(),elements:list});
      }else if(parsed?.format==='SideScrollGameDesign'){
        // Reject malformed supplemental keys BEFORE the first storage write.
        if(parsed.formatVersion>=3 && parsed?.puzzles?.labStorage!==undefined){
          if(!Array.isArray(parsed.puzzles.labStorage)||parsed.puzzles.labStorage.length>100)throw new Error('Invalid Puzzle Lab storage list.');
          const ids=new Set();
          for(const item of parsed.puzzles.labStorage){
            if(!item||typeof item.key!=='string'||!/^sidescroll\.puzzle-lab\./i.test(item.key)
                ||typeof item.value!=='string'||ids.has(item.key))throw new Error('Invalid Puzzle Lab storage entry.');
            ids.add(item.key);
          }
        }
        if(!confirm('Import this complete SideScroll game design? Current saved world, puzzle, asset and related Lab data may be overwritten. Back up your current project first. Continue?'))return;
        const worldElements=Array.isArray(parsed?.world?.elements)?parsed.world.elements:null;
        if(worldElements)writeImportedStore(STORAGE.elements,{version:1,updatedAt:Date.now(),elements:worldElements});
        if(parsed?.world?.biomes!==undefined)writeImportedStore(STORAGE.biomes,parsed.world.biomes);
        if(parsed?.world?.terrainSurfaces!==undefined)writeImportedStore(STORAGE.terrainSurfaces,parsed.world.terrainSurfaces);
        if(parsed?.world?.terrain!==undefined)writeImportedStore(STORAGE.terrain,parsed.world.terrain);
        if(parsed?.world?.pendingPuzzleMoves!==undefined)writeImportedStore(STORAGE.pending,parsed.world.pendingPuzzleMoves);
        if(parsed?.world?.pendingWorldGroupMoves!==undefined)writeImportedStore(STORAGE.groupMoves,parsed.world.pendingWorldGroupMoves);
        if(parsed?.scene?.edits!==undefined)writeImportedStore(STORAGE.scene,parsed.scene.edits);
        if(parsed?.puzzles?.localLibrary!==undefined)writeImportedStore(STORAGE.puzzleLibrary,parsed.puzzles.localLibrary);
        if(parsed?.puzzles?.runtimeState!==undefined)writeImportedStore(STORAGE.puzzleState,parsed.puzzles.runtimeState);
        if(parsed?.puzzles?.savedStarts!==undefined)writeImportedStore(STORAGE.puzzleStarts,parsed.puzzles.savedStarts);
        if(parsed?.puzzles?.workshop!==undefined)writeImportedStore(STORAGE.puzzleWorkshop,parsed.puzzles.workshop);
        if(parsed?.puzzles?.exclusions!==undefined)writeImportedStore(STORAGE.puzzleExclusions,parsed.puzzles.exclusions);
        // Only restore known Puzzle Lab-owned keys. Do not interpret or
        // accidentally overwrite unrelated origin-wide storage entries.
        if(parsed.formatVersion>=3 && Array.isArray(parsed?.puzzles?.labStorage)){
          const seen=new Set();
          for(const entry of parsed.puzzles.labStorage){
            if(!entry||typeof entry.key!=='string'||!/^sidescroll\.puzzle-lab\./i.test(entry.key)
                ||typeof entry.value!=='string'||seen.has(entry.key))throw new Error('Invalid Puzzle Lab entries in import.');
            seen.add(entry.key);
          }
          for(const entry of parsed.puzzles.labStorage)localStorage.setItem(entry.key,entry.value);
        }
        if(parsed?.puzzles?.playerPuzzleState!==undefined)writeImportedStore('sidescroll.player.puzzle-state.v1',parsed.puzzles.playerPuzzleState);
        if(parsed?.assets?.behaviourOverrides!==undefined)writeImportedStore(STORAGE.assetBehaviours,parsed.assets.behaviourOverrides);
        if(parsed?.assets?.collisionDefaults!==undefined)writeImportedStore(STORAGE.assetCollisions,parsed.assets.collisionDefaults);
        if(parsed?.assets?.climbPaths!==undefined)writeImportedStore(STORAGE.assetClimbPaths,parsed.assets.climbPaths);
        if(parsed?.assets?.mechanisms!==undefined)writeImportedStore(STORAGE.assetMechanisms,parsed.assets.mechanisms);
        if(parsed?.assets?.sockets!==undefined)writeImportedStore(STORAGE.assetSockets,parsed.assets.sockets);
        if(parsed?.assets?.states!==undefined)writeImportedStore(STORAGE.assetStates,parsed.assets.states);
        if(parsed?.assets?.layout!==undefined)writeImportedStore(STORAGE.assetLayout,parsed.assets.layout);
        if(parsed?.collectables?.setup!==undefined)writeImportedStore(STORAGE.collectables,parsed.collectables.setup);
        if(parsed?.collectables?.inventory!==undefined)writeImportedStore(STORAGE.inventory,parsed.collectables.inventory);
        // v1 exports stored the camera tune directly in `camera`; v2 stores tune/follow.
        if(parsed?.camera?.tune!==undefined)writeImportedStore(STORAGE.cameraTune,parsed.camera.tune);
        else if(parsed?.camera && ('y' in parsed.camera || 'z' in parsed.camera || 'tilt' in parsed.camera))writeImportedStore(STORAGE.cameraTune,parsed.camera);
        if(parsed?.camera?.follow!==undefined)writeImportedStore(STORAGE.cameraFollow,parsed.camera.follow);
        if(parsed?.render?.fog!==undefined)writeImportedStore(STORAGE.renderFog,parsed.render.fog);
        if(parsed?.render?.post!==undefined)writeImportedStore(STORAGE.renderPost,parsed.render.post);
        if(parsed?.audio!==undefined)writeImportedStore(STORAGE.audio,parsed.audio);
        if(parsed?.labs?.concept!==undefined)writeImportedStore(STORAGE.conceptLab,parsed.labs.concept);
        // v1/v2 stored the old v1 Design Lab document under `design`.
        // v3 uses the live working v2 document and preserves v1 separately.
        if(parsed?.labs?.design!==undefined)writeImportedStore(parsed.formatVersion>=3?STORAGE.designLab:STORAGE.designLabLegacy,parsed.labs.design);
        if(parsed?.labs?.designLegacy!==undefined)writeImportedStore(STORAGE.designLabLegacy,parsed.labs.designLegacy);
        if(parsed?.labs?.animationClips!==undefined)writeImportedStore(STORAGE.animClips,parsed.labs.animationClips);
        if(parsed?.labs?.animationWalk!==undefined)writeImportedStore(STORAGE.animWalk,parsed.labs.animationWalk);
        if(parsed?.player?.position!==undefined)writeImportedStore(STORAGE.player,parsed.player.position);
        else if(parsed?.world?.playerPosition!==undefined)writeImportedStore(STORAGE.player,parsed.world.playerPosition);
        if(parsed?.player?.hints!==undefined && parsed.player.hints!==null)localStorage.setItem(STORAGE.playerHints,String(parsed.player.hints));
      }else{
        throw new Error('Unsupported export format');
      }
      state.elements=loadElements();
      refreshGameData();
      fitWorld(false);
      render();
      toast('Game data imported.');
    }catch(err){
      console.error(err);
      toast('Import failed.');
    }
    event.target.value='';
  }

  function renderSceneDressingSelection(item){
    const category=item.raw?.category||'dressing';
    const gameplay=item.raw?.gameplayType||'none';
    const biomeOwner=biomeOwnerForAsset(item.raw?.assetName||item.label);
    const imported=AssetLib?.isImportedName(item.raw?.assetName);
    els.selection.innerHTML=`<h2>${escapeHtml(item.label)}</h2><p class="muted">Placed ${imported?'imported ':''}asset · not in a puzzle or World Group · copy ${escapeHtml(item.id)}</p>
      <div class="wl-selection-form"><label>World X<input readonly value="${round(item.x,3)} m"></label><label>Depth Z<input readonly value="${round(item.z,3)}"></label><label>Width<input readonly value="${round(item.sx,2)} m"></label><label>Height<input readonly value="${round(item.sy,2)} m"></label><label>Category<input readonly value="${escapeAttr(category)}"></label><label>Gameplay<input readonly value="${escapeAttr(gameplay)}"></label><label>Biome owner<input readonly value="${escapeAttr(biomeOwner===GLOBAL_BIOME_OWNER?'Global / Unbound':biomeLabel(biomeOwner))}"></label></div>
      <p class="muted">World ownership is determined separately from gameplay behaviour, so interactive environment assets such as climbable rocks appear here too. Transform it in the in-game editor.</p>
      <div class="wl-actions"><button class="primary" id="wl-scene-dressing-jump">Jump to Game</button><button id="wl-scene-dressing-playhead">Move playhead here</button></div>`;
    $('wl-scene-dressing-jump').addEventListener('click',()=>{location.href=projectUrl(`play.html?worldX=${encodeURIComponent(item.x)}&from=world-lab`);});
    $('wl-scene-dressing-playhead').addEventListener('click',()=>{state.playheadX=item.x;select('playhead','player');});
  }

  function historySnapshot(label='World Lab change'){
    return {label,seqPlaced:clone(state.seqData?.placed),playerStart:clone(state.playerStart),elements:clone(state.elements),biomes:clone(state.biomes),terrainSurfaces:clone(state.terrainSurfaces),pending:clone(state.pending),groupMoves:clone(state.groupMoves),terrain:clone(state.terrain),playheadX:state.playheadX,selected:clone(state.selected)};
  }
  function pushHistory(label){
    state.history.push(historySnapshot(label));
    if(state.history.length>30)state.history.shift();
    syncUndoUi();
  }
  function syncUndoUi(){
    if(!els.undo)return;
    const last=state.history[state.history.length-1];
    els.undo.disabled=!last;
    els.undo.textContent=last?`Undo`:'Undo';
    els.undo.title=last?`Undo: ${last.label}`:'Nothing to undo';
  }
  function undoLast(){
    const snap=state.history.pop();
    if(!snap)return;
    state.elements=clone(snap.elements)||[];
    state.biomes=normaliseBiomeState(snap.biomes||defaultBiomeState());
    state.terrainSurfaces=normaliseTerrainSurfaceState(snap.terrainSurfaces||defaultTerrainSurfaceState());
    state.pending=clone(snap.pending)||{};
    state.groupMoves=clone(snap.groupMoves)||{};
    state.terrain=normaliseTerrainState(snap.terrain||{});
    state.playheadX=number(snap.playheadX,state.playheadX);
    state.selected=clone(snap.selected);
    if(snap.seqPlaced&&Seq){const data=Seq.load();for(const p of data.placed){const old=snap.seqPlaced.find(o=>o.id===p.id);if(old)p.x=old.x;}Seq.save(data);}
    if(snap.playerStart!==undefined)savePlayerStart(snap.playerStart);
    saveElements();
    saveBiomeState();
    saveTerrainSurfaceState();
    saveJson(STORAGE.pending,state.pending);
    saveJson(STORAGE.groupMoves,state.groupMoves);
    saveJson(STORAGE.terrain,state.terrain);
    refreshGameData();
    render();
    toast(`Undid ${snap.label}.`);
  }

  function bindPinchZoom(){
    const host=els.scroll;
    if(!host)return;
    let pinch=null;
    const touchDistance=touches=>Math.hypot(touches[0].clientX-touches[1].clientX,touches[0].clientY-touches[1].clientY);
    const midpointX=touches=>(touches[0].clientX+touches[1].clientX)*.5;
    host.addEventListener('touchstart',event=>{
      if(event.touches.length!==2)return;
      const rect=host.getBoundingClientRect();
      const mid=midpointX(event.touches)-rect.left;
      pinch={distance:Math.max(1,touchDistance(event.touches)),scale:state.scale,worldX:pxToX(host.scrollLeft+mid),mid};
    },{passive:true});
    host.addEventListener('touchmove',event=>{
      if(!pinch||event.touches.length!==2)return;
      event.preventDefault();
      const ratio=touchDistance(event.touches)/pinch.distance;
      const min=number(els.zoom.min,5),max=number(els.zoom.max,20);
      state.scale=Math.max(min,Math.min(max,pinch.scale*ratio));
      render();
      const rect=host.getBoundingClientRect();
      const mid=midpointX(event.touches)-rect.left;
      host.scrollLeft=Math.max(0,xToPx(pinch.worldX)-mid);
    },{passive:false});
    const end=event=>{if(event.touches.length<2)pinch=null;};
    host.addEventListener('touchend',end,{passive:true});
    host.addEventListener('touchcancel',()=>{pinch=null;},{passive:true});
  }

  function findPuzzle(id){return state.puzzles.find(p=>p.id===id)||null;}
  function findElement(id){return state.elements.find(e=>e.id===id)||null;}
  function findModifier(id){return modifierEntries().find(mod=>mod.id===id)||null;}
  function loadJson(key,fallback){try{const raw=localStorage.getItem(key);return raw==null?clone(fallback):(JSON.parse(raw)||clone(fallback));}catch(_){return clone(fallback);}}
  function saveJson(key,value){try{localStorage.setItem(key,JSON.stringify(value));}catch(_){}}
  function clone(v){return v==null?v:JSON.parse(JSON.stringify(v));}
  function number(v,f=0){const n=Number(v);return Number.isFinite(n)?n:Number(f)||0;}
  function round(v,p=2){const m=10**p;return Math.round(number(v)*m)/m;}
  function snapTo(v,step=1){const s=Math.max(0.0001,number(step,1));return round(Math.round(number(v)/s)*s,6);}
  function uniqueId(prefix){return `${prefix}-${Date.now().toString(36)}-${Math.floor(Math.random()*65535).toString(36)}`;}
  function escapeHtml(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
  function escapeAttr(v){return escapeHtml(v);}

  let toastTimer=0;
  function toast(msg){
    els.toast.textContent=msg;els.toast.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>els.toast.hidden=true,1800);
  }
  // Initialise only after all module constants (including terrain layer definitions)
  // have been created. Calling init earlier can hit the JavaScript temporal-dead-zone
  // when the first render asks for terrain profile data.
  init();
})();
