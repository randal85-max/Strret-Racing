// Game simulation: player, traffic, rivals, police, races, rewards. No DOM, no rendering.
import {CARS,EVENTS,statsFor,maxHeat,districtAt,DISTRICTS,TYPE_LABEL} from './data.js';
import {makeBody,stepBody,hitBox,hitCar,speedOf,clamp,lerp,wrapAngle} from './physics.js';
import {LINES,EDGE,halfW,NODES,ADJ,FLY,TUN,groundHeight,nearestNode,nearestRoadPoint,findPath,buildRoute} from './roads.js';
import {makeCity,HIDEOUTS,REPAIRS,rng} from './city.js';

const POLICE_STATS = (player, heat) => ({top:Math.max(48,player.top*[0,.84,.89,.94,.98,1.02][heat]), accel:Math.max(9,player.accel*[0,.85,.92,.98,1.02,1.08][heat]), turbo:.1, shift:.1, brake:28, grip:Math.max(20,player.grip*1.04), turn:1.15, nitroCap:100, mass:1900});
export const POLICE_COUNT=[0,1,2,3,4,6];
const kmh = v => v*3.6;

export function driveTo(b, tx, tz, want){
  const err=wrapAngle(Math.atan2(tx-b.x,tz-b.z)-b.h), sp=speedOf(b);
  const inp={steer:clamp(-err*2.4,-1,1),throttle:0,brake:0};
  if(Math.abs(err)>1.9 && sp<8){ inp.brake=1; inp.steer=-inp.steer; return inp; }
  if(Math.abs(err)>0.9) want=Math.min(want,15);
  if(b.vLong<want) inp.throttle=clamp((want-b.vLong)/4,0.25,1); else if(b.vLong>want+1.5) inp.brake=clamp((b.vLong-want)/4,0.3,1);
  return inp;
}
// speed limit along a route from curvature ahead
export function routeSpeed(route, i, x, z, stats, skill){
  let v=stats.top*1.05, dist=0, px=x, pz=z;
  for(let k=Math.max(1,i);k<Math.min(route.length-1,i+40);k++){
    const a=route[k-1], b=route[k], c=route[k+1];
    dist+=Math.hypot(b[0]-px,b[1]-pz); px=b[0]; pz=b[1];
    const l1=Math.hypot(b[0]-a[0],b[1]-a[1]), l2=Math.hypot(c[0]-b[0],c[1]-b[1]);
    if(l1<0.1||l2<0.1) continue;
    const turn=Math.abs(wrapAngle(Math.atan2(c[0]-b[0],c[1]-b[1])-Math.atan2(b[0]-a[0],b[1]-a[1])));
    if(turn<0.04) continue;
    const vc=Math.sqrt(stats.grip*skill*((l1+l2)/2)/turn);
    v=Math.min(v, Math.sqrt(vc*vc+2*stats.brake*0.55*Math.max(0,dist-8)));
  }
  return v;
}
function nearestIdx(route,i,x,z,back=3,fwd=10){
  let best=i,bd=1e18;
  for(let k=Math.max(0,i-back);k<Math.min(route.length,i+fwd);k++){ const d=(route[k][0]-x)**2+(route[k][1]-z)**2; if(d<bd){bd=d;best=k;} }
  return best;
}

