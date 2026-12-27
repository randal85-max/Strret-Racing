import {LINES,EDGE,halfW,RIVER,FLY,TUN} from './roads.js';
import {HIDEOUTS,REPAIRS,POLICE_STATIONS} from './city.js';
import {EVENTS,eventUnlocked} from './data.js';
import {speedOf} from './physics.js';
const $=id=>document.getElementById(id);
const fmt=t=>`${Math.floor(t/60)}:${(t%60).toFixed(2).padStart(5,'0')}`;
export class Hud{
  constructor(){
    this.speedo=$('speedo').getContext('2d'); this.map=$('minimap').getContext('2d');
    const S=this.S=.5, size=(EDGE+60)*2*S, c=this.base=document.createElement('canvas'); c.width=c.height=size; const x=c.getContext('2d');
    x.fillStyle='#0b1020'; x.fillRect(0,0,size,size);
    const P=v=>(v+EDGE+60)*S;
    x.fillStyle='#123a5c'; x.fillRect(P(-EDGE),P(RIVER.z-RIVER.half),EDGE*2*S,RIVER.half*2*S);
    x.strokeStyle='#59627d';
    for(const l of LINES){ x.lineWidth=halfW(l)*2*S*.8; x.beginPath(); x.moveTo(P(l),P(-EDGE)); x.lineTo(P(l),P(EDGE)); x.moveTo(P(-EDGE),P(l)); x.lineTo(P(EDGE),P(l)); x.stroke(); }
    x.lineWidth=5; x.strokeStyle='#ff2bd6'; x.beginPath(); x.moveTo(P(FLY.x),P(FLY.z0)); x.lineTo(P(FLY.x),P(FLY.z1)); x.stroke();
    x.strokeStyle='#ff9a2e'; x.setLineDash([6,4]); x.beginPath(); x.moveTo(P(TUN.x),P(TUN.z0)); x.lineTo(P(TUN.x),P(TUN.z1)); x.stroke();
    this.P=P;
  }
  minimap(g){
    const x=this.map, p=g.player, W=200, z=1.05, S=this.S, P=this.P;
    x.save(); x.clearRect(0,0,W,W); x.beginPath(); x.arc(100,100,98,0,7); x.clip(); x.fillStyle='#070a14'; x.fillRect(0,0,W,W);
    x.translate(100,100); x.rotate(p.h-Math.PI); x.scale(z/S*.5,z/S*.5); x.translate(-P(p.x),-P(p.z));
    x.drawImage(this.base,0,0);
    const dot=(wx,wz,col,r=4)=>{ x.fillStyle=col; x.beginPath(); x.arc(P(wx),P(wz),r*S/z*2,0,7); x.fill(); };
    const R=g.race;
    if(R && R.type!=='escape' && R.state!=='done'){ x.strokeStyle='#00f0ff'; x.lineWidth=4; x.beginPath(); for(let i=R.pi;i<Math.min(R.route.length,R.pi+80);i++){ const q=R.route[i]; i===R.pi?x.moveTo(P(q[0]),P(q[1])):x.lineTo(P(q[0]),P(q[1])); } x.stroke(); const c=R.route[R.cps[Math.min(R.cp,R.cps.length-1)]]; dot(c[0],c[1],'#fff',5); }
    else if(!R){ for(const e of EVENTS) if(eventUnlocked(e,g.save.rep)) dot(e.pts[0][0],e.pts[0][1],'#ffe600',4); }
    for(const h of HIDEOUTS) dot(h[0],h[1],g.pursuit?'rgba(57,255,20,.85)':'rgba(57,255,20,.35)',g.pursuit?9:5);
    for(const h of REPAIRS) dot(h[0],h[1],'#39ff14',2.5);
    for(const h of POLICE_STATIONS) dot(h[0],h[1],'#3d8bff',5);
    for(const t of g.traffic) dot(t.body.x,t.body.z,'#8a93a8',2);
    for(const r of g.rivals) dot(r.body.x,r.body.z,'#ff8a00',4);
    const flash=Math.floor(g.time*6)%2;
    for(const c of g.cops) dot(c.body.x,c.body.z,c.mode==='patrol'?'#3d8bff':flash?'#ff2233':'#2b6bff',4.5);
    for(const b of g.blocks) dot(b.body.x,b.body.z,'#ff2233',4);
    x.restore();
    x.fillStyle='#fff'; x.beginPath(); x.moveTo(100,90); x.lineTo(107,109); x.lineTo(100,105); x.lineTo(93,109); x.closePath(); x.fill();
  }
  gauge(g){
    const x=this.speedo, p=g.player, kmh=Math.round(speedOf(p)*3.6), cx=130, cy=130;
    x.clearRect(0,0,260,260);
    x.fillStyle='rgba(6,9,20,.72)'; x.beginPath(); x.arc(cx,cy,126,0,7); x.fill();
    const a0=Math.PI*.75, a1=Math.PI*2.25, r=p.rpm/8500;
    x.lineCap='butt'; x.lineWidth=14; x.strokeStyle='#1d2440'; x.beginPath(); x.arc(cx,cy,110,a0,a1); x.stroke();
    x.strokeStyle=p.rpm>7200?'#ff2b4a':'#00e5ff'; x.beginPath(); x.arc(cx,cy,110,a0,a0+(a1-a0)*Math.min(1,r)); x.stroke();
    x.fillStyle='#7f8ab0'; x.font='12px Segoe UI,sans-serif'; x.textAlign='center';
    for(let i=0;i<=8;i++){ const a=a0+(a1-a0)*i*1000/8500; x.fillText(i,cx+Math.cos(a)*92,cy+Math.sin(a)*92+4); }
    x.lineWidth=9; x.strokeStyle='#1d2440'; x.beginPath(); x.arc(cx,cy,75,a0,a1); x.stroke();
    const n=p.nitro/p.stats.nitroCap; x.strokeStyle=p.nitroOn?'#ffffff':'#3b7bff'; x.beginPath(); x.arc(cx,cy,75,a0,a0+(a1-a0)*n); x.stroke();
    x.fillStyle='#fff'; x.font='italic 800 54px Segoe UI,sans-serif'; x.fillText(kmh,cx,cy+8);
    x.font='13px Segoe UI,sans-serif'; x.fillStyle='#7f8ab0'; x.fillText('km/h',cx,cy+28);
    x.font='800 30px Segoe UI,sans-serif'; x.fillStyle='#ffe600'; x.fillText(p.reversing?'R':kmh<1?'N':p.gear,cx,cy+66);
    x.font='11px Segoe UI,sans-serif'; x.fillStyle='#3b7bff'; x.fillText('NITRO '+Math.round(n*100)+'%',cx,cy+92); x.fillStyle='#7f8ab0'; x.fillText('RPM x1000',cx,cy-36);
  }
  update(g){
    this.gauge(g); this.minimap(g);
    const R=g.race, P=g.pursuit, p=g.player;
    $('cash').textContent='$'+g.save.cash.toLocaleString(); $('rep').textContent=g.save.rep.toLocaleString()+' REP';
    $('heat').innerHTML=[1,2,3,4,5].map(i=>`<i class="${P&&i<=P.heat?'on':''}">★</i>`).join('');
    const box=$('racebox');
    box.style.display=R?'block':'none';
    if(R){
      $('pos').textContent=R.rivals===0||!g.rivals.length?R.ev.name:`POS ${R.pos}/${g.rivals.length+1}`;
      $('lap').textContent=R.laps>1?`LAP ${g.lap()}/${R.laps}`:R.type==='drift'?'DRIFT CHALLENGE':R.type==='escape'?'POLICE ESCAPE':R.type.toUpperCase();
      $('timer').textContent=R.type==='drift'?fmt(Math.max(0,R.ev.time-R.t)):fmt(R.t);
      let goal='';
      if(R.type==='drift') goal=`SCORE ${R.score} / ${R.ev.target}`;
      else if(R.type==='timetrial') goal=`TARGET ${fmt(R.par)}`;
      else if(R.type==='speedtrap') goal=`AVG ${R.score||0} / ${R.ev.target} km/h`;
      if(R.type!=='drift'&&R.type!=='escape'&&R.cp<R.cps.length){ const c=R.route[R.cps[R.cp]]; goal+=(goal?' · ':'')+`CP ${R.cp+1}/${R.cps.length}  ${Math.round(Math.hypot(c[0]-p.x,c[1]-p.z))} m`; }
      $('goal').textContent=goal;
    }
    const pb=$('pursuit');
    pb.style.display=P?'block':'none';
    if(P){ $('pstate').textContent=P.busted>.3?'BUSTING - MOVE!':P.state==='search'?'EVADING':'PURSUIT';
      const v=P.busted>.3?P.busted/3:P.evade/(P.need||10); const bar=$('pbar'); bar.style.width=Math.min(100,v*100)+'%'; bar.style.background=P.busted>.3?'#ff2b4a':'#39ff14'; }
    $('dmgfill').style.width=p.damage+'%'; $('dmgtxt').textContent=`DAMAGE ${Math.round(p.damage)}%`;
    const d=g.drift, dr=$('drift'); dr.style.opacity=d.score>20?1:0; dr.textContent=`DRIFT ${Math.round(d.score)}  x${d.mult}`;
  }
}
export {fmt};
