import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {LINES,EDGE,halfW,RIVER,FLY,TUN,PARK,bridgeH,flyH,tunH,NODES} from './roads.js';
import {REPAIRS,POLICE_STATIONS,rng} from './city.js';
import {districtAt,EVENTS,eventUnlocked} from './data.js';
import {glowTex,trafficGeometry} from './carmesh.js';

const tex=(w,h,draw,repeat=true)=>{ const c=document.createElement('canvas'); c.width=w; c.height=h; draw(c.getContext('2d'),w,h); const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; if(repeat){ t.wrapS=t.wrapT=THREE.RepeatWrapping; } t.anisotropy=8; return t; };
function asphalt(x,w,h,R){ x.fillStyle='#2b2d32'; x.fillRect(0,0,w,h); for(let i=0;i<w*h/9;i++){ const v=30+R()*38|0; x.fillStyle=`rgb(${v},${v},${v+4})`; x.fillRect(R()*w,R()*h,1.6,1.6); } }

class Quads{ // indexed quad soup builder
  constructor(){ this.p=[]; this.u=[]; this.c=[]; this.i=[]; }
  quad(a,b,c,d,uv,col){ const n=this.p.length/3; this.p.push(...a,...b,...c,...d); this.u.push(...uv); const k=col||[1,1,1]; for(let j=0;j<4;j++) this.c.push(...k); this.i.push(n,n+1,n+2,n,n+2,n+3); }
  box(x,y0,z,w,h,d,col,uw=1,uh=1,top=null){
    const x0=x-w/2,x1=x+w/2,z0=z-d/2,z1=z+d/2,y1=y0+h, U=(a,b)=>[0,0,a/uw,0,a/uw,b/uh,0,b/uh];
    this.quad([x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1],U(w,h),col); this.quad([x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0],U(w,h),col);
    this.quad([x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1],U(d,h),col); this.quad([x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0],U(d,h),col);
    (top||this).quad([x0,y1,z1],[x1,y1,z1],[x1,y1,z0],[x0,y1,z0],U(w,d),col);
  }
  geo(){ const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(this.p,3)); g.setAttribute('uv',new THREE.Float32BufferAttribute(this.u,2)); g.setAttribute('color',new THREE.Float32BufferAttribute(this.c,3)); g.setIndex(this.i); g.computeVertexNormals(); g.computeBoundingSphere(); return g; }
  mesh(mat,parent){ if(!this.i.length) return null; const m=new THREE.Mesh(this.geo(),mat); parent.add(m); return m; }
}
const hsl=(h,s,l)=>new THREE.Color().setHSL(h,s,l).toArray();