export class Game{
  constructor(save, opts={}){
    this.save=save; this.persist=opts.persist||(()=>{});
    this.city=makeCity(); this.R=rng(opts.seed||4242);
    this.events=[]; this.time=0; this.traffic=[]; this.cops=[]; this.rivals=[]; this.blocks=[];
    this.trafficCount=opts.traffic??36; this.wet=0;
    this.race=null; this.pursuit=null; this.drift={score:0,mult:1,t:0,total:0}; this.nearCD=new Map();
    this.zone=''; this.repairCD=0; this.copSpawnT=0; this.patrolT=2;
    this.player=null; this.spawnPlayer(80,40,Math.PI);
    this.fillTraffic();
  }
  emit(t,data){ this.events.push({t,...data}); if(this.events.length>200) this.events.shift(); }
  msg(text,cls=''){ this.emit('msg',{text,cls}); }
  sfx(name,v=1){ this.emit('sfx',{name,v}); }
  get carDef(){ return CARS.find(c=>c.id===this.save.car)||CARS[0]; }
  spawnPlayer(x,z,h){
    const c=this.carDef, stats=statsFor(c,this.save.owned[c.id]?.up);
    const b=makeBody(stats,x,z,h); b.L=c.L; b.damage=this.save.damage||0; this.player=b; return b;
  }
  refreshCar(){ const p=this.player; this.spawnPlayer(p.x,p.z,p.h); }
  place(b,x,z,h,y=0){ b.x=x; b.z=z; b.h=h; b.vx=b.vz=b.yaw=0; b.vLong=0; b.y=groundHeight(x,z,y); b.drifting=false; b.steer=0; b.gear=1; }
  reset(){
    const p=this.player;
    if(this.race && this.race.route && this.race.type!=='drift' && this.race.type!=='escape'){
      const r=this.race.route, i=this.race.pi, a=r[i], c=r[Math.min(r.length-1,i+2)];
      this.place(p,a[0],a[1],Math.atan2(c[0]-a[0],c[1]-a[1]),this.race.ys[i]);
    } else { const q=nearestRoadPoint(p.x,p.z); let h=q.h; if(Math.cos(h-p.h)<0) h=wrapAngle(h+Math.PI); this.place(p,q.x,q.z,h); }
    this.sfx('reset');
  }
  // ---------------- collisions ----------------
  staticCollide(b,L){
    let hit=0;
    for(const bx of this.city.hash.near(b.x,b.z,4)) if(b.y>bx.y0-1 && b.y<bx.y1) hit=Math.max(hit,hitBox(b,L,bx));
    return hit;
  }
  settle(b,dt){
    const g=groundHeight(b.x,b.z,b.y);
    if(b.y<=g+0.35 || g>b.y){ b.vy=Math.max(0,(g-b.y)/dt*0.5); b.y=g; b.air=false; }
    else { b.vy-=25*dt; b.y+=b.vy*dt; b.air=true; if(b.y<=g){ b.y=g; b.vy=0; } }
  }
  damage(v){
    if(v<6) return;
    const p=this.player, d=(v-6)*0.3;
    p.damage=Math.min(100,p.damage+d); p.lastImpact=v; this.save.damage=p.damage;
    this.emit('crash',{v}); this.drift.score=0; this.drift.mult=1;
    if(p.damage>=100) this.msg('VEHICLE CRITICAL: find a repair shop','bad');
  }
  // ---------------- traffic ----------------
  lanePoint(a,b,s){
    const [ax,az]=NODES[a],[bx,bz]=NODES[b], L=Math.hypot(bx-ax,bz-az), fx=(bx-ax)/L, fz=(bz-az)/L;
    const off=Math.abs(ax)===EDGE&&ax===bx||Math.abs(az)===EDGE&&az===bz?7:4.2;
    return {x:ax+fx*s-fz*off, z:az+fz*s+fx*off, fx,fz,L};
  }
  fillTraffic(){
    const n=this.race?Math.round(this.trafficCount/3):this.trafficCount;
    while(this.traffic.length>n) this.traffic.pop();
    let guard=0;
    while(this.traffic.length<n && guard++<2000){
      const a=Math.floor(this.R()*NODES.length), b=ADJ[a][Math.floor(this.R()*ADJ[a].length)];
      if((NODES[a][0]===FLY.x&&NODES[b][0]===FLY.x)||(NODES[a][0]===TUN.x&&NODES[b][0]===TUN.x)) continue;
      const q=this.lanePoint(a,b,0); if(q.L<80) continue;
      const s=20+this.R()*(q.L-40), p=this.lanePoint(a,b,s), d=Math.hypot(p.x-this.player.x,p.z-this.player.z);
      if(d<45||d>420) continue;
      if(this.traffic.some(t=>Math.hypot(t.body.x-p.x,t.body.z-p.z)<14)) continue;
      const body=makeBody({mass:1400,top:20,accel:4,brake:12,grip:12,turn:1,nitroCap:0,turbo:0,shift:.2},p.x,p.z,Math.atan2(p.fx,p.fz));
      body.L=4.3; body.y=groundHeight(p.x,p.z,50);
      this.traffic.push({body,a,b,s,v:9,cruise:9+this.R()*6,color:Math.floor(this.R()*8),turn:null,knock:0,next:null});
    }
  }
  signalGreen(node,alongZ){
    const [x,z]=NODES[node]; if(Math.abs(x)===EDGE||Math.abs(z)===EDGE||x===FLY.x||x===TUN.x) return true;
    const ph=(this.time+((x+z)/160)*3)%24; return alongZ? ph<10 : (ph>=12&&ph<22);
  }
  updateTraffic(dt){
    const p=this.player;
    for(let i=this.traffic.length-1;i>=0;i--){
      const t=this.traffic[i], b=t.body;
      if(Math.hypot(b.x-p.x,b.z-p.z)>460){ this.traffic.splice(i,1); continue; }
      if(t.knock>0){
        t.knock-=dt; b.x+=b.vx*dt; b.z+=b.vz*dt; b.h+=b.yaw*dt; const f=Math.pow(0.25,dt); b.vx*=f; b.vz*=f; b.yaw*=f;
        this.staticCollide(b,b.L); this.settle(b,dt);
        if(t.knock<=0 && Math.hypot(b.x-p.x,b.z-p.z)>60) this.traffic.splice(i,1); else if(t.knock<=0) t.knock=1;
        continue;
      }
      const fx=Math.sin(b.h), fz=Math.cos(b.h);
      let want=t.cruise;
      for(const o of [p, ...this.traffic.map(q=>q.body)]){
        if(o===b) continue; const dx=o.x-b.x, dz=o.z-b.z; if(Math.abs(dx)>18||Math.abs(dz)>18||Math.abs(o.y-b.y)>3) continue;
        const ahead=dx*fx+dz*fz, side=Math.abs(dx*-fz+dz*fx);
        if(ahead>0 && ahead<14 && side<2.6) want=Math.min(want, Math.max(0,(ahead-7)*1.4));
      }
      if(t.turn){
        const T=t.turn; T.t+=t.v*dt/T.len; const u=Math.min(1,T.t), m=1-u;
        const x=m*m*T.p0.x+2*m*u*T.c.x+u*u*T.p1.x, z=m*m*T.p0.z+2*m*u*T.c.z+u*u*T.p1.z;
        if(Math.hypot(x-b.x,z-b.z)>1e-3) b.h=Math.atan2(x-b.x,z-b.z);
        b.x=x; b.z=z; if(u>=1){ t.s=T.s1; t.turn=null; }
      } else {
        const q=this.lanePoint(t.a,t.b,t.s), stop=q.L-halfW(0)-9;
        if(t.s<stop+1 && t.s>stop-25 && !this.signalGreen(t.b, Math.abs(q.fz)>0.5)) want=Math.min(want, Math.max(0,(stop-t.s)*0.7));
        t.s+=t.v*dt;
        const q2=this.lanePoint(t.a,t.b,t.s); b.x=q2.x; b.z=q2.z; b.h=Math.atan2(q2.fx,q2.fz);
        if(t.s>q.L-14){
          let opts=ADJ[t.b].filter(n=>n!==t.a); if(!opts.length) opts=[t.a];
          const n=opts[Math.floor(this.R()*opts.length)];
          const len2=this.lanePoint(t.b,n,0).L, s1=Math.min(14,len2/3), p1=this.lanePoint(t.b,n,s1), p0={x:b.x,z:b.z};
          const d1x=q2.fx,d1z=q2.fz, cr=d1x*p1.fz-d1z*p1.fx;
          let c; if(Math.abs(cr)>0.1){ const k=((p1.x-p0.x)*p1.fz-(p1.z-p0.z)*p1.fx)/cr; c={x:p0.x+d1x*k,z:p0.z+d1z*k}; } else c={x:(p0.x+p1.x)/2,z:(p0.z+p1.z)/2};
          t.turn={p0,c,p1,t:0,s1,len:Math.hypot(c.x-p0.x,c.z-p0.z)+Math.hypot(p1.x-c.x,p1.z-c.z)||1};
          t.a=t.b; t.b=n;
        }
      }
      t.v+=clamp(want-t.v,-14*dt,4*dt);
      b.vx=Math.sin(b.h)*t.v; b.vz=Math.cos(b.h)*t.v; b.vLong=t.v; this.settle(b,dt);
    }
    this.trafficT=(this.trafficT||0)+dt; if(this.trafficT>0.5){ this.trafficT=0; this.fillTraffic(); }
  }
  // ---------------- police ----------------
  spawnCop(mode, minD=110, maxD=260, heat=1){
    const p=this.player;
    for(let k=0;k<80;k++){
      const n=Math.floor(this.R()*NODES.length), [x,z]=NODES[n], d=Math.hypot(x-p.x,z-p.z);
      if(d<minD||d>maxD) continue;
      if(this.cops.some(c=>Math.hypot(c.body.x-x,c.body.z-z)<20)) continue;
      const nb=ADJ[n][0], body=makeBody(POLICE_STATS(p.stats,heat),x,z,Math.atan2(NODES[nb][0]-x,NODES[nb][1]-z));
      body.L=4.6; body.y=groundHeight(x,z,0);
      const c={body,mode,path:[],repath:0,stuck:0,rev:0,sees:false,node:n,prev:-1};
      this.cops.push(c); return c;
    }
    return null;
  }
  startPursuit(heat=1, fromEvent=false){
    if(this.pursuit) return;
    heat=fromEvent?heat:Math.min(heat,maxHeat(this.save.rep));
    this.pursuit={heat,t:0,heatT:0,evade:0,busted:0,state:'chase',lastX:this.player.x,lastZ:this.player.z,fromEvent,hits:0,hitCD:0,blockT:8,cap:fromEvent?heat:maxHeat(this.save.rep)};
    for(const c of this.cops){ c.mode='chase'; c.body.stats=POLICE_STATS(this.player.stats,heat); }
    let guard=0; while(this.cops.length<POLICE_COUNT[heat] && guard++<10) if(!this.spawnCop('chase',70,230,heat)) break;
    this.msg(`POLICE PURSUIT: HEAT ${heat}`,'bad'); this.sfx('siren');
  }
  sees(c,range){
    const p=this.player, d=Math.hypot(c.body.x-p.x,c.body.z-p.z);
    return d<range && Math.abs(c.body.y-p.y)<5 && (d<14 || !this.city.hash.blocked(c.body.x,c.body.z,p.x,p.z));
  }
  copDrive(c,dt){
    const b=c.body, p=this.player, pur=this.pursuit;
    let tx,tz,want=b.stats.top;
    if(c.mode==='patrol'){
      want=13;
      if(!c.path.length){ let o=ADJ[c.node].filter(n=>n!==c.prev); if(!o.length) o=ADJ[c.node]; c.prev=c.node; c.node=o[Math.floor(this.R()*o.length)]; c.path=[c.node]; }
    } else {
      const d=Math.hypot(p.x-b.x,p.z-b.z);
      if(c.sees && d<75){
        const lead=clamp(d/50,0,1)*(pur.heat>=3?1:0.3);
        const side=pur.heat>=3?(this.cops.indexOf(c)%3-1)*3:0;
        tx=p.x+p.vx*lead+Math.cos(p.h)*side; tz=p.z+p.vz*lead-Math.sin(p.h)*side; c.path=[];
        if(speedOf(p)<8 && d<14) want=d<7?0:6;
      } else {
        c.repath-=dt;
        if(c.repath<=0){
          c.repath=1.2+this.R()*0.5;
          let gx=pur.state==='chase'?p.x:pur.lastX, gz=pur.state==='chase'?p.z:pur.lastZ;
          if(pur.state==='chase' && pur.heat>=3 && this.cops.indexOf(c)%2===1){ gx+=p.vx*4; gz+=p.vz*4; } // interceptors cut ahead
          if(pur.state!=='chase'){ const k=this.cops.indexOf(c); gx+=Math.cos(k*2.1)*120; gz+=Math.sin(k*2.1)*120; }
          const deck = pur.state==='chase' ? [FLY,TUN].find(s=>Math.abs(p.x-s.x)<=s.half && p.z>s.z0+20 && p.z<s.z1-20 && (s===FLY?p.y>3:p.y<-3)) : null;
          let path;
          if(deck){ // drive to the nearer entrance, then along the structure
            const ends=[nearestNode(deck.x,deck.z0),nearestNode(deck.x,deck.z1)];
            const onIt=Math.abs(b.x-deck.x)<=deck.half && b.z>deck.z0-5 && b.z<deck.z1+5 && (b.y>.5||b.y<-.5);
            const near=Math.abs(b.z-deck.z0)<Math.abs(b.z-deck.z1)?0:1;
            path=onIt? [ends[p.z>b.z?1:0]] : findPath(nearestNode(b.x,b.z), ends[near]).concat(ends[1-near]);
          } else path=findPath(nearestNode(b.x,b.z), nearestNode(gx,gz));
          if(path.length>1){ const [ax,az]=NODES[path[0]],[nx,nz]=NODES[path[1]]; if((b.x-ax)*(nx-ax)+(b.z-az)*(nz-az)>0) path.shift(); }
          c.path=path;
        }
      }
    }
    if(tx===undefined){
      if(!c.path.length){ tx=p.x; tz=p.z; if(c.mode!=='patrol' && pur && pur.state!=='chase') want=10; }
      else {
        const [nx,nz]=NODES[c.path[0]], d=Math.hypot(nx-b.x,nz-b.z);
        tx=nx; tz=nz;
        if(c.path.length>1){
          const [mx,mz]=NODES[c.path[1]], turn=Math.abs(wrapAngle(Math.atan2(mx-nx,mz-nz)-Math.atan2(nx-b.x,nz-b.z)));
          if(turn>0.5) want=Math.min(want, Math.sqrt(14*14+2*12*Math.max(0,d-16)));
        }
        if(d<(c.mode==='patrol'?14:18)) c.path.shift();
      }
    }
    let inp=driveTo(b,tx,tz,want);
    if(c.rev>0){ c.rev-=dt; inp={brake:1,throttle:0,steer:c.revSteer}; }
    else if(speedOf(b)<2 && want>5){ c.stuck+=dt; if(c.stuck>1.4){ c.rev=1.1; c.revSteer=this.R()<.5?-1:1; c.stuck=0; c.fails=(c.fails||0)+1; c.repath=0; } }
    else c.stuck=0;
    if(c.mode!=='patrol' && pur.heat>=4 && Math.hypot(p.x-b.x,p.z-b.z)>60 && b.vLong>20) inp.nitro=true;
    return inp;
  }
  updatePolice(dt){
    const p=this.player, pur=this.pursuit;
    if(!pur){
      if(this.race) return;
      this.patrolT-=dt;
      this.cops=this.cops.filter(c=>Math.hypot(c.body.x-p.x,c.body.z-p.z)<500);
      if(this.patrolT<=0 && this.cops.length<2){ this.spawnCop('patrol',140,320); this.patrolT=3; }
    }
    for(let i=this.cops.length-1;i>=0;i--){
      const c=this.cops[i], b=c.body;
      c.sees=this.sees(c, pur?140:55);
      stepBody(b,this.copDrive(c,dt),dt,this);
      this.staticCollide(b,b.L); this.settle(b,dt);
      const d=Math.hypot(b.x-p.x,b.z-p.z);
      if(pur && (d>380 || (c.fails>=3 && d>60))){ this.cops.splice(i,1); continue; }
      if(!pur && c.sees && speedOf(p)>25 && d<55) { this.startPursuit(1); break; }
    }
    if(!this.pursuit) return;
    const P=this.pursuit;
    P.t+=dt; P.hitCD-=dt;
    const seen=this.cops.some(c=>c.sees);
    const hidden=HIDEOUTS.some(h=>Math.hypot(h[0]-p.x,h[1]-p.z)<28);
    if(seen) P.found=true;
    // they were called to your position: you cannot 'escape' before anyone has had a chance to find you
    if(seen || (!P.found && P.t<25)){ P.state='chase'; P.lastX=p.x; P.lastZ=p.z; P.evade=Math.max(0,P.evade-dt*2); P.lost=0; }
    else { P.lost=(P.lost||0)+dt; if(P.lost>1.5){ if(P.state!=='search'){ P.state='search'; this.msg('OUT OF SIGHT: stay hidden','good'); } P.evade+=dt*(hidden?3:1); } }
    P.need=8+P.heat*2;
    if(P.evade>=P.need){ this.endPursuit(true); return; }
    if(P.state==='chase'){
      P.heatT+=dt;
      if(P.heatT>30 && P.heat<P.cap && !P.fromEvent) this.raiseHeat();
    }
    P.spawnT=(P.spawnT||0)+dt;
    if(P.spawnT>(P.state==='chase'?5:12) && this.cops.length<POLICE_COUNT[P.heat]){ this.spawnCop('chase',120,260,P.heat); P.spawnT=0; }
    const close=this.cops.some(c=>Math.hypot(c.body.x-p.x,c.body.z-p.z)<9 && Math.abs(c.body.y-p.y)<3);
    if(close && speedOf(p)<3.5) P.busted+=dt; else P.busted=Math.max(0,P.busted-dt*1.5);
    if(P.busted>=3){ this.endPursuit(false); return; }
    if(P.heat>=4){ P.blockT-=dt; if(P.blockT<=0){ this.roadblock(); P.blockT=P.heat===5?11:16; } }
  }
  raiseHeat(){ const P=this.pursuit; P.heat++; P.heatT=0; for(const c of this.cops) c.body.stats=POLICE_STATS(this.player.stats,P.heat); this.msg(`HEAT LEVEL ${P.heat}`,'bad'); this.sfx('siren'); }
  roadblock(){
    const p=this.player; if(speedOf(p)<10) return;
    const fx=p.vx/speedOf(p), fz=p.vz/speedOf(p), alongZ=Math.abs(fz)>Math.abs(fx);
    const line=LINES.reduce((a,l)=>Math.abs(l-(alongZ?p.x:p.z))<Math.abs(a-(alongZ?p.x:p.z))?l:a, LINES[0]);
    if(Math.abs(line-(alongZ?p.x:p.z))>halfW(line)+2 || p.y<-1 || p.y>7) return;
    const ahead=(alongZ?p.z:p.x)+Math.sign(alongZ?fz:fx)*130; if(Math.abs(ahead)>EDGE-20) return;
    this.blocks=[]; const w=halfW(line);
    for(const off of [-w+2.3, -w+7.4]){
      const x=alongZ?line+off:ahead, z=alongZ?ahead:line+off;
      const b=makeBody({...POLICE_STATS(p.stats,1),mass:2600},x,z,alongZ?Math.PI/2:0); b.L=4.6; b.y=groundHeight(x,z,0);
      this.blocks.push({body:b,life:18});
    }
    this.msg('ROADBLOCK AHEAD','bad');
  }
  endPursuit(escaped){
    const P=this.pursuit, p=this.player; if(!P) return;
    this.pursuit=null; this.blocks=[];
    for(const c of this.cops) c.mode='patrol';
    this.cops=[]; this.patrolT=25;
    if(escaped){
      const cash=1500*P.heat+Math.round(P.t*15), rep=50*P.heat;
      this.save.cash+=cash; this.save.rep+=rep; this.save.escapes++;
      this.msg(`ESCAPED! +$${cash.toLocaleString()}  +${rep} REP`,'good'); this.sfx('win');
    } else {
      const fine=Math.min(this.save.cash, 1000*P.heat);
      this.save.cash-=fine; this.msg(`BUSTED! Fine $${fine.toLocaleString()}`,'bad'); this.sfx('lose');
      p.vx=p.vz=0;
    }
    if(this.race && this.race.type==='escape') this.finishRace(escaped);
    this.persist();
  }
  // ---------------- racing ----------------
  startEvent(id,quick=false){
    const ev=EVENTS.find(e=>e.id===id); if(!ev) return false;
    if(this.pursuit){ this.pursuit=null; }
    this.cops=[]; this.blocks=[]; this.rivals=[]; this.traffic=[];
    const p=this.player, base=buildRoute(ev.pts,28);
    let route=base; const laps=ev.laps||1;
    if(laps>1) for(let l=1;l<laps;l++) route=route.concat(base.slice(1));
    const len=route.reduce((s,q,i)=>i?s+Math.hypot(q[0]-route[i-1][0],q[1]-route[i-1][1]):0,0);
    let yy=0; const ys=route.map(q=>yy=groundHeight(q[0],q[1],yy));
    // checkpoints every ~90 m and on every lap boundary
    const cps=[]; const per=base.length-1, gap=Math.max(1,Math.round(per/Math.max(1,Math.round(len/laps/90))));
    for(let l=0;l<laps;l++){ for(let i=gap;i<per-gap/2;i+=gap) cps.push(l*per+i); cps.push((l+1)*per); }
    const r=this.race={id,ev,quick,type:ev.type,route,ys,cps,laps,per,len,pi:0,cp:0,t:0,count:3.6,state:'countdown',pos:1,score:0,traps:[],finishers:[],par:ev.type==='timetrial'?Math.round(len/30):0};
    const h=Math.atan2(route[1][0]-route[0][0], route[1][1]-route[0][1]), fx=Math.sin(h), fz=Math.cos(h);
    const slot=k=>({x:route[0][0]-fx*(Math.floor(k/2)*8)+(-fz)*(k%2?3.6:-3.6), z:route[0][1]-fz*(Math.floor(k/2)*8)+fx*(k%2?3.6:-3.6)});
    const n=ev.rivals||0;
    for(let k=0;k<n;k++){
      const s=slot(k<1?0:k+1);
      const def=CARS[(CARS.indexOf(this.carDef)+[0,1,-1,2,0][k%5]+CARS.length)%CARS.length];
      const ps=p.stats, sk=ev.skill-(k*0.02);
      // each event has a minimum pace (so later events need upgrades); above it rivals track the player's car
      const tier=clamp((ev.skill-0.72)/0.25,0,1), f=0.82+0.16*tier-k*0.012;
      const top=Math.max(45+33*tier, ps.top*f), accel=Math.max(7+7*tier, ps.accel*f);
      const b=makeBody({top,accel,turbo:0,shift:.18,brake:Math.max(17+9*tier,ps.brake*f),grip:Math.max(14+9*tier,ps.grip*f),turn:1.1,nitroCap:100,mass:1450},s.x,s.z,h);
      b.L=def.L; b.y=groundHeight(s.x,s.z,0);
      this.rivals.push({body:b,def,pi:0,cp:0,skill:sk,name:['Viper','Blaze','Nyx','Razor','Ghost'][k],done:false,stuck:0,base:{top,accel}});
    }
    const s=ev.type==='escape'?{x:route[0][0],z:route[0][1]}:slot(n?1:0);
    this.place(p,s.x,s.z,h); p.nitro=p.stats.nitroCap;
    this.drift={score:0,mult:1,t:0,total:0};
    this.fillTraffic();
    if(ev.type==='escape') this.traffic=this.traffic.filter(t=>Math.hypot(t.body.x-p.x,t.body.z-p.z)>60);
    this.emit('racestart',{id});
    return true;
  }
  quitRace(){ this.race=null; this.rivals=[]; this.pursuit=null; this.cops=[]; this.blocks=[]; }
  updateRival(r,dt){
    const R=this.race, b=r.body, route=R.route;
    let inp={throttle:0,brake:r.done?1:0,steer:0};
    if(!r.done){
      r.pi=nearestIdx(route,r.pi,b.x,b.z);
      const sp=speedOf(b), look=Math.min(route.length-1, r.pi+Math.max(2,Math.round((5+sp*0.26)/6)));
      const [tx,tz]=route[look];
      const prog=this.progress(this.player,R.cp), mine=this.progress(b,r.cp);
      const band=clamp((prog-mine)/250000,-0.04,0.05);
      b.stats.top=r.base.top*(1+band); b.stats.accel=r.base.accel*(1+band);
      let want=routeSpeed(route,r.pi,b.x,b.z,b.stats,0.5+r.skill*0.32);
      inp=driveTo(b,tx,tz,want);
      if(b.vLong>25 && want>b.stats.top*0.95 && Math.abs(inp.steer)<0.15) inp.nitro=r.skill>0.8;
      if(r.rev>0){ r.rev-=dt; inp={brake:1,throttle:0,steer:-inp.steer}; }
      else if(sp<2){ r.stuck+=dt; if(r.stuck>1.5){ r.rev=0.9; r.stuck=0; r.fails=(r.fails||0)+1; } if(r.fails>2){ const a=route[r.pi],c=route[Math.min(route.length-1,r.pi+2)]; this.place(b,a[0],a[1],Math.atan2(c[0]-a[0],c[1]-a[1]),R.ys[r.pi]); r.fails=0; } }
      else r.stuck=0;
    }
    stepBody(b,inp,dt,this); this.staticCollide(b,b.L); this.settle(b,dt);
    if(!r.done && r.pi>=R.cps[r.cp]-1){ r.cp++; if(r.cp>=R.cps.length){ r.done=true; r.time=R.t; R.finishers.push(r.name); } }
  }
  progress(b,cp){
    const R=this.race, c=R.route[R.cps[Math.min(cp,R.cps.length-1)]];
    return cp*10000 - Math.hypot(c[0]-b.x,c[1]-b.z);
  }
  updateRace(dt){
    const R=this.race, p=this.player; if(!R||R.state==='done') return;
    if(R.state==='countdown'){
      const before=Math.ceil(R.count); R.count-=dt; const after=Math.ceil(R.count);
      if(before!==after){ if(after>0&&after<=3){ this.emit('count',{n:after}); this.sfx('beep'); } }
      if(R.count<=0){ R.state='racing'; this.emit('count',{n:0}); this.sfx('go');
        if(R.type==='escape') this.startPursuit(R.ev.heat,true); }
      return;
    }
    R.t+=dt;
    if(R.type==='drift'){
      R.score=this.drift.total+Math.round(this.drift.score*this.drift.mult);
      if(R.t>=R.ev.time) this.finishRace(R.score>=R.ev.target);
      return;
    }
    if(R.type==='escape') return;
    R.pi=nearestIdx(R.route,R.pi,p.x,p.z,4,14);
    const ci=R.cps[R.cp], c=R.route[ci];
    if(Math.hypot(c[0]-p.x,c[1]-p.z)<17 && Math.abs(p.y-R.ys[ci])<4){
      R.cp++; R.pi=Math.max(R.pi,ci);
      if(R.type==='speedtrap'){ const v=Math.round(kmh(speedOf(p))); if(R.cp%2===0||R.cp===R.cps.length){ R.traps.push(v); R.score=Math.round(R.traps.reduce((a,b)=>a+b,0)/R.traps.length); this.msg(`SPEED TRAP ${v} km/h`,'good'); this.sfx('camera'); } else this.sfx('cp'); }
      else this.sfx('cp');
      if(R.cp<R.cps.length && R.laps>1 && R.cps[R.cp-1]%R.per===0) this.msg(`LAP ${this.lap()} / ${R.laps}`);
      if(R.cp>=R.cps.length){
        const pos=R.finishers.length+1;
        if(R.type==='timetrial') this.finishRace(R.t<=R.par);
        else if(R.type==='speedtrap') this.finishRace(R.score>=R.ev.target);
        else this.finishRace(pos===1,pos);
        return;
      }
    }
    if(this.rivals.length){
      const mine=this.progress(p,R.cp);
      R.pos=1+this.rivals.filter(r=>r.done||this.progress(r.body,r.cp)>mine).length;
    }
  }
  lap(){ const R=this.race; if(!R) return 1; const prev=R.cp?R.cps[R.cp-1]:0; return Math.min(R.laps, Math.floor(prev/R.per)+1); }
  finishRace(won,pos){
    const R=this.race; if(!R||R.state==='done') return;
    R.state='done';
    const ev=R.ev;
    let share = won?1:0;
    if(pos) share=[1,0.5,0.25][pos-1]||0;
    const q=R.quick?0.25:1;
    const cash=Math.round(ev.cash*share*q), rep=Math.round((ev.rep*share+(share?0:10))*q);
    this.save.cash+=cash; this.save.rep+=rep;
    if(won&&!R.quick) this.save.wins[ev.id]=(this.save.wins[ev.id]||0)+1;
    const res={id:ev.id,name:ev.name,type:TYPE_LABEL[ev.type],won,pos:pos||null,time:R.t,score:R.score,target:ev.target||R.par||null,cash,rep};
    if(ev.type==='sprint'||ev.type==='circuit'||ev.type==='highway'||ev.type==='timetrial'){ if(!this.save.best[ev.id]||R.t<this.save.best[ev.id]) if(R.cp>=R.cps.length) this.save.best[ev.id]=Math.round(R.t*100)/100; }
    else if(ev.type!=='escape') this.save.best[ev.id]=Math.max(this.save.best[ev.id]||0,R.score);
    this.lastResult=res; this.emit('results',{res}); this.sfx(won?'win':'lose'); this.persist();
  }
  // ---------------- main step ----------------
  update(dt,input){
    this.time+=dt;
    const p=this.player, R=this.race;
    const frozen=R&&R.state==='countdown';
    let inp=input||{};
    if(R&&R.state==='done') inp={brake:speedOf(p)>1?1:0};
    if(frozen){ p.rpm+=(((inp.throttle)?6500:1000)-p.rpm)*Math.min(1,dt*6); }
    else { const was=p.nitroOn, g=p.gear; stepBody(p,inp,dt,this);
      if(p.nitroOn&&!was) this.sfx('nitro'); if(p.gear!==g) this.sfx('shift'); }
    const impact=this.staticCollide(p,p.L); if(impact) this.damage(impact);
    this.settle(p,dt);
    this.updateTraffic(dt);
    if(!frozen) for(const r of this.rivals) this.updateRival(r,dt);
    this.updatePolice(dt);
    this.blocks=this.blocks.filter(b=>(b.life-=dt)>0);
    this.carCollisions(dt);
    this.nearMiss(dt);
    this.driftScore(dt);
    this.updateRace(dt);
    this.worldChecks(dt);
  }
  carCollisions(){
    const p=this.player;
    for(const t of this.traffic){
      const v=hitCar(p,p.L,t.body,t.body.L);
      if(v>1){ if(t.knock<=0) t.body.yaw=(this.R()-.5)*3; t.knock=Math.max(t.knock,3); this.damage(v*0.8);
        if(!this.pursuit && !this.race && v>6 && this.cops.some(c=>c.sees)) this.startPursuit(1); }
    }
    for(const c of this.cops){
      const v=hitCar(p,p.L,c.body,c.body.L);
      if(v>2){ this.damage(v*0.45);
        if(!this.pursuit && !this.race) this.startPursuit(1);
        else if(this.pursuit && this.pursuit.hitCD<=0 && v>7){ this.pursuit.hits++; this.pursuit.hitCD=2; if(this.pursuit.hits%3===0 && this.pursuit.heat<this.pursuit.cap) this.raiseHeat(); } }
      for(const o of this.cops) if(o!==c) hitCar(c.body,4.6,o.body,4.6);
    }
    for(const b of this.blocks){ const x=b.body.x,z=b.body.z, v=hitCar(p,p.L,b.body,4.6); if(v>2) this.damage(v*0.7); for(const c of this.cops) hitCar(c.body,4.6,b.body,4.6); b.body.x=lerp(x,b.body.x,0.5); b.body.z=lerp(z,b.body.z,0.5); b.body.vx=b.body.vz=0; }
    for(const r of this.rivals){
      const v=hitCar(p,p.L,r.body,r.body.L); if(v>3) this.damage(v*0.35);
      for(const o of this.rivals) if(o!==r) hitCar(r.body,r.body.L,o.body,o.body.L);
    }
  }
  nearMiss(){
    const p=this.player; if(speedOf(p)<22) return;
    for(const t of this.traffic){
      const b=t.body; if(t.knock>0||Math.abs(b.y-p.y)>2) continue;
      const dx=b.x-p.x, dz=b.z-p.z; if(Math.abs(dx)>6||Math.abs(dz)>6) continue;
      const fx=Math.sin(p.h),fz=Math.cos(p.h), ahead=dx*fx+dz*fz, side=Math.abs(dx*-fz+dz*fx);
      if(Math.abs(ahead)<2 && side>2.1 && side<4.6 && !(this.nearCD.get(t)>this.time)){
        this.nearCD.set(t,this.time+4); p.nitro=Math.min(p.stats.nitroCap,p.nitro+14); this.msg('NEAR MISS +NITRO','nitro'); this.sfx('whoosh');
      }
    }
  }
  driftScore(dt){
    const p=this.player, d=this.drift, sp=speedOf(p);
    if(p.drifting && !(this.race&&this.race.state!=='racing')){
      // donuts on the spot earn little: points come from angle carried at speed
      const side=Math.sign(p.slip);
      if(side!==d.side){ d.side=side; d.turned=0; }
      d.turned+=Math.abs(p.yaw)*dt;
      const spin=d.turned>Math.PI*2?0.12:1; // endless circles stop paying: swing the other way
      d.score+=Math.min(Math.abs(p.slip),0.8)*Math.max(0,sp-6)*dt*11*spin; d.t=1.3; d.mult=Math.min(5,1+Math.floor(d.score/600));
      p.nitro=Math.min(p.stats.nitroCap,p.nitro+14*dt);
    } else if(d.score>0){
      d.t-=dt;
      if(d.t<=0){
        const pts=Math.round(d.score*d.mult); d.total+=pts; d.score=0; d.mult=1;
        if(!this.race && pts>=150){ const cash=Math.round(pts*0.15), rep=Math.round(pts/80); this.save.cash+=cash; this.save.rep+=rep; this.msg(`DRIFT ${pts}  +$${cash}  +${rep} REP`,'good'); this.persist(); }
        else this.msg(`DRIFT +${pts}`,'good');
      }
    }
  }
  worldChecks(dt){
    const p=this.player, v=kmh(speedOf(p));
    if(v>(this.topRun||0)) this.topRun=v;
    if(!this.race && v>200 && v>this.save.topSpeed+10){ this.save.topSpeed=Math.round(v); const cash=500; this.save.cash+=cash; this.save.rep+=15; this.msg(`SPEED RECORD ${Math.round(v)} km/h  +$${cash}`,'good'); this.persist(); }
    const z=districtAt(p.x,p.z);
    if(z!==this.zone){ this.zone=z; const d=DISTRICTS.find(q=>q.id===z); this.msg(this.save.rep>=d.rep?d.name.toUpperCase():`${d.name.toUpperCase()}: events need ${d.rep} REP`); }
    this.repairCD-=dt;
    if(!this.race && !this.pursuit && p.damage>1 && this.repairCD<=0 && speedOf(p)<6 && REPAIRS.some(r=>Math.hypot(r[0]-p.x,r[1]-p.z)<14)){
      const cost=Math.min(this.save.cash,Math.round(p.damage*20)); this.save.cash-=cost; p.damage=0; this.save.damage=0; this.repairCD=5; this.msg(`REPAIRED for $${cost}`,'good'); this.sfx('cp'); this.persist(); }
  }
  repair(){ const p=this.player, cost=Math.round(p.damage*20); if(cost>this.save.cash) return false; this.save.cash-=cost; p.damage=0; this.save.damage=0; this.persist(); return true; }
}
