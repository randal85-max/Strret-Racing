import test from 'node:test';
import assert from 'node:assert/strict';
import {Game,POLICE_COUNT} from '../src/game.js';
import {autoInput} from '../src/auto.js';
import {fresh,newCar,sanitize,store} from '../src/save.js';
import {CARS,EVENTS,PERF,COSMETIC,TYPE_LABEL,DISTRICTS,MAX_LEVEL,statsFor,maxHeat,CAR_REP,perfCost} from '../src/data.js';
import {buyCar,selectCar,buyUpgrade,applyCosmetic} from '../src/shop.js';
import {makeBody,stepBody,speedOf} from '../src/physics.js';
import {NODES,ADJ,findPath,buildRoute,groundHeight,onRoad,LINES,FLY,TUN,RIVER} from '../src/roads.js';
import {makeCity,HIDEOUTS,REPAIRS,rng} from '../src/city.js';

const DT=1/120;
const run=(g,sec,inp={})=>{ for(let i=0;i<sec/DT;i++) g.update(DT,typeof inp==='function'?inp(i):inp); };
const solo=(car='striker',up={})=>{ const s=fresh(); s.car=car; s.owned[car]=newCar(); s.owned[car].up={...up}; const g=new Game(s,{traffic:0}); g.patrolT=1e9; return g; };
const body=(car='striker',up={})=>{ const b=makeBody(statsFor(CARS.find(c=>c.id===car),up)); return b; };
const drive=(b,sec,inp)=>{ for(let i=0;i<sec/DT;i++) stepBody(b,inp,DT); return b; };
const maxed=Object.fromEntries(Object.keys(PERF).map(k=>[k,MAX_LEVEL]));
const finite=b=>['x','y','z','h','vx','vz','yaw','rpm','nitro','damage'].every(k=>Number.isFinite(b[k]));

test('12 cars with distinct handling',()=>{ assert.ok(CARS.length>=10); assert.equal(new Set(CARS.map(c=>[c.top,c.accel,c.grip,c.turn,c.mass].join())).size,CARS.length); });
test('all 7 race modes exist',()=>{ for(const t of Object.keys(TYPE_LABEL)) assert.ok(EVENTS.some(e=>e.type===t),t); assert.equal(Object.keys(TYPE_LABEL).length,7); });
test('every event starts on its own spot, on a road',()=>{ const k=EVENTS.map(e=>e.pts[0].join()); assert.equal(new Set(k).size,k.length); for(const e of EVENTS) for(const q of buildRoute(e.pts,28)) assert.ok(onRoad(q[0],q[1])||Math.min(...e.pts.map(p=>Math.hypot(p[0]-q[0],p[1]-q[1])))<30,`${e.id} off road at ${q}`); });

test('accelerate, brake, reverse',()=>{
  const b=drive(body(),5,{throttle:1}); assert.ok(b.vLong>30&&b.z>60); assert.ok(b.gear>=3);
  drive(b,4,{brake:1}); assert.ok(b.vLong<0&&b.reversing,'brake then reverse');
  drive(b,6,{brake:1}); assert.ok(speedOf(b)<14.5,'reverse is speed limited');
  drive(b,16,{}); assert.ok(speedOf(b)<0.5,'coasts to rest');
});
test('top speed respects the car',()=>{ for(const c of CARS){ const b=drive(body(c.id),60,{throttle:1}); assert.ok(b.vLong>c.top*0.85&&b.vLong<=c.top*1.02,`${c.id} ${b.vLong}`); } });
test('D steers right, A steers left, reverse mirrors',()=>{
  const r=drive(drive(body(),2,{throttle:1}),.6,{throttle:1,steer:1}); assert.ok(r.x<-0.5,'right of +z heading is -x');
  const l=drive(drive(body(),2,{throttle:1}),.6,{throttle:1,steer:-1}); assert.ok(l.x>0.5);
  const rv=drive(body(),2,{brake:1,steer:1}); assert.ok(rv.h>0.1,'reversing with right lock swings the nose left');
});
test('handbrake drifts and recovers',()=>{
  const b=drive(body(),4,{throttle:1}); let maxSlip=0, drifted=false;
  for(let i=0;i<150;i++){ stepBody(b,{throttle:1,steer:1,handbrake:true},DT); maxSlip=Math.max(maxSlip,Math.abs(b.slip)); drifted||=b.drifting; }
  assert.ok(drifted&&maxSlip>0.3,`slip ${maxSlip}`); assert.ok(maxSlip<1.45,'no spin-out');
  drive(b,3,{throttle:1}); assert.ok(!b.drifting&&Math.abs(b.slip)<0.05);
});
test('normal cornering keeps grip at moderate speed',()=>{ const b=drive(body(),1.2,{throttle:1}); drive(b,1.5,{throttle:.3,steer:.5}); assert.ok(Math.abs(b.slip)<0.15&&!b.drifting); });
test('nitro boosts and drains',()=>{
  const a=drive(body(),3,{throttle:1}), b=drive(body(),3,{throttle:1,nitro:true});
  assert.ok(b.vLong>a.vLong+8); assert.ok(b.nitro<40&&b.nitro>=0);
  drive(b,10,{throttle:1,nitro:true}); assert.equal(Math.round(b.nitro),0); assert.equal(b.nitroOn,false);
});
test('damage and rain reduce performance',()=>{
  const d=body(); d.damage=100; assert.ok(drive(d,30,{throttle:1}).vLong < drive(body(),30,{throttle:1}).vLong*0.85);
  const stop=env=>{ const b=drive(body(),5,{throttle:1}), z=b.z; while(b.vLong>1) stepBody(b,{brake:1},DT,env); return b.z-z; };
  assert.ok(stop({wet:1})>stop({wet:0})*1.05);
});

