(() => {
  'use strict';

  const core = window.AnimLabCore;
  const controls = window.AnimLabControlSurface;
  const QuadrupedRig = window.SideScrollQuadrupedRig || null;
  const host = document.getElementById('animlab-extension');
  if (!core || !host) {
    console.error('[Anim Lab Stage 4] AnimLabCore or extension host is missing.');
    return;
  }

  const clamp = (v,lo,hi) => Math.max(lo,Math.min(hi,v));
  const clone = value => JSON.parse(JSON.stringify(value));
  const BASE_GAMEPLAY_SCALE = 2.31;
  const PREF_KEY = 'sidescroll.animlab.ik-view.v2';
  const LIMBS = Object.freeze({
    fn:{label:'Front Near',paw:'frontNearPaw',fk:'frontNearFkPaw',target:'frontNearIkTarget',side:'near'},
    ff:{label:'Front Far',paw:'frontFarPaw',fk:'frontFarFkPaw',target:'frontFarIkTarget',side:'far'},
    rn:{label:'Rear Near',paw:'rearNearPaw',fk:'rearNearFkPaw',target:'rearNearIkTarget',side:'near'},
    rf:{label:'Rear Far',paw:'rearFarPaw',fk:'rearFarFkPaw',target:'rearFarIkTarget',side:'far'}
  });

  let prefs = {showGround:true,speed:1};
  try {
    const saved=JSON.parse(localStorage.getItem(PREF_KEY)||'null');
    if(saved&&typeof saved==='object') prefs={showGround:saved.showGround!==false,speed:clamp(Number(saved.speed)||1,.5,1.5)};
  } catch (_) {}

  const ikSection=document.createElement('section');
  ikSection.className='animlab-section animlab-contact-section';
  ikSection.setAttribute('aria-labelledby','animlab-contact-title');
  ikSection.innerHTML=`
    <div class="animlab-section-title" id="animlab-contact-title">Paw IK</div>
    <p class="animlab-contact-note">Quadruped legs use persistent paw targets. Select a Paw Target in the Control Board, then move it with the viewport drag pad. Body motion does not carry the target with it, and there is no Plant / Release switch to key.</p>
    <div class="animlab-contact-status" id="animlab-contact-status">Select a Paw Target in the Control Board.</div>
    <div class="animlab-contact-actions animlab-contact-actions-simple">
      <button id="animlab-contact-capture" type="button">Capture Current Paw</button>
      <button id="animlab-contact-ground" type="button">Target to Ground</button>
      <button id="animlab-contact-example" class="animlab-contact-example" type="button">Reload Example Walk</button>
    </div>
  `;

  const groundSection=document.createElement('section');
  groundSection.className='animlab-section animlab-ground-motion-section';
  groundSection.setAttribute('aria-labelledby','animlab-ground-motion-title');
  groundSection.innerHTML=`
    <div class="animlab-section-title" id="animlab-ground-motion-title">Ground Motion</div>
    <p class="animlab-contact-note">Editor-only moving datum for spotting paw slip. At ×1 it represents the current quadruped gameplay stride. During stance, animate the paw target backwards with the ground; during swing, move it forwards and up.</p>
    <div class="animlab-segmented animlab-two">
      <button id="animlab-ground-motion-show" type="button">Moving Ground</button>
      <button id="animlab-ground-motion-reset" type="button">Speed ×1</button>
    </div>
    <label class="animlab-slider"><span>Ground speed</span><input id="animlab-ground-motion-speed" type="range" min="0.5" max="1.5" step="0.05" value="1"><output>×1.00</output></label>
    <div class="animlab-contact-status" id="animlab-ground-motion-status">Walk stride reference</div>
  `;

  const controlSection=host.querySelector('.animlab-control-section');
  if(controlSection){
    controlSection.insertAdjacentElement('afterend',ikSection);
    ikSection.insertAdjacentElement('afterend',groundSection);
  } else {
    host.appendChild(ikSection);host.appendChild(groundSection);
  }

  const $=id=>document.getElementById(id);
  const status=$('animlab-contact-status');
  const captureBtn=$('animlab-contact-capture');
  const groundBtn=$('animlab-contact-ground');
  const exampleBtn=$('animlab-contact-example');
  const groundShow=$('animlab-ground-motion-show');
  const groundReset=$('animlab-ground-motion-reset');
  const groundSpeed=$('animlab-ground-motion-speed');
  const groundSpeedOut=groundSpeed.parentElement.querySelector('output');
  const groundStatus=$('animlab-ground-motion-status');
  const groundNote=groundSection.querySelector('.animlab-contact-note'),groundNoteQuadruped=groundNote.textContent;

  function state(){ return core.getState(); }
  function currentAuthoringPose(){ return core.getAuthoringPose ? core.getAuthoringPose() : state().pose; }
  function selectedPrefix(){
    const control=controls?.getSelectedControl?.();
    return control?.ikPrefix && LIMBS[control.ikPrefix] ? control.ikPrefix : null;
  }
  function persistPrefs(){
    try { localStorage.setItem(PREF_KEY,JSON.stringify(prefs)); } catch (_) {}
  }
  // Walk or run for the animation being edited: the action it plays (Idle and
  // Jump don't travel; an animation not used by an action is treated as a walk).
  function gaitOf(st=state()){
    const clip=String(st.clip||'');
    const slots=core.slotList?.()||[];
    const slot=slots.find(x=>x.builtIn&&x.animation===clip)?.id||(['walk','run','idle','jump'].includes(clip)?clip:'walk');
    return slot==='walk'||slot==='run'||(slot==='climb'&&st.family==='biped')?slot:null;
  }
  // Climb: the game climbs CLIMB_CYCLE_WORLD m per cycle of the Climb animation.
  const CLIMB_CYCLE_WORLD=.92;
  // Bipeds: the distance Quick Play travels per cycle (walk/run speed × cycle
  // time), in rig units — so a planted foot stays on one marker.
  const BIPED_CYCLE_MS={walk:1050,run:650};
  function strideLocal(st=state()){
    if(st.family==='biped'){
      const gait=gaitOf(st);if(!gait)return 0;
      if(gait==='climb')return CLIMB_CYCLE_WORLD/Math.max(.001,BASE_GAMEPLAY_SCALE*(Number(st.setup?.scale)||1));
      const own=Number(gait==='run'?st.setup?.runStride:st.setup?.walkStride)||0;
      if(own)return own/Math.max(.001,BASE_GAMEPLAY_SCALE*(Number(st.setup?.scale)||1));
      const walk=Number(st.setup?.walkSpeed)||1.15,run=Math.max(Number(st.setup?.runSpeed)||2.85,walk+.2);
      const speed=gait==='run'?run:walk;
      return speed*(BIPED_CYCLE_MS[gait]/1000)/Math.max(.001,BASE_GAMEPLAY_SCALE*(Number(st.setup?.scale)||1));
    }
    if(st.family!=='quadruped')return 0;
    const world=st.clip==='run' ? Number(st.rig?.RUN_STRIDE_WORLD)||0 : st.clip==='walk' ? Number(st.rig?.WALK_STRIDE_WORLD)||0 : 0;
    return world/Math.max(.001,BASE_GAMEPLAY_SCALE*(Number(st.setup?.scale)||1));
  }
  function geometryFor(pose,st=state()){
    return st.rig?.geometry?.(pose,st.setup?.rig);
  }

  function captureCurrentPaw(){
    const st=state(),prefix=selectedPrefix();
    if(st.family!=='quadruped'||st.mode!=='animate'||st.preview||!prefix)return;
    const limb=LIMBS[prefix];
    core.edit('pose',`Capture ${limb.label} paw target`,pose=>{
      // Force a clean FK read if this is an older pose that has never used IK.
      const probe=clone(pose);probe[`${prefix}IkWeight`]=0;
      const point=geometryFor(probe,st)?.[limb.paw];if(!point)return;
      pose[`${prefix}IkX`]=point.x;pose[`${prefix}IkY`]=point.y;
      pose[`${prefix}IkWeight`]=1;pose[`${prefix}Planted`]=false;pose[`${prefix}PlantPhase`]=0;
    });
  }

  function targetToGround(){
    const st=state(),prefix=selectedPrefix();
    if(st.family!=='quadruped'||st.mode!=='animate'||st.preview||!prefix)return;
    const limb=LIMBS[prefix];
    core.edit('pose',`${limb.label} paw target to ground`,pose=>{
      if((Number(pose[`${prefix}IkWeight`])||0)<=.0001){
        const probe=clone(pose);probe[`${prefix}IkWeight`]=0;
        const point=geometryFor(probe,st)?.[limb.paw];
        if(point) pose[`${prefix}IkX`]=point.x;
      }
      const groundY=st.clip==='jump' ? -(Number(core.getJumpAuthoringLift?.(st.phase))||0) : 0;
      pose[`${prefix}IkY`]=groundY;pose[`${prefix}IkWeight`]=1;
      pose[`${prefix}Planted`]=false;pose[`${prefix}PlantPhase`]=0;
    });
  }

  function reloadExampleWalk(){
    const st=state();
    if(st.family!=='quadruped'||st.mode!=='animate'||st.clip!=='walk'||st.preview||!QuadrupedRig)return;
    const keys=typeof QuadrupedRig.buildExampleWalkKeys==='function'
      ? QuadrupedRig.buildExampleWalkKeys(st.setup?.rig,strideLocal(st))
      : clone(QuadrupedRig.WALK_EXAMPLE_KEYS||[]);
    if(!Array.isArray(keys)||keys.length<2)return;
    const changed=core.editSparseClip?.('Reload example walk',clip=>{
      clip.source='quadruped-example-walk';
      clip.foundationVersion=QuadrupedRig.WALK_EXAMPLE_ID||'quadruped-walk-example-v3';
      clip.keys=clone(keys);
    });
    if(changed!==false){
      core.setFrame?.(0);
      core.setHint?.('Example Walk loaded · all four legs use persistent IK paw targets · Save to make it the authored gameplay Walk.');
    }
  }

  captureBtn.addEventListener('click',captureCurrentPaw);
  groundBtn.addEventListener('click',targetToGround);
  exampleBtn.addEventListener('click',reloadExampleWalk);
  groundShow.addEventListener('click',()=>{prefs.showGround=!prefs.showGround;persistPrefs();render(state());core.redrawOnly?.();});
  groundReset.addEventListener('click',()=>{prefs.speed=1;groundSpeed.value='1';persistPrefs();render(state());core.redrawOnly?.();});
  groundSpeed.addEventListener('input',()=>{prefs.speed=clamp(Number(groundSpeed.value)||1,.5,1.5);persistPrefs();render(state());core.redrawOnly?.();});

  // Shared with Quick Play (window.AnimLabJumpFloor): amber dashed line at the
  // character's floor with its height above the ground; optionally the arc's top.
  function drawJumpFloor(ctx,canvas,view,gridView,floorY,st,showTop){
    const worldPerPx=2.31*Math.max(.001,Number(st.setup?.scale)||1)/Math.max(.001,view.scale);
    const groundY=gridView?.groundY??floorY,lift=(groundY-floorY)*worldPerPx;
    const font=`700 ${Math.max(9,canvas.height*.022)}px system-ui,sans-serif`;
    ctx.save();ctx.font=font;ctx.textBaseline='bottom';ctx.textAlign='right';
    ctx.lineWidth=Math.max(1.2,canvas.width*.0014);
    if(showTop){
      const h=Math.min(2.5,Math.max(.3,Number(st.setup?.jumpHeight)||5.24*5.24/(2*9.2)));
      const topY=groundY-h/worldPerPx;
      ctx.strokeStyle='rgba(242,207,138,.32)';ctx.setLineDash([2,6]);
      ctx.beginPath();ctx.moveTo(0,topY);ctx.lineTo(canvas.width,topY);ctx.stroke();
      ctx.fillStyle='rgba(242,207,138,.6)';ctx.fillText(`Top of jump · ${h.toFixed(2)} m (game)`,canvas.width-12,topY-3);
    }
    if(lift>.005){
      ctx.strokeStyle='rgba(242,207,138,.85)';ctx.setLineDash([10,6]);
      ctx.beginPath();ctx.moveTo(0,floorY);ctx.lineTo(canvas.width,floorY);ctx.stroke();
      ctx.fillStyle='rgba(242,207,138,.95)';ctx.fillText(`Character floor · +${lift.toFixed(2)} m (game)`,canvas.width-12,floorY-3);
    }
    ctx.restore();
  }
  window.AnimLabJumpFloor=drawJumpFloor;
  function drawMovingGround({ctx,canvas,adapter,view,gridView,project,phase}){
    const st=state();
    if(st.mode!=='animate'||adapter.id!==st.family||!['quadruped','biped'].includes(st.family))return;
    const base=project({x:0,y:0},view);
    if(st.clip==='jump'){
      if(!core.getOverlay?.('ground'))return;
      // The character's own floor on this frame: where a foot at lift 0 is, lifted
      // by the game's jump arc above the real Ground (the bright fixed line), and
      // the top of the arc (the character's Jump height).
      drawJumpFloor(ctx,canvas,view,gridView,base.y,st,true);
      return;
    }
    if(!prefs.showGround)return;
    const stride=strideLocal(st)*prefs.speed;
    if(st.family==='biped'){
      if(gaitOf(st)==='climb'){drawClimbWall(ctx,canvas,view,project,phase,stride,base);return;}
      drawBipedGround(ctx,canvas,view,project,phase,stride,base);return;
    }
    const spacing=Math.max(.045,stride?stride/4:.07);
    const offset=(phase*stride)%spacing;
    ctx.save();
    ctx.globalAlpha=.85;
    ctx.fillStyle='rgba(73,102,99,.10)';
    ctx.fillRect(0,base.y,canvas.width,Math.max(8,canvas.height-base.y));
    ctx.strokeStyle='rgba(126,216,199,.34)';ctx.lineWidth=Math.max(1,view.scale*.002);
    ctx.beginPath();ctx.moveTo(0,base.y);ctx.lineTo(canvas.width,base.y);ctx.stroke();
    const minX=-canvas.width/view.scale*.7,maxX=canvas.width/view.scale*.7;
    for(let x=Math.floor((minX+offset)/spacing)*spacing-offset;x<=maxX;x+=spacing){
      const p=project({x,y:0},view),major=Math.abs(Math.round((x+offset)/spacing)%4)===0;
      const h=major?14:8;
      ctx.strokeStyle=major?'rgba(126,216,199,.38)':'rgba(238,243,241,.16)';
      ctx.beginPath();ctx.moveTo(p.x,base.y+2);ctx.lineTo(p.x-5,base.y+h);ctx.stroke();
    }
    ctx.restore();
  }

  // Biped: dense markers that scroll with the walk — a tick every 2.5 cm and a
  // taller one every 10 cm (rig units), with dots on the floor line.
  function drawBipedGround(ctx,canvas,view,project,phase,stride,base){
    if(!stride)return;
    const minor=.025,offset=(((phase||0)*stride)%minor+minor)%minor,shift=(phase||0)*stride;
    ctx.save();
    ctx.fillStyle='rgba(73,102,99,.10)';ctx.fillRect(0,base.y,canvas.width,Math.max(8,canvas.height-base.y));
    ctx.strokeStyle='rgba(126,216,199,.4)';ctx.lineWidth=Math.max(1,view.scale*.0015);
    ctx.beginPath();ctx.moveTo(0,base.y);ctx.lineTo(canvas.width,base.y);ctx.stroke();
    const span=canvas.width/view.scale;
    for(let x=Math.floor(-span/minor)*minor-offset;x<=span;x+=minor){
      const p=project({x,y:0},view);if(p.x<-20||p.x>canvas.width+20)continue;
      const index=Math.round((x+shift)/minor),major=index%4===0;
      ctx.strokeStyle=major?'rgba(126,216,199,.75)':'rgba(238,243,241,.32)';
      ctx.lineWidth=major?Math.max(1.4,view.scale*.002):Math.max(1,view.scale*.0012);
      ctx.beginPath();ctx.moveTo(p.x,base.y-(major?6:3));ctx.lineTo(p.x,base.y+(major?16:8));ctx.stroke();
      ctx.fillStyle=major?'rgba(126,216,199,.9)':'rgba(238,243,241,.45)';
      ctx.beginPath();ctx.arc(p.x,base.y,major?2.4:1.4,0,Math.PI*2);ctx.fill();
    }
    ctx.restore();
  }

  // Climb: a wall in front of the character that moves down as she climbs — a
  // rung every 2.5 cm and a stronger one every 10 cm (rig units). A held hand or
  // foot should stay on the same rung.
  function drawClimbWall(ctx,canvas,view,project,phase,stride,base){
    if(!stride)return;
    const minor=.025,shift=(phase||0)*stride,x0=-.08,x1=.32;
    const left=project({x:x0,y:0},view).x,right=project({x:x1,y:0},view).x;
    const span=canvas.height/view.scale;
    ctx.save();
    ctx.fillStyle='rgba(73,102,99,.12)';ctx.fillRect(Math.min(left,right),0,Math.abs(right-left),canvas.height);
    for(let y=Math.floor(-span/minor)*minor;y<=span*1.2;y+=minor){
      const wy=y-(shift%minor),p=project({x:x0,y:wy},view);if(p.y<-20||p.y>canvas.height+20)continue;
      const index=Math.round((wy+shift)/minor),major=index%4===0;
      ctx.strokeStyle=major?'rgba(126,216,199,.75)':'rgba(238,243,241,.28)';
      ctx.lineWidth=major?Math.max(1.4,view.scale*.002):Math.max(1,view.scale*.0012);
      ctx.beginPath();ctx.moveTo(left,p.y);ctx.lineTo(major?right:Rig_lerp(left,right,.5),p.y);ctx.stroke();
    }
    ctx.strokeStyle='rgba(126,216,199,.4)';ctx.lineWidth=Math.max(1,view.scale*.0015);
    ctx.beginPath();ctx.moveTo(0,base.y);ctx.lineTo(canvas.width,base.y);ctx.stroke();
    ctx.restore();
  }
  const Rig_lerp=(a,b,t)=>a+(b-a)*t;

  function drawIkTargets({ctx,pose,adapter,view,project,restRig}){
    if(adapter.id!=='quadruped'||state().mode!=='animate')return;
    const g=adapter.rig.geometry(pose,restRig),activePrefix=selectedPrefix();
    ctx.save();
    for(const [prefix,limb] of Object.entries(LIMBS)){
      const w=clamp(Number(pose[`${prefix}IkWeight`])||0,0,1);if(w<=.001)continue;
      const target=g?.[limb.target];if(!target)continue;
      const t=project(target,view),active=prefix===activePrefix;
      const far=limb.side==='far';
      ctx.strokeStyle=active
        ? (far?'rgba(218,224,225,.98)':'rgba(126,216,199,.98)')
        : (far?'rgba(190,199,201,.62)':'rgba(126,216,199,.52)');
      ctx.lineWidth=active?2.4:1.5;
      ctx.beginPath();ctx.arc(t.x,t.y,active?8:6,0,Math.PI*2);ctx.stroke();
      ctx.beginPath();ctx.moveTo(t.x-4,t.y);ctx.lineTo(t.x+4,t.y);ctx.moveTo(t.x,t.y-4);ctx.lineTo(t.x,t.y+4);ctx.stroke();
    }
    ctx.restore();
  }

  core.registerUnderlayRenderer?.('quadruped-ground-motion',drawMovingGround);
  core.registerPluginRenderer?.('quadruped-paw-ik',drawIkTargets);

  function render(st=state()){
    const visible=st.family==='quadruped'&&st.mode==='animate';
    const locomotion=st.mode==='animate'&&(st.family==='biped'?!!gaitOf(st):visible&&(st.clip==='walk'||st.clip==='run'));
    ikSection.hidden=!visible;
    groundSection.hidden=!locomotion;
    if(locomotion){
      groundShow.classList.toggle('active',prefs.showGround);groundShow.setAttribute('aria-pressed',String(prefs.showGround));
      groundSpeed.value=String(prefs.speed);groundSpeedOut.textContent=`×${prefs.speed.toFixed(2)}`;
      groundNote.textContent=st.family==='biped'&&gaitOf(st)==='climb'
        ?'Editor-only moving wall for spotting hand and foot slip: it moves down as far as the game climbs in one cycle (0.92 m). A held hand or foot should stay on the same rung; a rung every 2.5 cm, a stronger one every 10 cm.'
        :st.family==='biped'
        ?'Editor-only moving floor for spotting foot slip: it scrolls at the speed Quick Play walks or runs (Walk / Run speed × cycle time). A planted foot should stay over the same marker; a tick every 2.5 cm, a taller one every 10 cm.'
        :groundNoteQuadruped;
      if(st.family==='biped'){const gait=gaitOf(st),stride=strideLocal(st);
        groundStatus.textContent=`${gait==='climb'?'Climb':gait==='run'?'Run':'Walk'} · ${(stride*100).toFixed(1)} cm per cycle at Scale ${Number(st.setup?.scale||1).toFixed(2)} · display ×${prefs.speed.toFixed(2)}`;}
    }
    if(!visible)return;

    const prefix=selectedPrefix(),key=st.sparseClip?.keys?.find(item=>item.frame===st.frame)||null;
    if(prefix){
      const author=currentAuthoringPose(),active=(Number(author?.[`${prefix}IkWeight`])||0)>.001;
      status.textContent=`${LIMBS[prefix].label} Paw Target · ${key?'KEY':'TWEEN'} · ${active?'IK active':'move/capture to activate'}`;
    } else {
      status.textContent='Select a Paw Target in the Control Board. The same right-thumb drag pad moves it.';
    }
    captureBtn.disabled=!!st.preview||!prefix;groundBtn.disabled=!!st.preview||!prefix;
    exampleBtn.hidden=st.clip!=='walk';exampleBtn.disabled=!!st.preview||st.clip!=='walk';

    groundShow.classList.toggle('active',prefs.showGround);groundShow.setAttribute('aria-pressed',String(prefs.showGround));
    groundSpeed.value=String(prefs.speed);groundSpeedOut.textContent=`×${prefs.speed.toFixed(2)}`;
    const stride=strideLocal(st);
    groundStatus.textContent=`${st.clip==='run'?'Run':'Walk'} · ${stride.toFixed(3)} rig units/cycle at Scale ${Number(st.setup?.scale||1).toFixed(2)} · display ×${prefs.speed.toFixed(2)}`;
  }

  core.subscribe(st=>render(st));
  render(state());
})();
