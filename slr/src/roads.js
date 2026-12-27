// Road network: grid lines, river bridges, one flyover, one tunnel. Pure maths, no rendering.
import {clamp} from './physics.js';
export const LINES=[]; for(let i=0;i<10;i++) LINES.push(-720+160*i);
export const EDGE=720;
export const halfW = c => Math.abs(c)===EDGE?15:(c===80||c===-80?11:9);
export const RIVER={z:320, half:30, ramp:70, h:6};
export const FLY={x:0, z0:-400, z1:240, h:8, off:44, ramp:130, half:7};
export const TUN={x:320, z0:-400, z1:240, depth:-7, off:30, ramp:115, half:8, roof0:-310, roof1:150};
export const PARK=[[-480,-480],[480,480],[-160,-640],[160,-160]];
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
export const bridgeH = z => { const d=Math.abs(z-RIVER.z); return d>=RIVER.ramp?0:RIVER.h*smooth((RIVER.ramp-d)/(RIVER.ramp-RIVER.half)); };
const spanH=(z,o,v)=> v*smooth((Math.min(z-o.z0,o.z1-z)-o.off)/(o.ramp-o.off));
export const flyH = z => spanH(z,FLY,FLY.h);
export const tunH = z => spanH(z,TUN,TUN.depth);
export const inFly=(x,z)=>Math.abs(x-FLY.x)<=FLY.half && z>FLY.z0 && z<FLY.z1;
export const inTun=(x,z)=>Math.abs(x-TUN.x)<=TUN.half && z>TUN.z0 && z<TUN.z1;
// height of the surface a body at height y is standing on
export function groundHeight(x,z,y){
  if(inTun(x,z)){
    const t=tunH(z);
    const covered = z>TUN.roof0 && z<TUN.roof1;
    if(covered && y>t+3.5) return 0;
    return t;
  }
  let g=bridgeH(z);
  if(inFly(x,z)){ const f=flyH(z); if(f<=y+1.2 && f>g) g=f; }
  return g;
}
export function onRoad(x,z){
  for(const c of LINES){ if(Math.abs(x-c)<=halfW(c) && Math.abs(z)<=EDGE+15) return true; if(Math.abs(z-c)<=halfW(c) && Math.abs(x)<=EDGE+15) return true; }
  return inFly(x,z)||inTun(x,z);
}
// graph
export const NODES=[], ADJ=[];
const idx=new Map();
function node(x,z){ const k=x+','+z; if(!idx.has(k)){ idx.set(k,NODES.length); NODES.push([x,z]); ADJ.push([]);} return idx.get(k); }
function link(a,b){ ADJ[a].push(b); ADJ[b].push(a); }
for(const z of LINES){
  const xs=[...LINES]; if(z===FLY.z0||z===FLY.z1){ xs.push(FLY.x, TUN.x); }
  xs.sort((a,b)=>a-b); for(let i=1;i<xs.length;i++) link(node(xs[i-1],z),node(xs[i],z));
}
for(const x of LINES) for(let i=1;i<LINES.length;i++) link(node(x,LINES[i-1]),node(x,LINES[i]));
link(node(FLY.x,FLY.z0),node(FLY.x,FLY.z1));
link(node(TUN.x,TUN.z0),node(TUN.x,TUN.z1));
export function nearestNode(x,z){
  let best=0,bd=1e18; for(let i=0;i<NODES.length;i++){ const d=(NODES[i][0]-x)**2+(NODES[i][1]-z)**2; if(d<bd){bd=d;best=i;} } return best;
}
export function nearestRoadPoint(x,z){
  let best=null,bd=1e18;
  for(let a=0;a<NODES.length;a++) for(const b of ADJ[a]){ if(b<a) continue;
    const [ax,az]=NODES[a],[bx,bz]=NODES[b];
    if((ax===FLY.x&&bx===FLY.x)||(ax===TUN.x&&bx===TUN.x)) continue;
    const dx=bx-ax,dz=bz-az,t=clamp(((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz),0,1);
    const px=ax+dx*t,pz=az+dz*t,d=(px-x)**2+(pz-z)**2;
    if(d<bd){bd=d;best={x:px,z:pz,h:Math.atan2(dx,dz)};}
  }
  return best;
}
export function findPath(a,b){
  const g=new Map([[a,0]]), from=new Map(), open=[a], done=new Set();
  const h=i=>Math.hypot(NODES[i][0]-NODES[b][0],NODES[i][1]-NODES[b][1]);
  while(open.length){
    let bi=0; for(let i=1;i<open.length;i++) if(g.get(open[i])+h(open[i])<g.get(open[bi])+h(open[bi])) bi=i;
    const c=open.splice(bi,1)[0]; if(c===b) break; done.add(c);
    for(const n of ADJ[c]){ if(done.has(n)) continue;
      const ng=g.get(c)+Math.hypot(NODES[n][0]-NODES[c][0],NODES[n][1]-NODES[c][1]);
      if(!g.has(n)||ng<g.get(n)){ if(!g.has(n)) open.push(n); g.set(n,ng); from.set(n,c); } }
  }
  const p=[b]; while(p[0]!==a && from.has(p[0])) p.unshift(from.get(p[0])); return p;
}
// round the corners of a polyline and resample every ~6 m
export function buildRoute(pts,R=18){
  const loop=pts.length>2 && pts[0][0]===pts.at(-1)[0] && pts[0][1]===pts.at(-1)[1];
  const P=loop?pts.slice(0,-1):pts, n=P.length, raw=[];
  const at=i=>P[(i+n)%n];
  for(let i=0;i<n;i++){
    const c=at(i);
    if(!loop && (i===0||i===n-1)){ raw.push(c); continue; }
    const p=at(i-1), q=at(i+1);
    const l1=Math.hypot(p[0]-c[0],p[1]-c[1]), l2=Math.hypot(q[0]-c[0],q[1]-c[1]);
    const r=Math.min(R,l1/2,l2/2);
    const a=[c[0]+(p[0]-c[0])/l1*r, c[1]+(p[1]-c[1])/l1*r], b=[c[0]+(q[0]-c[0])/l2*r, c[1]+(q[1]-c[1])/l2*r];
    for(let k=0;k<=6;k++){ const t=k/6,u=1-t; raw.push([u*u*a[0]+2*u*t*c[0]+t*t*b[0], u*u*a[1]+2*u*t*c[1]+t*t*b[1]]); }
  }
  if(loop) raw.push(raw[0]);
  const out=[];
  for(let i=1;i<raw.length;i++){
    const [ax,az]=raw[i-1],[bx,bz]=raw[i], L=Math.hypot(bx-ax,bz-az), k=Math.max(1,Math.round(L/6));
    if(L<0.01) continue;
    for(let j=0;j<k;j++) out.push([ax+(bx-ax)*j/k, az+(bz-az)*j/k]);
  }
  out.push(raw.at(-1));
  return out;
}