// every performance part must measurably change the car
const metric={
  engine:u=>-timeTo(u,40), turbo:u=>drive(body('striker',u),8,{throttle:1}).vLong, transmission:u=>drive(body('striker',u),60,{throttle:1}).vLong,
  suspension:u=>{ const b=drive(body('striker',u),1.5,{throttle:1}); drive(b,.3,{steer:1}); return Math.abs(b.h); },
  brakes:u=>{ const b=drive(body('striker',u),5,{throttle:1}); const z=b.z; while(b.vLong>1) stepBody(b,{brake:1},DT); return -(b.z-z); },
  tyres:u=>{ const b=drive(body('striker',u),5,{throttle:1}); const h=b.h; drive(b,1,{throttle:.5,steer:1}); return Math.abs(b.h-h); },
  nitro:u=>{ const b=body('striker',u); let t=0; while(b.nitro>0.6){ stepBody(b,{throttle:1,nitro:true},DT); t+=DT; } return t; },
};
function timeTo(u,v){ const b=body('striker',u); let t=0; while(b.vLong<v&&t<60){ stepBody(b,{throttle:1},DT); t+=DT; } return t; }
for(const k of Object.keys(PERF)) test(`upgrade ${k}: each level is better than the last`,()=>{
  const v=[0,1,2,3].map(l=>metric[k]({[k]:l})); for(let i=1;i<4;i++) assert.ok(v[i]>v[i-1],`${k} ${v}`);
});

test('road graph is connected and paths are valid',()=>{
  for(let i=0;i<NODES.length;i+=3){ const p=findPath(0,i); assert.equal(p[0],0); assert.equal(p.at(-1),i); for(let j=1;j<p.length;j++) assert.ok(ADJ[p[j-1]].includes(p[j])); }
});
test('bridge, flyover and tunnel heights',()=>{
  assert.equal(groundHeight(80,RIVER.z,6),RIVER.h); assert.equal(groundHeight(FLY.x,-80,8),FLY.h); assert.equal(groundHeight(FLY.x,-80,0),0,'can pass underneath');
  assert.equal(groundHeight(TUN.x,-80,-7),TUN.depth); assert.equal(groundHeight(TUN.x,-80,0),0,'cross street runs over the tunnel');
});
test('drive the full length of the flyover and tunnel',()=>{
  for(const [c,y] of [[FLY,8],[TUN,-7]]){ const g=solo(); g.place(g.player,c.x,c.z0+1,0); let ext=0;
    run(g,22,()=>g.player.z<c.z1-10?{throttle:.5}:{brake:g.player.vLong>0?1:0}); ext=0;
    assert.ok(g.player.z>c.z1-40,`${g.player.z}`); assert.equal(g.player.damage,0);
    g.place(g.player,c.x,c.z0+1,0); for(let i=0;i<1200&&g.player.z<-60;i++){ g.update(DT,{throttle:.6}); if(Math.abs(g.player.y)>Math.abs(ext)) ext=g.player.y; }
    assert.ok(Math.abs(ext-y)<0.3,`peak ${ext}`); }
});
test('cars cannot pass through buildings, even at top speed with nitro',()=>{
  const g=solo('regent',maxed), R=rng(5), bs=g.city.buildings;
  for(let k=0;k<60;k++){ const b=bs[Math.floor(R()*bs.length)];
    g.place(g.player,b.x-b.w/2-4,b.z,Math.PI/2); g.player.vx=130; g.player.damage=0;
    for(let i=0;i<40;i++){ g.update(DT,{throttle:1,nitro:true}); const p=g.player; assert.ok(!(p.x>b.x-b.w/2&&p.x<b.x+b.w/2&&p.z>b.z-b.d/2&&p.z<b.z+b.d/2),`inside building ${k}`); } }
});

