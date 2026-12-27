// Deterministic city layout and static colliders (no rendering).
import {LINES,EDGE,halfW,RIVER,FLY,TUN,PARK,flyH,tunH} from './roads.js';
import {districtAt} from './data.js';
export const POLICE_STATIONS=[[-160,160],[480,-160]];
export const HIDEOUTS=[...PARK];
export const REPAIRS=[PARK[0],PARK[1],PARK[3]];
export function rng(seed){ return ()=>{ seed=(seed*16807)%2147483647; return (seed-1)/2147483646; }; }
export function makeCity(){
  const R=rng(987654), buildings=[], props=[], boxes=[];
  const box=(x0,x1,z0,z1,y0=-20,y1=300)=>boxes.push({x0,x1,z0,z1,y0,y1});
  for(let i=0;i<LINES.length-1;i++) for(let j=0;j<LINES.length-1;j++){
    const ax=LINES[i]+halfW(LINES[i])+5, bx=LINES[i+1]-halfW(LINES[i+1])-5;
    const az=LINES[j]+halfW(LINES[j])+5, bz=LINES[j+1]-halfW(LINES[j+1])-5;
    const cx=(LINES[i]+LINES[i+1])/2, cz=(LINES[j]+LINES[j+1])/2, d=districtAt(cx,cz);
    if(Math.abs(cz-RIVER.z)<1) continue;
    const special = PARK.some(p=>p[0]===cx&&p[1]===cz)?'park': POLICE_STATIONS.some(p=>p[0]===cx&&p[1]===cz)?'police':null;
    if(special==='park'){ props.push({t:'lot',x:cx,z:cz,w:bx-ax,d:bz-az});
      for(let k=0;k<5;k++) props.push({t:'parked',x:ax+14+k*18,z:az+8,c:R()});
      continue; }
    // split the block around the flyover / tunnel corridor
    let spans=[[ax,bx]];
    for(const c of [FLY,TUN]) if(c.x>ax && c.x<bx && cz>c.z0-80 && cz<c.z1+40) spans=[[ax,c.x-c.half-6],[c.x+c.half+6,bx]];
    for(const [sx0,sx1] of spans){
      const n = d==='residential'?3: d==='industrial'?2: special?1: 2+(R()<0.4?1:0);
      const nx = spans.length>1?Math.max(1,Math.floor(n/2)):n;
      const lw=(sx1-sx0)/nx, ld=(bz-az)/n;
      for(let u=0;u<nx;u++) for(let v=0;v<n;v++){
        const x=sx0+lw*(u+0.5), z=az+ld*(v+0.5);
        if(R()<(d==='residential'?0.12:0.08) && !special){ props.push({t:'tree',x,z}); box(x-.6,x+.6,z-.6,z+.6); continue; }
        let w,dp,h,kind;
        if(special){ w=Math.min(46,lw-6); dp=Math.min(30,ld-6); h=14; kind='police'; }
        else if(d==='residential'){ w=lw*(.45+R()*.2); dp=ld*(.45+R()*.2); h=5+R()*6; kind='house'; props.push({t:'tree',x:x+w/2+3,z:z+dp/2+2}); }
        else if(d==='industrial'){ w=lw*(.7+R()*.18); dp=ld*(.65+R()*.2); h=8+R()*9; kind='warehouse'; if(R()<.3) props.push({t:'chimney',x:x+w/4,z,h:h+14+R()*14}); if(R()<.6) props.push({t:'container',x:x-w/2-3,z,c:R()}); }
        else if(d==='waterfront'){ w=lw*(.6+R()*.25); dp=ld*(.6+R()*.25); h=12+R()*34; kind='mid'; }
        else { w=lw*(.62+R()*.26); dp=ld*(.62+R()*.26); const core=1-Math.min(1,Math.hypot(x,z)/520); h=18+R()*40+core*core*R()*150+core*30; kind='tower'; }
        w=Math.max(6,w); dp=Math.max(6,dp);
        buildings.push({x,z,w,d:dp,h,kind,tint:R()});
        box(x-w/2,x+w/2,z-dp/2,z+dp/2);
      }
    }
  }
  // river banks / water between the bridges
  for(let i=0;i<LINES.length-1;i++){
    box(LINES[i]+halfW(LINES[i]), LINES[i+1]-halfW(LINES[i+1]), RIVER.z-RIVER.half, RIVER.z+RIVER.half, -20, 40);
  }
  // outer barriers
  const E=EDGE+16;
  box(-E-40,-E,-E-40,E+40); box(E,E+40,-E-40,E+40); box(-E,E,-E-40,-E); box(-E,E,E,E+40);
  // flyover rails and pillars
  for(let z=FLY.z0+36; z<FLY.z1-36; z+=4){
    const h=flyH(z+2), lo=h<6?-3:h-1.2;
    for(const s of [-1,1]) box(FLY.x+s*(FLY.half+0.6)-0.35, FLY.x+s*(FLY.half+0.6)+0.35, z, z+4, lo, h+2);
  }
  const pillars=[];
  for(let z=FLY.z0+70; z<FLY.z1-40; z+=40){
    if(LINES.some(l=>Math.abs(z-l)<16)) continue;
    const h=flyH(z); if(h<6) continue;
    pillars.push({x:FLY.x,z,h}); box(FLY.x-.9,FLY.x+.9,z-.9,z+.9,-3,h-2);
  }
  // tunnel walls
  for(let z=TUN.z0+20; z<TUN.z1-20; z+=4){
    const covered = z+2>TUN.roof0 && z+2<TUN.roof1;
    for(const s of [-1,1]) box(TUN.x+s*(TUN.half+0.6)-0.4, TUN.x+s*(TUN.half+0.6)+0.4, z, z+4, TUN.depth-2, covered?-2.5:1.2);
  }
  return {buildings,props,boxes,pillars,hash:makeHash(boxes)};
}
export function makeHash(boxes,cell=40){
  const m=new Map(), k=(i,j)=>i*1000+j;
  for(const b of boxes) for(let i=Math.floor(b.x0/cell);i<=Math.floor(b.x1/cell);i++) for(let j=Math.floor(b.z0/cell);j<=Math.floor(b.z1/cell);j++){
    let a=m.get(k(i,j)); if(!a) m.set(k(i,j),a=[]); a.push(b); }
  return {
    near(x,z,r=4){ const out=new Set(); for(let i=Math.floor((x-r)/cell);i<=Math.floor((x+r)/cell);i++) for(let j=Math.floor((z-r)/cell);j<=Math.floor((z+r)/cell);j++){ const a=m.get(k(i,j)); if(a) for(const b of a) out.add(b); } return out; },
    blocked(ax,az,bx,bz){ const L=Math.hypot(bx-ax,bz-az), n=Math.ceil(L/4);
      for(let s=1;s<n;s++){ const x=ax+(bx-ax)*s/n, z=az+(bz-az)*s/n; const a=m.get(k(Math.floor(x/cell),Math.floor(z/cell))); if(a) for(const b of a) if(b.y1>50 && x>b.x0&&x<b.x1&&z>b.z0&&z<b.z1) return true; } return false; }
  };
}
