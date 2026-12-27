import * as THREE from 'three';
import {Game} from './game.js';
import {World} from './world.js';
import {Audio} from './audio.js';
import {Hud,fmt} from './hud.js';
import {store} from './save.js';
import {buildCar,animateCar,makeLightbar,glowTex} from './carmesh.js';
import {CARS,EVENTS,PERF,COSMETIC,DISTRICTS,TYPE_LABEL,MAX_LEVEL,perfCost,statsFor,CAR_REP,PART_REP,CREDIT,eventUnlocked,maxHeat,HEAT_REP} from './data.js';
import {buyCar,selectCar,buyUpgrade,applyCosmetic} from './shop.js';
import {speedOf,clamp} from './physics.js';
import {tunH,inTun} from './roads.js';
import {autoInput} from './auto.js';

const $=id=>document.getElementById(id);
const DT=1/120;
const money=v=>'$'+v.toLocaleString();

async function boot(){
  const save=await store.load();
  let renderer;
  try{ renderer=new THREE.WebGLRenderer({canvas:$('c'),antialias:true,powerPreference:'high-performance'}); }
  catch(e){ $('loading').innerHTML='<h2>WebGL is not available</h2><p>Update your browser or graphics driver, then restart the game.</p>'; return; }
  renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.outputColorSpace=THREE.SRGBColorSpace; renderer.shadowMap.enabled=true; renderer.shadowMap.type=THREE.PCFShadowMap;
  const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(65,1,.3,2200);
  const game=new Game(store.data,{persist:()=>store.save()});
  const world=new World(scene,game.city), audio=new Audio(), hud=new Hud();
  audio.setVolumes(save.settings);

  // reflections for paint and wet roads
  const pm=new THREE.PMREMGenerator(renderer);
  function envScene(){ const s=new THREE.Scene(); s.background=new THREE.Color(0x1a2036);
    const add=(c,i,x,y,z,w,h)=>{ const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({color:new THREE.Color(c).multiplyScalar(i),side:THREE.DoubleSide})); m.position.set(x,y,z); m.lookAt(0,0,0); s.add(m); };
    add(0xffffff,3,0,9,0,9,9); add(0x00d5ff,2,-9,2,0,10,2.5); add(0xff2bd6,2,9,2,0,10,2.5); add(0xffc27a,1.6,0,1.5,-9,14,1.5); add(0x9fc4ff,1.4,0,3,9,12,4); return s; }
  const envTex=pm.fromScene(envScene(),.04).texture; scene.environment=envTex; scene.environmentIntensity=.6;

  // ---------- motion blur pass ----------
  const rt=new THREE.WebGLRenderTarget(4,4,{type:THREE.HalfFloatType,samples:4});
  const blur=new THREE.ShaderMaterial({uniforms:{map:{value:rt.texture},amt:{value:0}},depthTest:false,depthWrite:false,
    vertexShader:'varying vec2 u; void main(){u=uv; gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:'uniform sampler2D map; uniform float amt; varying vec2 u; void main(){ vec2 d=(u-vec2(.5,.55)); float w=smoothstep(.08,.75,length(d)); vec4 c=vec4(0.); for(int i=0;i<10;i++){ c+=texture2D(map,u-d*amt*w*float(i)/9.); } gl_FragColor=c/10.; \n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }'});
  const qScene=new THREE.Scene(), qCam=new THREE.OrthographicCamera(-1,1,1,-1,0,1); qScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2,2),blur));

  // ---------- quality ----------
  let autoLevel=2;
  function applyQuality(){
    const q=store.data.settings.quality, lv=q==='high'?2:q==='medium'?1:q==='low'?0:autoLevel;
    renderer.setPixelRatio(Math.min(devicePixelRatio,lv===2?1.75:1)*(lv===0?.7:1));
    renderer.shadowMap.enabled=lv===2; world.sun.castShadow=lv===2; world.walkMesh.visible=lv>0; camera.far=lv===0?1200:2200;
    game.trafficCount=lv===0?22:36; api.level=lv; resize();
  }
  function resize(){
    const w=innerWidth,h=innerHeight; renderer.setSize(w,h,false); camera.aspect=w/h; camera.updateProjectionMatrix();
    const v=renderer.getDrawingBufferSize(new THREE.Vector2()); rt.setSize(v.x,v.y);
    gCam.aspect=w/h; gCam.updateProjectionMatrix();
  }

  // ---------- garage scene ----------
  const gScene=new THREE.Scene(); gScene.background=new THREE.Color(0x07080f); gScene.environment=envTex;
  const gCam=new THREE.PerspectiveCamera(42,1,.1,200);
  { const floor=new THREE.Mesh(new THREE.CircleGeometry(14,64),new THREE.MeshStandardMaterial({color:0x14161f,metalness:.35,roughness:.62,envMapIntensity:.35})); floor.rotation.x=-Math.PI/2; floor.receiveShadow=true; gScene.add(floor);
    for(const [r,c] of [[4.2,0x00e5ff],[7,0xff2bd6],[11,0x2a3160]]){ const m=new THREE.Mesh(new THREE.RingGeometry(r,r+.07,80),new THREE.MeshBasicMaterial({color:c})); m.rotation.x=-Math.PI/2; m.position.y=.01; gScene.add(m); }
    for(let i=0;i<20;i++){ const a=i/20*Math.PI*2; const p=new THREE.Mesh(new THREE.BoxGeometry(.18,5,.18),new THREE.MeshBasicMaterial({color:i%2?0x1c6dff:0x8a2bff})); p.position.set(Math.cos(a)*13,2.5,Math.sin(a)*13); gScene.add(p); }
    const k=new THREE.DirectionalLight(0xffffff,2.2); k.position.set(5,9,6); k.castShadow=true; const f=new THREE.DirectionalLight(0x8fbaff,1.2); f.position.set(-7,4,-5); gScene.add(k,f,new THREE.HemisphereLight(0xaab6ff,0x151018,.9)); }
  let gCar=null, gYaw=.7, gPitch=.22, gDist=8.6, dragging=null;
  function showCar(id,cos){ if(gCar) gScene.remove(gCar.root); const def=CARS.find(c=>c.id===id); gCar=buildCar(def,cos||{}); gScene.add(gCar.root); api.shown={id,cos:{...(cos||{})}}; }
  const cv=$('c');
  addEventListener('pointerdown',e=>{ if(isGarage() && e.target===cv) dragging=[e.clientX,e.clientY]; });
  addEventListener('pointerup',()=>dragging=null); addEventListener('pointercancel',()=>dragging=null);
  addEventListener('pointermove',e=>{ if(!dragging) return; gYaw-=(e.clientX-dragging[0])*.008; gPitch=clamp(gPitch+(e.clientY-dragging[1])*.004,.03,.9); dragging=[e.clientX,e.clientY]; });
  addEventListener('wheel',e=>{ if(isGarage()) gDist=clamp(gDist+Math.sign(e.deltaY)*.6,5.5,13); },{passive:true});

  // ---------- vehicle meshes ----------
  let pMesh=null; const extra=new Map();
  const head=new THREE.SpotLight(0xfff2d0,0,90,.55,.6,1.1); scene.add(head,head.target);
  const copLights=[0,1].map(()=>{ const l=new THREE.PointLight(0xff0022,0,28,1.6); scene.add(l); return l; });
  function rebuildPlayer(){ if(pMesh) scene.remove(pMesh.root); const c=game.carDef; pMesh=buildCar(c,store.data.owned[c.id]?.cos,{interior:true}); scene.add(pMesh.root); }
  function syncVehicles(dt,t){
    animateCar(pMesh,game.player,dt,t);
    const want=new Map();
    for(const r of game.rivals) want.set(r.body,{def:r.def,cos:{paint:1+(game.rivals.indexOf(r)*2)%9,spoiler:2,vinyl:1+game.rivals.indexOf(r)%3}});
    for(const c of game.cops) want.set(c.body,{cop:true,flash:!!game.pursuit});
    for(const b of game.blocks) want.set(b.body,{cop:true,flash:true});
    for(const [body,m] of extra) if(!want.has(body)){ scene.remove(m.root); m.root.traverse(o=>{ o.geometry?.dispose?.(); }); extra.delete(body); }
    for(const [body,info] of want){
      let m=extra.get(body);
      if(!m){ m=info.cop?buildCar({...CARS[3],id:'cop',color:0x0c0d10},{finish:1,spoiler:1}):buildCar(info.def,info.cos); if(info.cop) m.bar=makeLightbar(m); scene.add(m.root); extra.set(body,m); }
      animateCar(m,body,dt,t); if(m.bar) m.bar.flash(t,info.flash);
    }
    const flashing=game.pursuit?[...game.cops,...game.blocks].map(c=>c.body).sort((a,b)=>Math.hypot(a.x-game.player.x,a.z-game.player.z)-Math.hypot(b.x-game.player.x,b.z-game.player.z)):[];
    copLights.forEach((l,i)=>{ const b=flashing[i]; if(!b){ l.intensity=0; return; } l.position.set(b.x,b.y+2.4,b.z); l.color.setHex((Math.floor(t*6)+i)%2?0x1144ff:0xff1122); l.intensity=60; });
  }

  // ---------- camera ----------
  const CAMS=['CHASE','CLOSE','HOOD','COCKPIT']; let camMode=0, blend=1, shake=0, camInit=false;
  const camPos=new THREE.Vector3(), camLook=new THREE.Vector3(), from=new THREE.Vector3(), fromLook=new THREE.Vector3(), tmp=new THREE.Vector3(), tmpL=new THREE.Vector3();
  function changeCamera(){ from.copy(camera.position); fromLook.copy(camLook); camMode=(camMode+1)%4; blend=0; notify(CAMS[camMode]+' CAMERA'); }
  function clearLine(ax,az,bx,bz,y){ // shorten chase distance when a wall is between car and camera
    for(let s=1;s<=10;s++){ const f=s/10, x=ax+(bx-ax)*f, z=az+(bz-az)*f;
      for(const b of game.city.hash.near(x,z,1)) if(y+1.5>b.y0&&y<b.y1&&x>b.x0-.3&&x<b.x1+.3&&z>b.z0-.3&&z<b.z1+.3) return Math.max(.25,(s-1)/10); }
    return 1;
  }
  let camYawS=0;
  function updateCamera(dt,t){
    const p=game.player, sp=speedOf(p), fx=Math.sin(p.h), fz=Math.cos(p.h);
    if(!camInit){ camYawS=p.h; }
    let d=camYawS; const vh=sp>6&&p.vLong>0?Math.atan2(p.vx,p.vz):p.h;
    const target=p.drifting?Math.atan2(Math.sin(p.h)+Math.sin(vh),Math.cos(p.h)+Math.cos(vh)):p.h;
    d+=Math.atan2(Math.sin(target-d),Math.cos(target-d))*Math.min(1,dt*7); camYawS=d;
    let fov=64+Math.min(sp,100)*.2+(p.nitroOn?11:0);
    if(camMode<2){
      const dist=(camMode===0?7.6:5.2)+(p.nitroOn?1.1:0)+sp*.008, h=camMode===0?2.8:1.9;
      const bx=Math.sin(d), bz=Math.cos(d), k=clearLine(p.x,p.z,p.x-bx*dist,p.z-bz*dist,p.y);
      tmp.set(p.x-bx*dist*k, p.y+h+(1-k)*2, p.z-bz*dist*k); tmpL.set(p.x+bx*3,p.y+1.15,p.z+bz*3);
    } else {
      const e=camMode===2?{x:0,y:1.12*pMesh.def.H+.2,z:pMesh.def.L*.2}:pMesh.eye;
      const rx=Math.cos(p.h), rz=-Math.sin(p.h);
      tmp.set(p.x+rx*e.x+fx*e.z, p.y+e.y, p.z+rz*e.x+fz*e.z); tmpL.set(tmp.x+fx*20, p.y+e.y-.7, tmp.z+fz*20); fov+=4;
    }
    if(blend<1){ blend=Math.min(1,blend+dt*2.6); const s=blend*blend*(3-2*blend); camPos.lerpVectors(from,tmp,s); camLook.lerpVectors(fromLook,tmpL,s); }
    else if(!camInit||camMode>=2||camPos.distanceTo(tmp)>25){ camPos.copy(tmp); camLook.copy(tmpL); }
    else { camPos.lerp(tmp,1-Math.exp(-dt*18)); camLook.lerp(tmpL,1-Math.exp(-dt*20)); }
    camInit=true;
    camera.position.copy(camPos);
    const sh=shake+(p.nitroOn?.05:0)+(sp>70?.012:0);
    camera.position.x+=(Math.random()-.5)*sh; camera.position.y+=(Math.random()-.5)*sh*.7; camera.position.z+=(Math.random()-.5)*sh;
    shake*=Math.exp(-dt*6);
    camera.lookAt(camLook);
    camera.fov+=(fov-camera.fov)*Math.min(1,dt*5); camera.updateProjectionMatrix();
    if(pMesh.interior){ const inside=camMode===3&&blend>.7; pMesh.interior.visible=inside; pMesh.body.visible=!inside; for(const w of pMesh.wheels) w.g.visible=!inside; }
  }

  // ---------- environment ----------
  let tod=19.2, weatherT=45, rainTarget=0;
  function updateEnv(dt){
    const s=store.data.settings;
    if(s.time==='day') tod=12.5; else if(s.time==='dusk') tod=18.2; else if(s.time==='night') tod=23; else tod=(tod+dt*24/480)%24;
    if(s.weather==='rain') rainTarget=1; else if(s.weather==='clear') rainTarget=0; else { weatherT-=dt; if(weatherT<=0){ rainTarget=rainTarget?0:1; weatherT=rainTarget?50:110; notify(rainTarget?'RAIN: ROADS ARE SLIPPERY':'SKIES CLEARING'); } }
    game.wet+=clamp(rainTarget-game.wet,-dt*.25,dt*.25);
  }

  // ---------- input ----------
  const keys=new Set(), touch=new Set();
  const GAME_KEYS=['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'];
  addEventListener('keydown',e=>{
    if(GAME_KEYS.includes(e.code) && state==='play') e.preventDefault();
    audio.start();
    if(e.repeat){ keys.add(e.code); return; }
    keys.add(e.code);
    if(e.code==='Escape'){ e.preventDefault(); escape(); }
    if(state!=='play') return;
    if(e.code==='KeyC') changeCamera();
    if(e.code==='KeyR') game.reset();
    if(e.code==='Enter'||e.code==='KeyE') enterEvent();
  });
  addEventListener('keyup',e=>keys.delete(e.code));
  addEventListener('blur',()=>{ keys.clear(); touch.clear(); });
  document.addEventListener('visibilitychange',()=>{ if(document.hidden && state==='play') go('pause'); });
  const held=(...c)=>c.some(k=>keys.has(k)||touch.has(k));
  function input(){ return {throttle:held('KeyW','ArrowUp')?1:0, brake:held('KeyS','ArrowDown')?1:0, steer:(held('KeyD','ArrowRight')?1:0)-(held('KeyA','ArrowLeft')?1:0), handbrake:held('Space'), nitro:held('ShiftLeft','ShiftRight')}; }
  for(const b of document.querySelectorAll('#touch [data-k]')){
    const k=b.dataset.k;
    const on=e=>{ e.preventDefault(); audio.start(); touch.add(k); b.classList.add('down'); try{ b.setPointerCapture(e.pointerId); }catch(_){} };
    const off=()=>{ touch.delete(k); b.classList.remove('down'); };
    b.addEventListener('pointerdown',on); b.addEventListener('pointerup',off); b.addEventListener('pointercancel',off); b.addEventListener('lostpointercapture',off);
  }
  $('tcam').onclick=changeCamera; $('treset').onclick=()=>game.reset(); $('tpause').onclick=()=>escape(); $('prompt').onclick=()=>enterEvent();
  const showTouch=()=>{ const s=store.data.settings.touch; return s==='on'||(s==='auto'&&(matchMedia('(pointer:coarse)').matches)); };

  function nearEvent(){
    if(game.race||game.pursuit||game.freeRoam) return null;
    const p=game.player;
    return EVENTS.find(e=>eventUnlocked(e,store.data.rep)&&Math.hypot(e.pts[0][0]-p.x,e.pts[0][1]-p.z)<7&&p.y<3&&p.y>-2)||null;
  }
  function enterEvent(){ const e=nearEvent(); if(e) startEvent(e.id); }

  // ---------- notifications ----------
  function notify(text,cls=''){ const d=document.createElement('div'); d.className='note '+cls; d.textContent=text; $('notes').prepend(d); while($('notes').children.length>4) $('notes').lastChild.remove(); setTimeout(()=>d.remove(),2600); }
  let countT=0;
  function drain(){
    for(const e of game.events.splice(0)){
      if(e.t==='msg') notify(e.text,e.cls);
      else if(e.t==='sfx') audio.play(e.name,e.v);
      else if(e.t==='crash'){ shake=Math.min(1.1,e.v*.04); }
      else if(e.t==='count'){ const c=$('count'); c.textContent=e.n?e.n:'GO!'; c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop'); clearTimeout(countT); countT=setTimeout(()=>c.textContent='',900); }
      else if(e.t==='results') setTimeout(()=>showResults(e.res),900);
    }
  }

  // ---------- screens ----------
  let state='menu', back='main', resultsData=null, dealerSel='striker', custCat='paint', custSel=null, quickNote='';
  const isGarage=()=>['garage','dealer','custom'].includes(state);
  function go(s){
    const prev=state; state=s; keys.clear(); touch.clear(); $('count').textContent='';
    document.body.dataset.state=s;
    if(s==='play'){ $('screen').innerHTML=''; $('touch').style.display=showTouch()?'block':'none'; return; }
    $('touch').style.display='none';
    if(isGarage()){ if(s==='dealer') dealerSel=store.data.car; if(s==='custom') custSel=null; const id=store.data.car; if(!['garage','dealer','custom'].includes(prev)||api.shown?.id!==id) showCar(id,store.data.owned[id].cos); }
    render();
  }
  function escape(){
    if(state==='play') go('pause');
    else if(state==='pause') go('play');
    else if(state==='results') endResults();
    else if(state!=='main'&&state!=='menu') go(back==='pause'?'pause':'main');
  }
  const btn=(label,act,arg='',cls='',dis=false)=>`<button class="${cls}" data-act="${act}" data-arg="${arg}" ${dis?'disabled':''}>${label}</button>`;
  const footer=`<footer>${CREDIT}</footer>`;
  const head2=(t,sub='')=>`<header><h2>${t}</h2><span>${sub}</span><b>${money(store.data.cash)} &nbsp; ${store.data.rep.toLocaleString()} REP</b>${btn('✕ BACK','back','','ghost')}</header>`;
  const bar=(v,max)=>`<span class="bar"><i style="width:${Math.min(100,v/max*100)}%"></i></span>`;
  function statBars(st){ return `<div class="stats"><label>Top speed ${Math.round(st.top*3.6)} km/h</label>${bar(st.top,135)}<label>Acceleration</label>${bar(st.accel,30)}<label>Braking</label>${bar(st.brake,45)}<label>Grip</label>${bar(st.grip,36)}<label>Handling</label>${bar(st.turn,1.45)}<label>Nitro tank</label>${bar(st.nitroCap,190)}<label>Weight ${st.mass} kg</label></div>`; }
  function eventCard(e,quick){
    const s=store.data, un=quick||eventUnlocked(e,s.rep), d=DISTRICTS.find(q=>q.id===e.district), b=s.best[e.id];
    const goal=e.type==='drift'?`Score ${e.target} in ${e.time}s`:e.type==='speedtrap'?`Average ${e.target} km/h`:e.type==='escape'?`Lose a heat ${e.heat} pursuit`:e.type==='timetrial'?'Beat the clock':`${(e.laps||1)>1?e.laps+' laps · ':''}${e.rivals} rivals`;
    const rec=e.skill>=.9?'Recommended: class A or better':e.skill>=.84?'Recommended: class B or better':'';
    return `<div class="card ${un?'':'locked'}"><small>${TYPE_LABEL[e.type]} · ${d.name}</small><h3>${e.name} ${s.wins[e.id]?'✔':''}</h3><p>${goal}</p><p>${money(quick?e.cash/4:e.cash)} · ${quick?Math.round(e.rep/4):e.rep} REP${b?` · Best ${['drift','speedtrap'].includes(e.type)?b:fmt(b)}`:''}</p><p class="rec">${rec}</p>${un?btn('START',quick?'quickstart':'start',e.id):`<em>🔒 ${d.rep} REP</em>`}</div>`;
  }
  function render(){
    const s=store.data, el=$('screen'); let h='';
    if(state==='main'){
      back='main';
      h=`<div class="main"><h1><span>STREET RACING</span>LEGENDS</h1><p class="credit">${CREDIT}</p><nav>${btn('PLAY GAME','play')}${btn('CAREER MODE','nav','career')}${btn('QUICK RACE','nav','quick')}${btn('FREE ROAM','nav','free')}${btn('GARAGE','nav','garage')}${btn('CAR DEALERSHIP','nav','dealer')}${btn('CUSTOMISATION','nav','custom')}${btn('SETTINGS','nav','settings')}${btn('QUIT GAME','quit','','ghost')}</nav><div class="wallet">${money(s.cash)} · ${s.rep} REP · ${game.carDef.name}</div></div>${footer}`;
    } else if(state==='career'){
      const next=DISTRICTS.find(d=>d.rep>s.rep), heat=maxHeat(s.rep);
      h=`${head2('CAREER MODE',`Police heat unlocked: ${heat}/5 · Escapes: ${s.escapes} · Wins: ${Object.values(s.wins).reduce((a,b)=>a+b,0)}`)}<p class="hint">${next?`Next district: <b>${next.name}</b> at ${next.rep} REP`:'All districts unlocked'}. Events can also be started in the city: stop on a light beam and press E.</p><div class="grid">${EVENTS.map(e=>eventCard(e,false)).join('')}</div>${footer}`;
    } else if(state==='quick'){
      h=`${head2('QUICK RACE','Jump straight into any mode. Quick races pay 25% and do not count as career wins.')}<div class="grid">${Object.keys(TYPE_LABEL).map(t=>eventCard(EVENTS.find(e=>e.type===t),true)).join('')}</div>${footer}`;
    } else if(state==='free'){
      h=`${head2('FREE ROAM','No events, just the city')}<div class="panel">${option('Time of day','time',['cycle','day','dusk','night'])}${option('Weather','weather',['auto','clear','rain'])}${btn('START DRIVING','freestart','','big')}</div>${footer}`;
    } else if(state==='garage'){
      const c=game.carDef, up=s.owned[c.id].up, cost=Math.round(game.player.damage*20);
      h=`${head2('GARAGE','Drag to rotate · scroll to zoom')}<aside class="left"><h3>Your cars</h3>${CARS.filter(x=>s.owned[x.id]).map(x=>btn(`${x.name} <small>${x.cls}</small>`,'select',x.id,x.id===s.car?'sel':'')).join('')}<hr>${game.player.damage>0?btn(`REPAIR ${money(cost)}`,'repair','', '',cost>s.cash):'<p>No damage</p>'}${btn('DRIVE','play','','big')}</aside>
      <aside class="right"><h3>${c.name}</h3>${statBars(statsFor(c,up))}<h3>Performance upgrades</h3>${Object.keys(PERF).map(k=>{ const l=up[k]||0, max=l>=MAX_LEVEL, price=max?0:perfCost(c,k,l), lock=!max&&s.rep<PART_REP[l]; return `<div class="row" title="${PERF[k].info}"><div>${PERF[k].label}<br><small>${'■'.repeat(l)}${'□'.repeat(MAX_LEVEL-l)} ${PERF[k].info}</small></div>${max?'<em>MAX</em>':btn(lock?`🔒 ${PART_REP[l]} REP`:money(price),'upgrade',k,'',lock||s.cash<price)}</div>`; }).join('')}</aside>${footer}`;
    } else if(state==='dealer'){
      const c=CARS.find(x=>x.id===dealerSel), own=s.owned[c.id], lock=s.rep<CAR_REP[c.cls];
      h=`${head2('CAR DEALERSHIP','Drag to rotate')}<aside class="left"><h3>Showroom</h3>${CARS.map(x=>btn(`${x.name} <small>${x.cls} · ${s.owned[x.id]?'OWNED':money(x.price)}</small>`,'preview',x.id,x.id===dealerSel?'sel':'')).join('')}</aside>
      <aside class="right"><h3>${c.name} <small>Class ${c.cls}</small></h3>${statBars(statsFor(c))}<p class="price">${own?'OWNED':money(c.price)}</p>${own?btn(s.car===c.id?'SELECTED':'DRIVE THIS CAR','select',c.id,'big',s.car===c.id):btn(lock?`🔒 NEEDS ${CAR_REP[c.cls]} REP`:s.cash<c.price?'NOT ENOUGH CASH':'BUY','buy',c.id,'big',lock||s.cash<c.price)}</aside>${footer}`;
    } else if(state==='custom'){
      const o=s.owned[s.car], cat=COSMETIC[custCat], cur=o.cos[custCat]||0, sel=custSel??cur, have=sel===0||o.bought[custCat+':'+sel];
      h=`${head2('CUSTOMISATION',game.carDef.name+' · drag to rotate')}<aside class="left"><h3>Parts</h3>${Object.keys(COSMETIC).map(k=>btn(COSMETIC[k].label,'cat',k,k===custCat?'sel':'')).join('')}</aside>
      <aside class="right"><h3>${cat.label}</h3>${cat.opts.map((op,i)=>btn(`${op[1]!=null?`<span class="sw" style="background:#${op[1].toString(16).padStart(6,'0')}"></span>`:''}${op[0]} <small>${i===cur?'FITTED':i===0||o.bought[custCat+':'+i]?'OWNED':money(cat.price)}</small>`,'try',i,i===sel?'sel':'')).join('')}<hr>${btn(sel===cur?'FITTED':have?'FIT':`BUY & FIT ${money(cat.price)}`,'fit',sel,'big',sel===cur||(!have&&s.cash<cat.price))}</aside>${footer}`;
    } else if(state==='settings'){
      h=`${head2('SETTINGS')}<div class="panel">${['master','music','sfx'].map(k=>`<div class="row"><div>${({master:'Master volume',music:'Music',sfx:'Sound effects'})[k]}</div><input type="range" min="0" max="1" step="0.05" value="${s.settings[k]}" data-vol="${k}"></div>`).join('')}${option('Graphics quality','quality',['auto','high','medium','low'])}${option('Time of day','time',['cycle','day','dusk','night'])}${option('Weather','weather',['auto','clear','rain'])}${option('Touch controls','touch',['auto','on','off'])}
      <h3>Controls</h3><p class="keys"><b>W/↑</b> accelerate · <b>S/↓</b> brake, reverse · <b>A D/← →</b> steer · <b>SPACE</b> handbrake · <b>SHIFT</b> nitro · <b>C</b> camera · <b>R</b> reset · <b>E</b> start event · <b>ESC</b> pause</p>${btn('RESET ALL PROGRESS','wipe','','ghost')}</div>${footer}`;
    } else if(state==='pause'){
      back='pause';
      h=`<div class="modal"><h2>PAUSED</h2>${btn('RESUME','resume','','big')}${game.race?btn('RESTART EVENT','restart')+btn('QUIT EVENT','quitrace'):''}${btn('SETTINGS','nav','settings')}${btn('MAIN MENU','menu')}<p class="credit">${CREDIT}</p></div>`;
    } else if(state==='results'){
      const r=resultsData;
      h=`<div class="modal"><h2 class="${r.won?'win':'lose'}">${r.won?'YOU WIN':r.pos?`FINISHED ${r.pos}${['ST','ND','RD'][r.pos-1]||'TH'}`:'FAILED'}</h2><h3>${r.name}</h3><p>${r.type}</p><table><tr><td>Time</td><td>${fmt(r.time)}</td></tr>${r.target?`<tr><td>${r.type==='Time Trial'?'Target time':'Score / target'}</td><td>${r.type==='Time Trial'?fmt(r.target):r.score+' / '+r.target}</td></tr>`:''}<tr><td>Cash</td><td>+${money(r.cash)}</td></tr><tr><td>Reputation</td><td>+${r.rep}</td></tr></table>${btn('CONTINUE','continue','','big')}${btn('RETRY','restart')}<p class="credit">${CREDIT}</p></div>`;
    } else if(state==='quitted'){
      h=`<div class="modal"><h2>THANKS FOR PLAYING</h2><p>Progress saved. You can close this window.</p><p class="credit">${CREDIT}</p></div>`;
    }
    el.innerHTML=h;
  }
  function option(label,key,vals){ return `<div class="row"><div>${label}</div><span>${vals.map(v=>btn(v.toUpperCase(),'set',key+':'+v,store.data.settings[key]===v?'sel':'')).join('')}</span></div>`; }
  function startEvent(id,quick=false){ game.freeRoam=false; if(!game.startEvent(id,quick)) return; lastEvent={id,quick}; camInit=false; go('play'); }
  let lastEvent=null;
  function showResults(res){ if(!game.race||game.race.state!=='done') return; resultsData=res; go('results'); }
  function endResults(){ game.quitRace(); game.traffic=[]; game.fillTraffic(); go('play'); }
  function toMenu(){ if(game.pursuit && !game.race) game.endPursuit(false); game.quitRace(); store.save(); go('main'); }

  $('screen').addEventListener('input',e=>{ const k=e.target.dataset.vol; if(k){ store.data.settings[k]=+e.target.value; audio.setVolumes(store.data.settings); store.save(); } });
  $('screen').addEventListener('click',e=>{
    const b=e.target.closest('button[data-act]'); if(!b||b.disabled) return;
    audio.start(); audio.play('click');
    const a=b.dataset.act, v=b.dataset.arg, s=store.data;
    const done=r=>{ if(!r.ok) notify(r.why,'bad'); else { store.save(); audio.play('cp'); } return r.ok; };
    const scroll=[...document.querySelectorAll('aside')].map(x=>x.scrollTop);
    switch(a){
      case 'play': game.freeRoam=false; game.quitRace(); camInit=false; go('play'); break;
      case 'nav': go(v); break;
      case 'back': escape(); return;
      case 'start': startEvent(v); break;
      case 'quickstart': startEvent(v,true); break;
      case 'freestart': game.freeRoam=true; game.quitRace(); game.place(game.player,80,40,Math.PI); game.traffic=[]; game.fillTraffic(); camInit=false; go('play'); break;
      case 'select': done(selectCar(s,v)); game.refreshCar(); rebuildPlayer(); showCar(v,s.owned[v].cos); if(state==='dealer') dealerSel=v; render(); break;
      case 'preview': dealerSel=v; showCar(v,s.owned[v]?.cos); render(); break;
      case 'buy': if(done(buyCar(s,v))){ game.player.damage=s.damage; game.refreshCar(); rebuildPlayer(); notify('NEW CAR DELIVERED','good'); } showCar(v,s.owned[v]?.cos); render(); break;
      case 'upgrade': if(done(buyUpgrade(s,v))){ game.refreshCar(); } render(); break;
      case 'repair': if(game.repair()) audio.play('cp'); render(); break;
      case 'cat': custCat=v; custSel=null; showCar(s.car,s.owned[s.car].cos); render(); break;
      case 'try': custSel=+v; showCar(s.car,{...s.owned[s.car].cos,[custCat]:+v}); render(); break;
      case 'fit': if(done(applyCosmetic(s,custCat,+v))){ rebuildPlayer(); showCar(s.car,s.owned[s.car].cos); } render(); break;
      case 'set': { const [k,val]=v.split(':'); s.settings[k]=val; store.save(); if(k==='quality') applyQuality(); render(); break; }
      case 'wipe': if(confirm('Erase all cash, cars and progress?')){ store.reset(); game.save=store.data; game.player.damage=0; game.refreshCar(); rebuildPlayer(); render(); } break;
      case 'resume': go('play'); break;
      case 'restart': game.quitRace(); startEvent(lastEvent.id,lastEvent.quick); break;
      case 'quitrace': game.quitRace(); game.traffic=[]; game.fillTraffic(); go('play'); break;
      case 'continue': endResults(); break;
      case 'menu': toMenu(); break;
      case 'quit': store.save(); go('quitted'); if(location.protocol.startsWith('http')) setTimeout(()=>{ fetch('quit',{method:'POST'}).catch(()=>{}); window.close(); },400); break;
    }
    document.querySelectorAll('aside').forEach((x,i)=>x.scrollTop=scroll[i]||0);
  });
  addEventListener('resize',resize);
  addEventListener('pagehide',()=>{ store.save(); if(location.protocol.startsWith('http')) navigator.sendBeacon?.('bye'); });
  if(location.protocol.startsWith('http')){ const ping=()=>fetch('ping',{cache:'no-store'}).catch(()=>{}); ping(); setInterval(ping,3000); }
  setInterval(()=>{ if(state==='play') store.save(); },10000);

  // ---------- loop ----------
  let last=performance.now(), acc=0, time=0, frames=0, fpsT=0;
  const focus=new THREE.Vector3();
  function step(seconds,inp){ for(let i=0;i<Math.round(seconds/DT);i++) game.update(DT,inp==='auto'?autoInput(game):inp||{}); drain(); }
  function frame(dt){
    time+=dt;
    if(state==='play'){
      acc=Math.min(acc+dt,DT*30); while(acc>=DT){ game.update(DT,api.auto?autoInput(game):input()); acc-=DT; }
      drain(); updateEnv(dt);
    } else if(state==='results'){ acc=Math.min(acc+dt,DT*12); while(acc>=DT){ game.update(DT,{}); acc-=DT; } drain(); }
    const p=game.player;
    if(isGarage()){
      if(!dragging) gYaw+=dt*.22;
      const shift=innerWidth>900?0:1.2;
      gCam.position.set(Math.sin(gYaw)*Math.cos(gPitch)*gDist, .6+Math.sin(gPitch)*gDist, Math.cos(gYaw)*Math.cos(gPitch)*gDist); gCam.lookAt(0,.6-shift,0);
      if(gCar) gCar.tail.color.setHex(0xaa0000);
      renderer.toneMappingExposure=1; renderer.setRenderTarget(null); renderer.render(gScene,gCam);
    } else {
      syncVehicles(state==='pause'?0:dt,time);
      const attract=state==='main'||state==='career'||state==='quick'||state==='free'||state==='quitted'||(state==='settings'&&back!=='pause');
      if(attract){ // cinematic orbit over the city
        const a=time*.06; camera.position.set(Math.sin(a)*520,230+Math.sin(time*.11)*30,Math.cos(a)*520); camera.lookAt(0,20,0); camera.fov=55; camera.updateProjectionMatrix(); focus.set(0,0,0); camInit=false;
        if(pMesh.interior){ pMesh.interior.visible=false; pMesh.body.visible=true; for(const w of pMesh.wheels) w.g.visible=true; }
      } else { updateCamera(dt,time); focus.set(p.x,p.y,p.z); }
      const under=!attract&&inTun(p.x,p.z)&&p.y<-1.5;
      world.setEnvironment(tod,game.wet,under); world.update(state==='pause'?0:dt,time,game,attract?new THREE.Vector3(camera.position.x*.5,0,camera.position.z*.5):focus);
      if(attract) for(const d of world.details) d.m.visible=true;
      const hl=Math.max(world.night,under?.8:0, game.wet*.5), fx=Math.sin(p.h), fz=Math.cos(p.h);
      head.position.set(p.x+fx*1.8,p.y+1.0,p.z+fz*1.8); head.target.position.set(p.x+fx*22,p.y-.2,p.z+fz*22); head.intensity=hl*260;
      renderer.toneMappingExposure=1.05;
      const amt=state==='play'?(p.nitroOn?.075:speedOf(p)>75?.022:0):0;
      blur.uniforms.amt.value+=(amt-blur.uniforms.amt.value)*Math.min(1,dt*6);
      if(blur.uniforms.amt.value>.004&&api.level>0){ renderer.setRenderTarget(rt); renderer.render(scene,camera); renderer.setRenderTarget(null); renderer.render(qScene,qCam); }
      else { renderer.setRenderTarget(null); renderer.render(scene,camera); }
    }
    if(state==='play'){
      hud.update(game);
      const e=nearEvent(), pr=$('prompt'); pr.style.display=e?'block':'none'; if(e) pr.textContent=`${e.name} · ${TYPE_LABEL[e.type]} — press E / tap to start`;
    }
    const sp=speedOf(p), near=game.pursuit?Math.min(...game.cops.map(c=>Math.hypot(c.body.x-p.x,c.body.z-p.z)),300):300;
    audio.update({active:state==='play',rpm:p.rpm,throttle:p.throttle,skid:(p.drifting||(p.braking&&sp>18))&&!p.air,nitro:p.nitroOn,siren:game.pursuit?Math.max(.15,1-near/300):0,wet:game.wet});
  }
  function loop(now){
    const dt=Math.min(.25,(now-last)/1000); last=now; // stay in real time down to 4 fps
    if(!api.frozen){ frame(dt); api.frames++; }
    // drop detail automatically if the machine cannot keep up
    frames++; fpsT+=dt; if(fpsT>=3){ api.fps=Math.round(frames/fpsT); if(store.data.settings.quality==='auto'&&!document.hidden&&state==='play'&&api.fps<40&&autoLevel>0){ autoLevel--; applyQuality(); } frames=0; fpsT=0; }
    requestAnimationFrame(loop);
  }
  const api=window.SLR={game,store,audio,world,renderer,step,frame,go,startEvent,frozen:false,auto:false,frames:0,fps:0,level:2,shown:null,
    get state(){ return state; }, get cam(){ return camMode; }, camera, get playerMesh(){ return pMesh; }, extra, setTime(v){ tod=v; }, buildCar, CARS, EVENTS};
  rebuildPlayer(); applyQuality();
  go('main');
  $('loading').remove();
  requestAnimationFrame(loop);
}
boot().catch(e=>{ console.error(e); const l=document.getElementById('loading'); if(l) l.innerHTML='<h2>The game could not start</h2><p>'+String(e.message||e)+'</p>'; });