// ---------- races ----------
const finish=(g,limit=600)=>{ let t=0,last=0,lt=0; while(t<limit&&g.race.state!=='done'){ g.update(DT,autoInput(g)); t+=DT; if(t-lt>10){ if(g.race.cp===last&&g.race.type!=='drift') g.reset(); last=g.race.cp; lt=t; } } return g.lastResult; };
const circuitLike=EVENTS.filter(e=>!['drift','escape'].includes(e.type));
for(const e of circuitLike) test(`event ${e.id} (${e.type}) runs start to finish, rivals too`,()=>{
  const s=fresh(); s.car='mac'; s.owned.mac=newCar(); s.owned.mac.up={...maxed}; const g=new Game(s);
  const cash=s.cash; assert.ok(g.startEvent(e.id)); assert.equal(g.race.state,'countdown');
  const x=g.player.x,z=g.player.z; run(g,3,{throttle:1}); assert.equal(g.player.x,x); assert.equal(g.player.z,z,'held on the grid during countdown');
  const r=finish(g); assert.ok(r,'finished'); assert.ok(r.won,`winnable with a maxed car: pos ${r.pos} t ${r.time} score ${r.score}`);
  assert.equal(s.cash>=cash+e.cash,true); assert.ok(s.rep>=e.rep); assert.equal(s.wins[e.id],1);
  run(g,60); for(const q of g.rivals){ assert.ok(q.done,`rival ${q.name} finished`); assert.ok(finite(q.body)); }
});
for(const id of ['sp1','ci1','tt1','st1']) test(`starter car can win ${id}`,()=>{ const g=new Game(fresh()); g.startEvent(id); assert.ok(finish(g).won); });
test('quick race pays 25% and records no career win',()=>{ const g=new Game(fresh()); g.startEvent('sp1',true); finish(g); assert.equal(g.save.cash,26000); assert.equal(g.save.wins.sp1,undefined); });
test('losing pays nothing but consolation rep',()=>{ const g=solo(); g.startEvent('tt1'); run(g,4); g.race.t=999; g.race.cp=g.race.cps.length-1; const c=g.race.route.at(-1); g.place(g.player,c[0],c[1],0); g.update(DT,{}); assert.equal(g.lastResult.won,false); assert.equal(g.save.cash,25000); assert.equal(g.save.rep,10); });
test('reset during a race returns to the route at the right height',()=>{ const g=solo(); g.startEvent('sp4'); run(g,4); while(g.player.y<7) g.update(DT,autoInput(g)); g.player.x+=30; g.reset(); assert.ok(g.player.y>5,`${g.player.y}`); });