export class World{
  constructor(scene,city){
    this.scene=scene; this.city=city; const R=this.R=rng(777);
    this.root=new THREE.Group(); scene.add(this.root);
    this.details=[];
    this.textures(); this.ground(); this.roads(); this.buildings(); this.furniture(); this.structures(); this.people(); this.sky(); this.rain(); this.trafficMeshes(); this.markers();
  }
  textures(){
    const R=this.R;
    const road=(yellow,lanes)=>tex(256,512,(x,w,h)=>{ asphalt(x,w,h,R); x.fillStyle='#d8d8d8'; x.fillRect(8,0,4,h); x.fillRect(w-12,0,4,h);
      x.fillStyle=yellow; x.fillRect(w/2-7,0,4,h); x.fillRect(w/2+3,0,4,h); x.fillStyle='#cfcfcf'; for(let k=1;k<lanes;k++) for(const s of [-1,1]){ const px=w/2+s*k*(w/2-10)/lanes; for(let y=0;y<h;y+=128) x.fillRect(px-2,y,4,64); }
      x.fillStyle='rgba(0,0,0,.22)'; for(const u of [.18,.34,.66,.82]) x.fillRect(u*w-8,0,16,h); });
    this.roadTex=road('#d9a21b',2); this.hwTex=road('#e8e8e8',3);
    this.crossTex=tex(256,256,(x,w,h)=>{ asphalt(x,w,h,R); x.fillStyle='rgba(225,225,225,.8)'; for(let i=26;i<w-30;i+=26){ x.fillRect(i,4,13,30); x.fillRect(i,h-34,13,30); x.fillRect(4,i,30,13); x.fillRect(w-34,i,30,13); } },false);
    const facade=(cols,rows,lit,frame)=>{ const seed=R()*9999|0||1; const day=tex(256,256,(x,w,h)=>{ x.fillStyle=frame; x.fillRect(0,0,w,h); const r=rng(seed); for(let i=0;i<cols;i++) for(let j=0;j<rows;j++){ const v=r(); x.fillStyle=`rgb(${40+v*50|0},${60+v*60|0},${85+v*70|0})`; x.fillRect(i*w/cols+5,j*h/rows+6,w/cols-10,h/rows-11); } });
      const night=tex(256,256,(x,w,h)=>{ x.fillStyle='#000'; x.fillRect(0,0,w,h); const r=rng(seed+5); for(let i=0;i<cols;i++) for(let j=0;j<rows;j++){ const v=r(); if(v<lit){ x.fillStyle=['#ffd98a','#fff1c9','#9fd6ff','#ffb765'][r()*4|0]; x.fillRect(i*w/cols+5,j*h/rows+6,w/cols-10,h/rows-11); } } });
      return new THREE.MeshStandardMaterial({map:day,emissiveMap:night,emissive:0xffffff,emissiveIntensity:1,vertexColors:true,roughness:.55,metalness:.25}); };
    this.facades={tower:facade(8,8,.34,'#8b93a3'),mid:facade(6,6,.4,'#a89f94'),house:facade(3,2,.55,'#d8cfc2'),warehouse:facade(6,2,.2,'#9a958c'),police:facade(8,3,.8,'#d5dbe8')};
    this.plain=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.85});
  }
  ground(){
    const xs=new Set(), zs=new Set(); const E=1100;
    for(let v=-E;v<=E;v+=20){ xs.add(v); zs.add(v); }
    for(const l of LINES){ xs.add(l-halfW(l)); xs.add(l+halfW(l)); }
    xs.add(TUN.x-TUN.half-.8); xs.add(TUN.x+TUN.half+.8); zs.add(TUN.z0+TUN.off); zs.add(TUN.z1-TUN.off); zs.add(TUN.roof0); zs.add(TUN.roof1); zs.add(RIVER.z-RIVER.half); zs.add(RIVER.z+RIVER.half);
    for(let z=RIVER.z-RIVER.ramp;z<=RIVER.z+RIVER.ramp;z+=5) zs.add(z);
    const X=[...xs].sort((a,b)=>a-b), Z=[...zs].sort((a,b)=>a-b), q=new Quads(), bank=new Quads();
    const col={downtown:[.12,.13,.16],residential:[.08,.17,.07],industrial:[.14,.12,.095],waterfront:[.16,.155,.14],highway:[.12,.17,.1]};
    for(let i=1;i<X.length;i++) for(let j=1;j<Z.length;j++){
      const x0=X[i-1],x1=X[i],z0=Z[j-1],z1=Z[j],cx=(x0+x1)/2,cz=(z0+z1)/2;
      if(Math.abs(cx-TUN.x)<TUN.half+.8 && cz>TUN.z0+TUN.off && cz<TUN.z1-TUN.off && !(cz>TUN.roof0&&cz<TUN.roof1)) continue;
      const water=Math.abs(cz-RIVER.z)<RIVER.half && !LINES.some(l=>Math.abs(cx-l)<halfW(l)) && Math.abs(cx)<EDGE+40;
      const y0=bridgeH(z0)-.03,y1=bridgeH(z1)-.03;
      if(!water) q.quad([x0,y0,z1===z0?z0:z0],[x0,y1,z1],[x1,y1,z1],[x1,y0,z0],[0,0,0,1,1,1,1,0],col[districtAt(cx,cz)]);
      else { // embankment walls
        if(Math.abs(z0-(RIVER.z-RIVER.half))<.1) bank.quad([x0,-4,z0],[x1,-4,z0],[x1,RIVER.h,z0],[x0,RIVER.h,z0],[0,0,1,0,1,1,0,1],[.3,.3,.32]);
        if(Math.abs(z1-(RIVER.z+RIVER.half))<.1) bank.quad([x1,-4,z1],[x0,-4,z1],[x0,RIVER.h,z1],[x1,RIVER.h,z1],[0,0,1,0,1,1,0,1],[.3,.3,.32]);
      }
    }
    q.mesh(this.plain,this.root).receiveShadow=true; bank.mesh(new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.9}),this.root);
    this.waterMat=new THREE.MeshStandardMaterial({color:0x0a2a3f,metalness:.9,roughness:.12});
    const w=new THREE.Mesh(new THREE.PlaneGeometry(2*EDGE+80,RIVER.half*2),this.waterMat); w.rotation.x=-Math.PI/2; w.position.set(0,-2,RIVER.z); this.root.add(w);
  }
  roads(){
    const mk=map=>new THREE.MeshStandardMaterial({map,roughness:.92,metalness:.02,vertexColors:true,side:THREE.DoubleSide});
    this.roadMats=[mk(this.roadTex),mk(this.hwTex),mk(this.crossTex)];
    const q=[new Quads(),new Quads(),new Quads()];
    const strip=(alongZ,c,a,b,w,quads,hfn,lift=0.02)=>{
      const n=Math.max(1,Math.ceil((b-a)/6));
      for(let k=0;k<n;k++){ const s0=a+(b-a)*k/n,s1=a+(b-a)*(k+1)/n, h0=hfn(s0)+lift,h1=hfn(s1)+lift, v0=s0/32,v1=s1/32, uv=[0,v0,1,v0,1,v1,0,v1];
        if(alongZ) quads.quad([c-w,h0,s0],[c+w,h0,s0],[c+w,h1,s1],[c-w,h1,s1],uv);
        else quads.quad([s0,h0,c+w],[s0,h0,c-w],[s1,h1,c-w],[s1,h1,c+w],uv); }
    };
    this.strip=strip;
    for(const l of LINES){
      const w=halfW(l), hi=Math.abs(l)===EDGE?1:0;
      for(let i=1;i<LINES.length;i++){
        const a=LINES[i-1]+halfW(LINES[i-1]), b=LINES[i]-halfW(LINES[i]);
        strip(true,l,a,b,w,q[hi],bridgeH);
        strip(false,l,a,b,w,q[hi],()=>bridgeH(l),.025);
      }
      for(const m of LINES){ const W=halfW(m), y=bridgeH(m)+.03;
        q[2].quad([l-w,y,m+W],[l+w,y,m+W],[l+w,y,m-W],[l-w,y,m-W],[0,0,1,0,1,1,0,1]); }
    }
    q.forEach((b,i)=>{ const m=b.mesh(this.roadMats[i],this.root); m.receiveShadow=true; });
  }
  buildings(){
    const R=this.R, chunks=new Map();
    const get=(x,z)=>{ const k=Math.floor(x/320)+','+Math.floor(z/320); if(!chunks.has(k)) chunks.set(k,{tower:new Quads(),mid:new Quads(),house:new Quads(),warehouse:new Quads(),police:new Quads(),roof:new Quads()}); return chunks.get(k); };
    const dims={tower:[24,28],mid:[18,20],house:[8,6],warehouse:[24,9],police:[24,12]};
    const signs=[];
    for(const b of this.city.buildings){
      const c=get(b.x,b.z), base=bridgeH(b.z)-.5, [uw,uh]=dims[b.kind];
      const col=b.kind==='house'?hsl(b.tint,.35,.62):b.kind==='warehouse'?hsl(.05+b.tint*.1,.25,.5):b.kind==='mid'?hsl(b.tint,.2,.66):b.kind==='police'?[1,1,1.1]:hsl(.55+b.tint*.15,.18,.55+b.tint*.3);
      const roofCol=b.kind==='house'?hsl(.02+b.tint*.05,.55,.3):[.14,.15,.18];
      const top={quad:(a,q,d,e,uv)=>c.roof.quad(a,q,d,e,uv,roofCol)};
      if(b.kind==='house'){
        c.house.box(b.x,base,b.z,b.w,b.h,b.d,col,uw,uh,top);
        const y=base+b.h, x0=b.x-b.w/2-.4,x1=b.x+b.w/2+.4,z0=b.z-b.d/2-.4,z1=b.z+b.d/2+.4, peak=y+Math.min(3.4,b.d*.3);
        c.roof.quad([x0,y,z1],[x1,y,z1],[x1,peak,b.z],[x0,peak,b.z],[0,0,1,0,1,1,0,1],roofCol); c.roof.quad([x1,y,z0],[x0,y,z0],[x0,peak,b.z],[x1,peak,b.z],[0,0,1,0,1,1,0,1],roofCol);
      } else if(b.kind==='tower' && b.h>90){
        c.tower.box(b.x,base,b.z,b.w,b.h*.66,b.d,col,uw,uh,top);
        c.tower.box(b.x,base+b.h*.66,b.z,b.w*.72,b.h*.34,b.d*.72,col,uw,uh,top);
        c.roof.box(b.x,base+b.h,b.z,.6,14,.6,[.3,.3,.35]);
        if(b.tint>.5) signs.push({x:b.x,y:base+b.h*.66+.6,z:b.z,w:b.w,d:b.d,c:b.tint});
      } else {
        c[b.kind].box(b.x,base,b.z,b.w,b.h,b.d,col,uw,uh,top);
        c.roof.box(b.x+b.w*.2,base+b.h,b.z-b.d*.15,b.w*.25,2.2,b.d*.2,[.2,.2,.23]);
        if(b.kind==='tower'&&b.tint>.72) signs.push({x:b.x,y:base+Math.min(b.h*.8,30),z:b.z,w:b.w,d:b.d,c:b.tint});
      }
    }
    const roofMat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.8,side:THREE.DoubleSide});
    for(const c of chunks.values()) for(const k in c){ const m=c[k].mesh(k==='roof'?roofMat:this.facades[k],this.root); if(m){ m.castShadow=true; m.receiveShadow=true; } }
    // neon signage
    const words=['NITRO','APEX','TURBO','DRIFT','HOTEL','24/7','RACE','SLR','MOTORS','NEON'];
    const mats=words.map((w,i)=>new THREE.MeshBasicMaterial({map:tex(256,64,(x)=>{ x.fillStyle='#07070d'; x.fillRect(0,0,256,64); const c=['#00f0ff','#ff2bd6','#ffe600','#39ff14'][i%4]; x.strokeStyle=c; x.lineWidth=4; x.strokeRect(4,4,248,56); x.fillStyle=c; x.font='bold 40px sans-serif'; x.textAlign='center'; x.textBaseline='middle'; x.fillText(w,128,34); },false)}));
    signs.forEach((s,i)=>{ const g=new THREE.PlaneGeometry(Math.min(14,s.w*.6),Math.min(14,s.w*.6)/4);
      for(const [dx,dz,ry] of [[0,s.d/2+.3,0],[0,-s.d/2-.3,Math.PI]]){ const m=new THREE.Mesh(g,mats[i%mats.length]); m.position.set(s.x+dx,s.y,s.z+dz); m.rotation.y=ry; this.root.add(m); } });
  }
  inst(geo,mat,list,fn){
    const m=new THREE.InstancedMesh(geo,mat,Math.max(1,list.length)); const d=new THREE.Object3D();
    list.forEach((it,i)=>{ d.position.set(0,0,0); d.rotation.set(0,0,0); d.scale.set(1,1,1); fn(d,it,i); d.updateMatrix(); m.setMatrixAt(i,d.matrix); });
    m.count=list.length; this.root.add(m); m.computeBoundingSphere(); return m;
  }
  chunked(geo,mat,list,fn,detail){
    const g=new Map(); for(const it of list){ const k=Math.floor(it.x/400)+','+Math.floor(it.z/400); if(!g.has(k)) g.set(k,[]); g.get(k).push(it); }
    for(const l of g.values()){ const m=this.inst(geo,mat,l,fn); if(detail) this.details.push({m,x:l.reduce((a,b)=>a+b.x,0)/l.length,z:l.reduce((a,b)=>a+b.z,0)/l.length,r:detail}); }
  }
  furniture(){
    const lamps=[];
    for(const l of LINES) for(let s=-EDGE+40;s<EDGE;s+=40){
      if(LINES.some(m=>Math.abs(s-m)<14)) continue;
      const side=(Math.round(s/40)&1)?1:-1, w=halfW(l)+1.6;
      if(!(Math.abs(s-RIVER.z)<0)) lamps.push({x:l+side*w,z:s,h:bridgeH(s),ax:-side,az:0});
      if(Math.abs(l-240)!==-1) lamps.push({x:s,z:l+side*w,h:bridgeH(l),ax:0,az:-side});
    }
    const ok=lamps.filter(p=>!(Math.abs(p.x-TUN.x)<TUN.half+2&&p.z>TUN.z0&&p.z<TUN.z1)&&!(Math.abs(p.x-FLY.x)<FLY.half+2&&p.z>FLY.z0&&p.z<FLY.z1));
    const metal=new THREE.MeshStandardMaterial({color:0x3a3f4a,metalness:.8,roughness:.4});
    this.chunked(new THREE.CylinderGeometry(.12,.18,7,6),metal,ok,(d,p)=>d.position.set(p.x,p.h+3.5,p.z),650);
    this.chunked(new THREE.BoxGeometry(.14,.14,2.4),metal,ok,(d,p)=>{ d.position.set(p.x+p.ax*1.1,p.h+7,p.z+p.az*1.1); d.rotation.y=Math.atan2(p.ax,p.az); },450);
    this.lampMat=new THREE.MeshBasicMaterial({color:0xffdf9e});
    this.chunked(new THREE.BoxGeometry(.45,.2,.8),this.lampMat,ok,(d,p)=>{ d.position.set(p.x+p.ax*2.2,p.h+6.92,p.z+p.az*2.2); d.rotation.y=Math.atan2(p.ax,p.az); },900);
    this.poolMat=new THREE.MeshBasicMaterial({map:glowTex(),color:0xffb45a,transparent:true,opacity:.5,blending:THREE.AdditiveBlending,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-4});
    this.chunked(new THREE.PlaneGeometry(17,17).rotateX(-Math.PI/2),this.poolMat,ok,(d,p)=>d.position.set(p.x+p.ax*4.2,p.h+.09,p.z+p.az*4.2),600);
    // traffic signals
    const sig=[];
    NODES.forEach(([x,z],n)=>{ if(Math.abs(x)===EDGE||Math.abs(z)===EDGE||x===FLY.x||x===TUN.x) return; const w=halfW(x)+1.2,v=halfW(z)+1.2; sig.push({x:x+w,z:z+v,n,alongZ:true},{x:x-w,z:z+v,n,alongZ:false}); });
    this.signals=sig;
    this.chunked(new THREE.CylinderGeometry(.11,.11,5,6),metal,sig,(d,p)=>d.position.set(p.x,bridgeH(p.z)+2.5,p.z),500);
    this.sigMesh=this.inst(new THREE.BoxGeometry(.55,.9,.55),new THREE.MeshBasicMaterial({color:0xffffff}),sig,(d,p)=>d.position.set(p.x,bridgeH(p.z)+5.3,p.z));
    // trees
    const trees=this.city.props.filter(p=>p.t==='tree');
    for(const l of [-560,-400]) for(let s=-700;s<=200;s+=40) if(!LINES.some(m=>Math.abs(s-m)<16)) trees.push({x:l+halfW(l)+3.6,z:s});
    this.chunked(new THREE.CylinderGeometry(.22,.3,2.4,5),new THREE.MeshStandardMaterial({color:0x4a3220}),trees,(d,p)=>d.position.set(p.x,bridgeH(p.z)+1.2,p.z),500);
    this.chunked(new THREE.IcosahedronGeometry(2.1,0),new THREE.MeshStandardMaterial({color:0x1f5a2a,flatShading:true}),trees,(d,p,i)=>{ d.position.set(p.x,bridgeH(p.z)+3.7,p.z); d.rotation.y=i; d.scale.setScalar(.8+(i%5)*.1); },750);
    // containers, chimneys, parked cars
    const cont=this.city.props.filter(p=>p.t==='container');
    const cm=this.inst(new THREE.BoxGeometry(2.6,2.7,9),new THREE.MeshStandardMaterial({color:0xffffff,roughness:.6,metalness:.4}),cont,(d,p)=>d.position.set(p.x,bridgeH(p.z)+1.3,p.z));
    cont.forEach((p,i)=>cm.setColorAt(i,new THREE.Color().setHSL(p.c,.6,.4)));
    this.inst(new THREE.CylinderGeometry(1.2,1.8,1,10),new THREE.MeshStandardMaterial({color:0x6b4a3e,roughness:.9}),this.city.props.filter(p=>p.t==='chimney'),(d,p)=>{ d.position.set(p.x,p.h/2,p.z); d.scale.y=p.h; });
    const parked=this.city.props.filter(p=>p.t==='parked');
    const geo=mergeGeometries(trafficGeometry());
    const pm=this.inst(geo,new THREE.MeshStandardMaterial({color:0xffffff,metalness:.6,roughness:.3}),parked,(d,p)=>d.position.set(p.x,0,p.z));
    parked.forEach((p,i)=>pm.setColorAt(i,new THREE.Color().setHSL(p.c,.6,.45)));
  }
  structures(){
    const concrete=new THREE.MeshStandardMaterial({color:0x6d7078,roughness:.85,vertexColors:true,side:THREE.DoubleSide});
    const neon=new THREE.MeshBasicMaterial({color:0x00e5ff}), orange=new THREE.MeshBasicMaterial({color:0xff9a2e});
    // bridges: parapets with light strips
    const q=new Quads(), light=new Quads();
    for(const l of LINES) for(const s of [-1,1]){
      const x=l+s*(halfW(l)+.35);
      for(let z=RIVER.z-RIVER.half-12;z<RIVER.z+RIVER.half+12;z+=6){
        const h0=bridgeH(z),h1=bridgeH(z+6);
        q.quad([x,h0-1,z],[x,h1-1,z+6],[x,h1+1.1,z+6],[x,h0+1.1,z],[0,0,1,0,1,1,0,1]);
        light.quad([x,h0+1.1,z],[x,h1+1.1,z+6],[x,h1+1.3,z+6],[x,h0+1.3,z],[0,0,1,0,1,1,0,1]);
      }
    }
    q.mesh(concrete,this.root); light.mesh(new THREE.MeshBasicMaterial({color:0x00c8ff,side:THREE.DoubleSide}),this.root);
    // flyover deck
    const deck=new Quads(), rail=new Quads(), glow=new Quads(), top=new Quads();
    this.strip(true,FLY.x,FLY.z0,FLY.z1,FLY.half,top,flyH,.06);
    top.mesh(this.roadMats[0],this.root);
    for(let z=FLY.z0;z<FLY.z1;z+=4){
      const h0=flyH(z),h1=flyH(z+4); if(h0<.05&&h1<.05) continue;
      for(const s of [-1,1]){ const x=FLY.x+s*(FLY.half+.5), lo0=h0<6?-.2:h0-1.2, lo1=h1<6?-.2:h1-1.2;
        rail.quad([x,lo0,z],[x,lo1,z+4],[x,h1+1,z+4],[x,h0+1,z],[0,0,1,0,1,1,0,1]);
        glow.quad([x,h0+1,z],[x,h1+1,z+4],[x,h1+1.16,z+4],[x,h0+1.16,z],[0,0,1,0,1,1,0,1]); }
      if(h0>=6&&h1>=6) deck.quad([FLY.x-FLY.half-.5,h0-1.2,z],[FLY.x+FLY.half+.5,h0-1.2,z],[FLY.x+FLY.half+.5,h1-1.2,z+4],[FLY.x-FLY.half-.5,h1-1.2,z+4],[0,0,1,0,1,1,0,1]);
    }
    for(const p of this.city.pillars) deck.box(p.x,0,p.z,1.8,p.h-1.2,1.8);
    deck.mesh(concrete,this.root); rail.mesh(concrete,this.root); glow.mesh(new THREE.MeshBasicMaterial({color:0xff2bd6,side:THREE.DoubleSide}),this.root);
    // tunnel
    const floor=new Quads(), wall=new Quads(), roof=new Quads(), lamp=new Quads();
    this.strip(true,TUN.x,TUN.z0,TUN.z1,TUN.half,floor,tunH,.05);
    for(let z=TUN.z0+TUN.off;z<TUN.z1-TUN.off;z+=4){
      const h0=tunH(z),h1=tunH(z+4), cov=z+2>TUN.roof0&&z+2<TUN.roof1;
      for(const s of [-1,1]){ const x=TUN.x+s*(TUN.half+.8);
        wall.quad([x,h0,z],[x,h1,z+4],[x,cov?-.06:1,z+4],[x,cov?-.06:1,z],[0,0,1,0,1,1,0,1]);
        if(cov && Math.floor(z/12)%2===0){ const lx=x-s*.1; lamp.quad([lx,h0+2.6,z],[lx,h1+2.6,z+4],[lx,h1+2.9,z+4],[lx,h0+2.9,z],[0,0,1,0,1,1,0,1]); } }
      if(cov) roof.quad([TUN.x-TUN.half-.8,-.08,z],[TUN.x+TUN.half+.8,-.08,z],[TUN.x+TUN.half+.8,-.08,z+4],[TUN.x-TUN.half-.8,-.08,z+4],[0,0,1,0,1,1,0,1]);
    }
    floor.mesh(this.roadMats[0],this.root);
    wall.mesh(new THREE.MeshStandardMaterial({color:0x8a6a4a,emissive:0x2a1806,roughness:.7,side:THREE.DoubleSide,vertexColors:true}),this.root);
    roof.mesh(concrete,this.root); lamp.mesh(new THREE.MeshBasicMaterial({color:0xffb347,side:THREE.DoubleSide}),this.root);
    for(const z of [TUN.roof0,TUN.roof1]){ const m=new THREE.Mesh(new THREE.BoxGeometry(2*TUN.half+2,.35,.4),orange); m.position.set(TUN.x,.2,z); this.root.add(m); }
    // parking lots, police stations, repair pads
    const paint=new THREE.MeshBasicMaterial({color:0xcfcfcf});
    for(const [x,z] of PARK){ const lines=[]; for(let i=-6;i<=6;i++){ lines.push({x:x+i*6,z:z-40},{x:x+i*6,z:z+40}); } this.inst(new THREE.BoxGeometry(.18,.04,9),paint,lines,(d,p)=>d.position.set(p.x,.05,p.z)); this.sign('PARKING  -  HIDEOUT','#39ff14',x,6,z-52,18); }
    for(const [x,z] of REPAIRS){ const r=new THREE.Mesh(new THREE.RingGeometry(9,11,40),new THREE.MeshBasicMaterial({color:0x39ff14,transparent:true,opacity:.75})); r.rotation.x=-Math.PI/2; r.position.set(x,.1,z); this.root.add(r); this.sign('REPAIR GARAGE','#39ff14',x,9,z,14); }
    for(const [x,z] of POLICE_STATIONS){ this.sign('POLICE','#3d8bff',x,19,z,20); const b=new THREE.Mesh(new THREE.BoxGeometry(46,.6,.6),neon); b.position.set(x,14.6,z); this.root.add(b); }
  }
  sign(text,color,x,y,z,w){
    const s=new THREE.Sprite(new THREE.SpriteMaterial({map:tex(512,80,c=>{ c.fillStyle='rgba(5,6,12,.85)'; c.fillRect(0,0,512,80); c.strokeStyle=color; c.lineWidth=5; c.strokeRect(3,3,506,74); c.fillStyle=color; c.font='bold 40px sans-serif'; c.textAlign='center'; c.textBaseline='middle'; c.fillText(text,256,42); },false)}));
    s.position.set(x,y,z); s.scale.set(w,w*80/512,1); this.root.add(s); return s;
  }
  people(){
    const R=this.R; this.walkers=[];
    for(let i=0;i<260;i++){ const l=LINES[1+(R()*8|0)], alongZ=R()<.5, side=R()<.5?1:-1; this.walkers.push({alongZ,off:l+side*(halfW(l)+2.6),s:-700+R()*1400,v:(R()<.5?1:-1)*(1+R()),c:R()}); }
    const g=mergeGeometries([new THREE.CylinderGeometry(.22,.26,1.25,6).translate(0,.75,0),new THREE.SphereGeometry(.2,6,5).translate(0,1.58,0)]);
    this.walkMesh=new THREE.InstancedMesh(g,new THREE.MeshStandardMaterial({color:0xffffff}),this.walkers.length); this.walkMesh.frustumCulled=false; this.root.add(this.walkMesh);
    this.walkers.forEach((w,i)=>this.walkMesh.setColorAt(i,new THREE.Color().setHSL(w.c,.6,.5)));
  }
  trafficMeshes(){
    const [low,up]=trafficGeometry(); const N=60;
    const mk=(g,m)=>{ const im=new THREE.InstancedMesh(g,m,N); im.frustumCulled=false; this.root.add(im); return im; };
    this.tBody=mk(low,new THREE.MeshStandardMaterial({color:0xffffff,metalness:.6,roughness:.3}));
    this.tCab=mk(up,new THREE.MeshStandardMaterial({color:0x17202c,metalness:.9,roughness:.1}));
    this.tHead=mk(mergeGeometries([new THREE.BoxGeometry(.35,.14,.06).translate(-.55,.62,2.17),new THREE.BoxGeometry(.35,.14,.06).translate(.55,.62,2.17)]),new THREE.MeshBasicMaterial({color:0xfff2c4}));
    this.tTail=mk(mergeGeometries([new THREE.BoxGeometry(.4,.14,.06).translate(-.55,.75,-2.17),new THREE.BoxGeometry(.4,.14,.06).translate(.55,.75,-2.17)]),new THREE.MeshBasicMaterial({color:0xff1a1a}));
    const wheel=()=>new THREE.CylinderGeometry(.34,.34,.26,8).rotateZ(Math.PI/2);
    this.tWheel=mk(mergeGeometries([[-.85,1.35],[.85,1.35],[-.85,-1.35],[.85,-1.35]].map(([x,z])=>wheel().translate(x,.34,z))),new THREE.MeshStandardMaterial({color:0x0c0c0e}));
    this.tColors=[0xd6d6d6,0x2b2f38,0xb51f2a,0x1d4fbf,0xe0a400,0x2f7d46,0x7a7f8a,0xf4f4f4].map(c=>new THREE.Color(c));
  }
  markers(){
    this.beacons=[];
    for(const e of EVENTS){
      const col={sprint:0x00f0ff,circuit:0xffe600,timetrial:0xffffff,drift:0xff2bd6,speedtrap:0xff8a00,escape:0xff2233,highway:0x39ff14}[e.type];
      const g=new THREE.Group(), [x,z]=e.pts[0];
      const beam=new THREE.Mesh(new THREE.CylinderGeometry(1.4,1.4,26,12,1,true),new THREE.MeshBasicMaterial({color:col,transparent:true,opacity:.22,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,depthWrite:false})); beam.position.y=13;
      const ring=new THREE.Mesh(new THREE.RingGeometry(3.6,4.6,32),new THREE.MeshBasicMaterial({color:col,transparent:true,opacity:.8,side:THREE.DoubleSide,depthWrite:false})); ring.rotation.x=-Math.PI/2; ring.position.y=.12;
      g.add(beam,ring); g.position.set(x,bridgeH(z),z); this.root.add(g); this.beacons.push({e,g,x,z});
    }
    const cpMat=new THREE.MeshBasicMaterial({color:0x00f0ff,transparent:true,opacity:.75,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide});
    this.cp=new THREE.Group();
    this.cpArch=new THREE.Mesh(new THREE.TorusGeometry(8.5,.35,8,32,Math.PI),cpMat); this.cp.add(this.cpArch);
    for(const s of [-1,1]){ const p=new THREE.Mesh(new THREE.CylinderGeometry(.5,.5,11,8),cpMat); p.position.set(s*8.5,5.5,0); this.cp.add(p); }
    this.cp.visible=false; this.scene.add(this.cp); this.cpMat=cpMat;
    this.next=new THREE.Mesh(new THREE.ConeGeometry(1,2.4,4),new THREE.MeshBasicMaterial({color:0xffe600})); this.next.visible=false; this.scene.add(this.next);
  }
  sky(){
    this.skyMat=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,fog:false,uniforms:{top:{value:new THREE.Color()},hor:{value:new THREE.Color()},star:{value:0}},
      vertexShader:'varying vec3 v; void main(){ v=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader:'uniform vec3 top; uniform vec3 hor; uniform float star; varying vec3 v; float h(vec3 p){return fract(sin(dot(p,vec3(12.9,78.2,37.7)))*43758.5);} void main(){ float t=pow(clamp(v.y,0.,1.),.55); vec3 c=mix(hor,top,t); vec3 g=floor(v*260.); c+=star*step(.9975,h(g))*smoothstep(.05,.3,v.y); gl_FragColor=vec4(c,1.); \n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }'});
    this.dome=new THREE.Mesh(new THREE.SphereGeometry(1500,24,12),this.skyMat); this.scene.add(this.dome);
    this.hemi=new THREE.HemisphereLight(0xbcd4ff,0x30261c,1); this.sun=new THREE.DirectionalLight(0xffffff,2);
    this.sun.castShadow=true; this.sun.shadow.mapSize.set(1024,1024); const c=this.sun.shadow.camera; c.left=c.bottom=-70; c.right=c.top=70; c.far=400; this.sun.shadow.bias=-.0008;
    this.scene.add(this.hemi,this.sun,this.sun.target);
    this.scene.fog=new THREE.FogExp2(0x223,.0018);
  }
  rain(){
    const n=1800, p=new Float32Array(n*6);
    for(let i=0;i<n;i++){ const x=(Math.random()-.5)*90,y=Math.random()*40,z=(Math.random()-.5)*90; p.set([x,y,z,x+.05,y+1.1,z],i*6); }
    const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(p,3));
    this.rainMesh=new THREE.LineSegments(g,new THREE.LineBasicMaterial({color:0x9fc4ff,transparent:true,opacity:.35,depthWrite:false})); this.rainMesh.frustumCulled=false; this.rainMesh.visible=false; this.scene.add(this.rainMesh);
  }
  // tod: hours 0..24, wet: 0..1
  setEnvironment(tod,wet,inTunnel){
    const sunA=(tod-6)/12*Math.PI, elev=Math.sin(sunA), day=THREE.MathUtils.clamp(elev*2.2+.25,0,1), dusk=THREE.MathUtils.clamp(1-Math.abs(elev)*3,0,1);
    const C=(a,b,t)=>new THREE.Color(a).lerp(new THREE.Color(b),t);
    const top=C(0x050a1e,0x2f74d0,day).lerp(new THREE.Color(0x2a1a52),dusk*.6), hor=C(0x1b1f45,0xaed4f5,day).lerp(new THREE.Color(0xf0693a),dusk*.75);
    if(wet>0){ const grey=C(0x11141c,0x7d8794,day); top.lerp(grey,wet*.8); hor.lerp(grey,wet*.7); }
    this.skyMat.uniforms.top.value.copy(top); this.skyMat.uniforms.hor.value.copy(hor); this.skyMat.uniforms.star.value=(1-day)*(1-wet);
    this.scene.fog.color.copy(hor).multiplyScalar(.8); this.scene.fog.density=.0014+wet*.0022+(1-day)*.0004;
    this.hemi.intensity=.55+day*.8; this.sun.intensity=(.45+day*2.1)*(1-wet*.55);
    this.sun.color.copy(C(0x8fa8ff,0xfff3df,day)).lerp(new THREE.Color(0xff9a5a),dusk*.7);
    this.sunDir=new THREE.Vector3(Math.cos(sunA)*.7,Math.max(.35,Math.abs(elev)),.45).normalize();
    const night=1-day, n=Math.max(night,dusk*.8);
    for(const k in this.facades) this.facades[k].emissiveIntensity=.04+n*1.15;
    this.poolMat.opacity=n*(.42+wet*.3); this.lampMat.color.setHex(n>.25?0xffdf9e:0x777777);
    for(const m of this.roadMats){ m.roughness=.92-wet*.74; m.metalness=.02+wet*.5; m.envMapIntensity=.25+wet*1.4; m.color.setScalar(1-wet*.25); }
    this.night=n; this.day=day;
  }
  update(dt,t,game,focus){
    this.sun.position.copy(focus).addScaledVector(this.sunDir,160); this.sun.target.position.copy(focus);
    this.dome.position.set(focus.x,0,focus.z);
    for(const d of this.details) d.m.visible=Math.hypot(d.x-focus.x,d.z-focus.z)<d.r;
    // signals
    this.sigT=(this.sigT||0)-dt;
    if(this.sigT<=0){ this.sigT=.4; const c=new THREE.Color(); this.signals.forEach((s,i)=>{ const g=game.signalGreen(s.n,s.alongZ); c.setHex(g?0x21ff6a:0xff2a2a); this.sigMesh.setColorAt(i,c); }); this.sigMesh.instanceColor.needsUpdate=true; }
    const d=new THREE.Object3D();
    this.walkers.forEach((w,i)=>{ w.s+=w.v*dt; if(Math.abs(w.s)>700) w.v*=-1; const x=w.alongZ?w.off:w.s, z=w.alongZ?w.s:w.off; const hide=Math.abs(z-RIVER.z)<34||Math.hypot(x-focus.x,z-focus.z)>260||LINES.some(l=>Math.abs(w.s-l)<halfW(l));
      d.position.set(x,bridgeH(z)+Math.abs(Math.sin(t*6+i))*.06,z); d.scale.setScalar(hide?0:1); d.updateMatrix(); this.walkMesh.setMatrixAt(i,d.matrix); });
    this.walkMesh.instanceMatrix.needsUpdate=true;
    const n=Math.min(60,game.traffic.length);
    for(let i=0;i<n;i++){ const tr=game.traffic[i], b=tr.body; d.position.set(b.x,b.y,b.z); d.rotation.set(0,b.h,0); d.scale.set(1,1,1); d.updateMatrix();
      for(const m of [this.tBody,this.tCab,this.tHead,this.tTail,this.tWheel]) m.setMatrixAt(i,d.matrix); this.tBody.setColorAt(i,this.tColors[tr.color]); }
    for(const m of [this.tBody,this.tCab,this.tHead,this.tTail,this.tWheel]){ m.count=n; m.instanceMatrix.needsUpdate=true; } if(this.tBody.instanceColor) this.tBody.instanceColor.needsUpdate=true;
    // markers
    const R=game.race;
    for(const b of this.beacons){ b.g.visible=!R && !game.pursuit && eventUnlocked(b.e,game.save.rep); b.g.children[1].rotation.z=t; }
    if(R && R.state!=='done' && R.type!=='escape' && R.type!=='drift' && R.cp<R.cps.length){
      const i=R.cps[R.cp], c=R.route[i], a=R.route[Math.max(0,i-1)];
      this.cp.visible=true; this.cp.position.set(c[0],R.ys[i],c[1]); this.cp.rotation.y=Math.atan2(c[0]-a[0],c[1]-a[1]);
      const fin=R.cp===R.cps.length-1; this.cpMat.color.setHex(fin?0xffffff:0x00f0ff); this.cpMat.opacity=.55+.25*Math.sin(t*6);
      if(R.cp+1<R.cps.length){ const j=R.cps[R.cp+1]; this.next.visible=true; this.next.position.set(R.route[j][0],R.ys[j]+7+Math.sin(t*3),R.route[j][1]); this.next.rotation.set(Math.PI,t*2,0); } else this.next.visible=false;
    } else { this.cp.visible=false; this.next.visible=false; }
    const wet=game.wet;
    this.rainMesh.visible=wet>.3 && !(focus.y<-2);
    if(this.rainMesh.visible){ this.rainMesh.position.set(focus.x,focus.y-6-(t*32)%20+12,focus.z); }
  }
}