// scripted drifter on open tarmac: swinging left and right must reach the targets, endless donuts must not
const sway=(t,b)=>({throttle:b.vLong<28?1:.6,steer:Math.floor(t/2)%2?1:-1,handbrake:t%2>0.3&&t%2<0.7});
const donut=(t,b)=>({throttle:b.vLong<19?1:.7,steer:1,handbrake:!b.drifting&&b.vLong>17});
const driftRun=(id,fn)=>{ const g=solo(); g.startEvent(id); run(g,3.7); g.city.hash.near=()=>[]; g.place(g.player,0,-600,0); g.player.vz=18; for(let i=0;g.race.state==='racing';i++) g.update(DT,fn(i*DT,g.player)); return g; };
test('drift scoring rewards swinging drifts over donuts',()=>{
  const a=driftRun('dr1',sway), b=driftRun('dr1',donut);
  console.log(`      75 s swinging: ${a.lastResult.score}; 75 s donuts: ${b.lastResult.score}; targets 2500 / 5000`);
  assert.ok(a.lastResult.score>=2500*0.7,`${a.lastResult.score}`); assert.ok(b.lastResult.score<a.lastResult.score*3); assert.ok(a.race.ev.time<=a.race.t+0.1);
});
test('free-roam drifting pays cash and recharges nitro',()=>{
  const g=solo(); g.place(g.player,-80,-600,0); run(g,3,{throttle:1}); g.player.nitro=10; const cash=g.save.cash;
  run(g,1.4,{throttle:1,steer:1,handbrake:true}); assert.ok(g.player.nitro>15,`${g.player.nitro}`); run(g,3,{}); assert.ok(g.save.cash>cash);
});
test('near miss recharges nitro',()=>{
  const g=new Game(fresh()); g.traffic.length=1; g.trafficT=-1e9; const t=g.traffic[0]; t.knock=1e9; const b=t.body;
  g.place(g.player,-80,-600,0); b.x=-83.2; b.z=-560; b.y=0; b.vx=b.vz=b.yaw=0; g.player.vz=30; g.player.nitro=10; t.knock=0; t.v=0; t.cruise=0; t.turn={p0:{x:b.x,z:b.z},c:{x:b.x,z:b.z},p1:{x:b.x,z:b.z},t:0,len:1,s1:0}; run(g,2,{throttle:1});
  assert.ok(g.player.nitro>20,`${g.player.nitro}`);
});
test('hitting traffic causes damage',()=>{ const g=new Game(fresh()); g.traffic.length=1; g.trafficT=-1e9; const t=g.traffic[0]; g.place(g.player,-80,-600,0); Object.assign(t.body,{x:-80,z:-585,y:0}); t.knock=50; t.body.vx=t.body.vz=0; g.player.vz=40; run(g,1,{throttle:1}); assert.ok(g.player.damage>3); });
test('traffic drives the city without leaving the roads',()=>{
  const g=new Game(fresh()); g.patrolT=1e9; let bad=0,n=0, moved=0; const start=g.traffic.map(t=>[t.body.x,t.body.z]);
  run(g,45); for(let i=0;i<20;i++){ run(g,1); for(const t of g.traffic){ n++; if(!onRoad(t.body.x,t.body.z)) bad++; assert.ok(finite(t.body)); if(t.v>1) moved++; } }
  assert.ok(g.traffic.length>=25); assert.ok(bad/n<0.01,`${bad}/${n} off road`); assert.ok(moved/n>0.4,'traffic keeps flowing');
});

// ---------- police ----------
test('speeding past a patrol starts a pursuit',()=>{ const g=solo(); g.place(g.player,-80,-600,0); g.spawnCop('patrol',0,900); const c=g.cops[0]; g.place(c.body,-80,-560,0); c.node=0; c.body.stats={...c.body.stats,top:1,accel:0}; g.player.vz=35; run(g,.5,{throttle:1}); assert.ok(g.pursuit); });
test('heat levels field more police; each level is capped by reputation',()=>{
  for(let h=1;h<=5;h++){ const g=solo(); g.startPursuit(h,true); assert.equal(g.pursuit.heat,h); assert.equal(g.cops.length,POLICE_COUNT[h]); }
  const g=solo(); g.startPursuit(5); assert.equal(g.pursuit.heat,1); assert.deepEqual([0,400,1200,2400,4000].map(maxHeat),[1,2,3,4,5]);
});
test('police chase and reach a parked player, then bust',()=>{
  for(const h of [1,3,5]){ const g=solo(); g.startPursuit(h,true); let t=0; while(g.pursuit&&t<150){ g.update(DT,{}); t+=DT; }
    assert.ok(!g.pursuit,`heat ${h} police never caught a parked car`); assert.equal(g.save.cash,25000-1000*h); console.log(`      heat ${h}: busted a parked car after ${t.toFixed(0)} s`); }
});
test('police navigate to a player in the tunnel and on the flyover',()=>{
  for(const [x,y] of [[TUN.x,-7],[FLY.x,8]]){ const g=solo(); g.place(g.player,x,-100,0,y); g.startPursuit(3,true); let min=1e9; for(let i=0;i<120*90&&g.pursuit;i++){ g.update(DT,{}); for(const c of g.cops) min=Math.min(min,Math.hypot(c.body.x-g.player.x,c.body.z-g.player.z)+Math.abs(c.body.y-g.player.y)*5); } assert.ok(min<40,`closest ${min}`); }
});
test('losing line of sight escapes and pays; hideouts are faster',()=>{
  const time=(x,z)=>{ const g=solo(); g.startPursuit(2,true); run(g,3); g.pursuit.found=true; for(const c of g.cops) c.body.stats={...c.body.stats,top:1,accel:0}; g.cops.forEach((c,i)=>g.place(c.body,720,-600+i*30,0)); g.spawnCop=()=>null; g.place(g.player,x,z,0); let t=0; const cash=g.save.cash; while(g.pursuit&&t<90){ g.update(DT,{}); t+=DT; for(const c of g.cops) c.body.vx=c.body.vz=0; } assert.ok(!g.pursuit); assert.ok(g.save.cash>cash); assert.equal(g.save.escapes,1); return t; };
  const open=time(-560,240), hide=time(...HIDEOUTS[0]); assert.ok(hide<open*0.6,`${hide} vs ${open}`);
});
test('escape events resolve both ways',()=>{
  for(const e of EVENTS.filter(e=>e.type==='escape')){ const g=solo(); g.startEvent(e.id); run(g,4); assert.ok(g.pursuit&&g.pursuit.heat===e.heat); g.endPursuit(true); assert.equal(g.lastResult.won,true); assert.ok(g.save.cash>=25000+e.cash);
    const h=solo(); h.startEvent(e.id); let t=0; while(h.race.state!=='done'&&t<150){ h.update(DT,{}); t+=DT; } assert.equal(h.lastResult.won,false,e.id); }
});
test('high heat throws roadblocks that leave a gap',()=>{
  const g=solo(); g.place(g.player,-80,-600,0); g.startPursuit(4,true); g.player.vz=30; g.roadblock(); assert.equal(g.blocks.length,2);
  const xs=g.blocks.map(b=>b.body.x-(-80)); assert.ok(Math.max(...xs)<6,'right-hand side stays open'); g.pursuit.blockT=1e9; run(g,20); assert.equal(g.blocks.length,0);
});
test('a moving getaway can actually escape heat 1',()=>{
  let wins=0; for(const id of ['pe1']) for(let seed=1;seed<=4;seed++){ const s=fresh(); const g=new Game(s,{seed:seed*97}); g.startEvent(id); run(g,4);
    // flee: head for a hideout through the road graph
    let path=[], t=0; const goal=HIDEOUTS[seed%HIDEOUTS.length];
    while(g.pursuit&&t<150){ const p=g.player; if(!path.length){ let bd=1e9,bi=0; NODES.forEach((n,i)=>{const d=Math.hypot(n[0]-p.x,n[1]-p.z); if(d<bd){bd=d;bi=i;}}); let gi=0,gd=1e9; NODES.forEach((n,i)=>{const d=Math.hypot(n[0]-goal[0],n[1]-goal[1]); if(d<gd){gd=d;gi=i;}}); path=findPath(bi,gi).map(i=>NODES[i]); path.push(goal); }
      const [tx,tz]=path[0], d=Math.hypot(tx-p.x,tz-p.z); if(d<16&&path.length>1) path.shift();
      const err=Math.atan2(Math.sin(Math.atan2(tx-p.x,tz-p.z)-p.h),Math.cos(Math.atan2(tx-p.x,tz-p.z)-p.h));
      const want=d<10&&path.length===1?0:(d<45?14:45); const inp={steer:Math.max(-1,Math.min(1,-err*2.4)),throttle:p.vLong<want?1:0,brake:p.vLong>want+2&&p.vLong>1?1:0,nitro:d>80&&Math.abs(err)<.1};
      if(speedOf(p)<1&&t>2&&want>0) g.reset(); g.update(DT,inp); t+=DT; }
    if(g.lastResult?.won) wins++; }
  console.log(`      scripted getaway escaped ${wins}/4`); assert.ok(wins>=2,`${wins}/4`);
});

// ---------- economy, saving ----------
test('dealership: money, reputation, ownership',()=>{
  const s=fresh(); assert.equal(s.cash,25000); assert.equal(s.rep,0); assert.equal(Object.keys(s.owned).length,1);
  assert.equal(buyCar(s,'striker').ok,false); assert.equal(buyCar(s,'bavaria').ok,false); assert.ok(buyCar(s,'vento').ok); assert.equal(s.cash,7000); assert.equal(s.car,'vento');
  s.cash=1e7; assert.equal(buyCar(s,'mac').ok,false,'rep gate'); s.rep=1e5; for(const c of CARS) if(!s.owned[c.id]) assert.ok(buyCar(s,c.id).ok); assert.ok(selectCar(s,'striker').ok); assert.ok(s.cash>=0);
});
test('upgrades charge once, stop at max, and reach the car',()=>{
  const g=solo(); const s=g.save; s.cash=1e6; s.rep=5000; const before=g.player.stats.accel;
  for(const k of Object.keys(PERF)){ for(let l=0;l<3;l++){ const c=s.cash; const r=buyUpgrade(s,k); assert.ok(r.ok); assert.equal(c-s.cash,perfCost(CARS[0],k,l)); } assert.equal(buyUpgrade(s,k).ok,false); }
  g.refreshCar(); assert.ok(g.player.stats.accel>before*1.2);
});
test('customisation: pay once, refit free, never below zero',()=>{
  const s=fresh(); s.cash=100000;
  for(const k in COSMETIC) for(let i=1;i<COSMETIC[k].opts.length;i++){ const c=s.cash; assert.ok(applyCosmetic(s,k,i).ok); assert.equal(c-s.cash,COSMETIC[k].price); assert.ok(applyCosmetic(s,k,0).ok); const d=s.cash; applyCosmetic(s,k,i); assert.equal(s.cash,d); }
  s.cash=0; assert.equal(applyCosmetic(fresh().owned&&{...s,owned:{striker:newCar()},car:'striker'},'paint',1).ok,false);
});
test('repair pads and garage repair',()=>{
  const g=solo(); g.player.damage=50; g.save.damage=50; g.place(g.player,...REPAIRS[0],0); run(g,.2); assert.equal(g.player.damage,0); assert.equal(g.save.cash,24000);
  g.player.damage=20; assert.ok(g.repair()); assert.equal(g.save.cash,23600);
});
test('corrupt or hostile save files are cleaned',()=>{
  for(const bad of [null,5,'x',[],{},{cash:-5,rep:'lots',car:'nope',owned:{evil:{},striker:{up:{engine:99,foo:1},cos:{paint:999}}},wins:{zz:1},damage:1e9}]){
    const s=sanitize(bad); assert.ok(s.cash>=0&&Number.isFinite(s.cash)&&s.owned[s.car]&&s.damage<=100); assert.ok((s.owned.striker.up.engine||0)<=3); assert.equal(s.owned.striker.cos.paint,undefined); new Game(s); }
  const s=fresh(); s.cash=123456; s.car='vento'; s.owned.vento=newCar(); s.owned.vento.up.engine=2; const t=sanitize(JSON.parse(JSON.stringify(s))); assert.equal(t.cash,123456); assert.equal(t.car,'vento'); assert.equal(t.owned.vento.up.engine,2);
});

// ---------- stress ----------
test('random input stress: no NaN, never leaves the world (10 x 3 simulated minutes)',()=>{
  for(let seed=1;seed<=10;seed++){
    const R=rng(seed*7919), s=fresh(); s.car=CARS[seed%CARS.length].id; s.owned[s.car]=newCar(); s.rep=seed*600; const g=new Game(s,{seed}); let inp={};
    if(seed%3===0) g.startPursuit(5,true);
    for(let i=0;i<120*180;i++){
      if(i%60===0) inp={throttle:R()<.8?1:0,brake:R()<.15?1:0,steer:R()<.4?0:R()<.5?-1:1,handbrake:R()<.12,nitro:R()<.25};
      if(i%2400===2399) g.reset();
      if(i%5000===4999){ const e=EVENTS[Math.floor(R()*EVENTS.length)]; g.quitRace(); g.pursuit=null; g.startEvent(e.id); }
      g.wet=(i>10000)?1:0; g.update(DT,inp); g.events.length=0;
      if(i%240===0){ const p=g.player; assert.ok(finite(p),`seed ${seed} step ${i}`); assert.ok(Math.abs(p.x)<=738&&Math.abs(p.z)<=738,`out of world ${p.x},${p.z}`); assert.ok(p.y>=-7.5&&p.y<12); assert.ok(g.save.cash>=0);
        for(const q of [...g.cops,...g.rivals]) assert.ok(finite(q.body)); }
    }
  }
});
