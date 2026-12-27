import * as THREE from 'three';
import {COSMETIC} from './data.js';

const M=(o)=>new THREE.MeshStandardMaterial(o);
const shared={
  tyre:M({color:0x0b0b0d,roughness:.9}), rim:M({color:0xc8ccd4,metalness:.95,roughness:.25}), gold:M({color:0xd9a520,metalness:1,roughness:.3}),
  dark:M({color:0x101114,roughness:.6,metalness:.4}), chrome:M({color:0xffffff,metalness:1,roughness:.1}),
  head:new THREE.MeshBasicMaterial({color:0xfff6d8}), interior:M({color:0x17181d,roughness:.8}),
};
const radial=(()=>{ let t; return ()=>{ if(t) return t; const c=document.createElement('canvas'); c.width=c.height=64; const x=c.getContext('2d'), g=x.createRadialGradient(32,32,2,32,32,32); g.addColorStop(0,'rgba(255,255,255,1)'); g.addColorStop(1,'rgba(255,255,255,0)'); x.fillStyle=g; x.fillRect(0,0,64,64); return t=new THREE.CanvasTexture(c); }; })();
export const glowTex=radial;

// side profile (z forward, y up) extruded across the car width
function slab(pts,width,mat,bevel=0.08){
  const s=new THREE.Shape(); pts.forEach((p,i)=>i?s.lineTo(p[0],p[1]):s.moveTo(p[0],p[1])); s.closePath();
  const g=new THREE.ExtrudeGeometry(s,{depth:width-2*bevel,bevelEnabled:bevel>0,bevelThickness:bevel,bevelSize:bevel,bevelSegments:2,steps:1});
  g.translate(0,0,-(width-2*bevel)/2); g.rotateY(-Math.PI/2);
  return new THREE.Mesh(g,mat);
}
function box(w,h,d,mat,x,y,z,parent){ const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat); m.position.set(x,y,z); parent.add(m); return m; }

const SHAPES={ // roof start/end as fraction of length from centre, nose & tail heights
  coupe:{a:.20,b:.06,c:-.16,d:-.34,nose:.56,tail:.80,roof:1.24},
  hatch:{a:.20,b:.05,c:-.30,d:-.45,nose:.62,tail:.90,roof:1.40},
  muscle:{a:.08,b:-.05,c:-.22,d:-.33,nose:.72,tail:.84,roof:1.28},
  gt:{a:.16,b:.02,c:-.14,d:-.38,nose:.54,tail:.78,roof:1.20},
  super:{a:.28,b:.10,c:-.08,d:-.30,nose:.42,tail:.82,roof:1.10},
  hyper:{a:.30,b:.10,c:-.10,d:-.40,nose:.44,tail:.76,roof:1.10},
};

export function paintMaterial(color,finish){
  const f=[{metalness:.75,roughness:.28,clearcoat:1},{metalness:.3,roughness:.12,clearcoat:1},{metalness:.15,roughness:.85,clearcoat:0},{metalness:1,roughness:.06,clearcoat:1}][finish||0];
  return new THREE.MeshPhysicalMaterial({color,clearcoatRoughness:.08,...f});
}
function vinylMeshes(type,def,paint,g,sh){
  if(!type) return;
  const lum=new THREE.Color(paint.color); const c=(lum.r+lum.g+lum.b)>1.6?0x15151a:0xf5f5f5;
  const m=M({color:c,roughness:.35,metalness:.4,polygonOffset:true,polygonOffsetFactor:-2});
  const {L,W,H}=def, side=W/2+0.012;
  if(type===1) for(const x of [-.25,.25]){
    box(.22,.012,L*(sh.b-sh.c),m,x,sh.roof*H+.085,L*(sh.b+sh.c)/2,g);
    const hood=box(.22,.012,L*(.5-sh.a)-.1,m,x,(sh.nose*H+.86*H)/2+.09,L*(sh.a+.5)/2,g); hood.rotation.x=Math.atan2((.86-sh.nose)*H,L*(.5-sh.a));
  }
  if(type===2) for(const s of [-1,1]) for(let k=0;k<3;k++){ const b=box(.012,.09,L*.42-k*.3,m,s*side,.46+k*.13,-.15-k*.25,g); b.rotation.x=-.09; }
  if(type===3){ const fm=M({color:0xff7b00,emissive:0x551a00,roughness:.4}); for(const s of [-1,1]) for(let k=0;k<5;k++){ const b=box(.012,.11,.9-k*.11,fm,s*side,.36+k*.085,L*.18-k*.22,g); b.rotation.x=.1; } }
  if(type===4) for(const s of [-1,1]) for(let i=0;i<8;i++) for(let j=0;j<2;j++) if((i+j)%2===0) box(.012,.17,.22,m,s*side,.45+j*.17,-L*.3+i*.22,g);
}
function makeWheel(style,r,w){
  const g=new THREE.Group(), spin=new THREE.Group(); g.add(spin);
  const tyre=new THREE.Mesh(new THREE.CylinderGeometry(r,r,w,20),shared.tyre); tyre.rotation.z=Math.PI/2; spin.add(tyre);
  const rimMat=style===3?shared.gold:shared.rim;
  const hub=new THREE.Mesh(new THREE.CylinderGeometry(r*.66,r*.66,w+.015,18),shared.dark); hub.rotation.z=Math.PI/2; spin.add(hub);
  const ring=new THREE.Mesh(new THREE.TorusGeometry(r*.66,.028,6,20),rimMat); ring.rotation.y=Math.PI/2;
  for(const s of [-1,1]){ const q=ring.clone(); q.position.x=s*(w/2+.012); spin.add(q);
    const face=new THREE.Group(); face.position.x=s*(w/2+.014);
    if(style===2){ const d=new THREE.Mesh(new THREE.CircleGeometry(r*.6,18),rimMat); d.rotation.y=s*Math.PI/2; face.add(d);
      for(let i=0;i<8;i++){ const a=i*Math.PI/4; const h=new THREE.Mesh(new THREE.CircleGeometry(r*.09,8),shared.dark); h.rotation.y=s*Math.PI/2; h.position.set(s*.004,Math.sin(a)*r*.4,Math.cos(a)*r*.4); face.add(h);} }
    else { const n=style===1?12:style===3?3:5, t=style===1?.028:style===3?.12:.085;
      for(let i=0;i<n;i++){ const sp=new THREE.Mesh(new THREE.BoxGeometry(.02,r*.62,t),rimMat); const a=i*Math.PI*2/n; sp.position.set(0,Math.cos(a)*r*.31,Math.sin(a)*r*.31); sp.rotation.x=a; face.add(sp); }
      const cap=new THREE.Mesh(new THREE.SphereGeometry(r*.13,8,6),rimMat); cap.scale.x=.4; face.add(cap); }
    spin.add(face);
  }
  g.userData.spin=spin; return g;
}
// returns a group plus handles for animation
export function buildCar(def, cos={}, opts={}){
  const root=new THREE.Group(), body=new THREE.Group(); root.add(body);
  const {L,W,H,style}=def, sh=SHAPES[style], l=L/2;
  const colorOpt=COSMETIC.paint.opts[cos.paint||0][1];
  const paint=paintMaterial(colorOpt??def.color, cos.finish);
  const kit=cos.bodykit||0;
  // lower hull
  body.add(slab([[-l,.34],[-l,sh.tail*H],[-l+.5,sh.tail*H+.06],[L*sh.d,.90*H],[L*sh.a,.86*H],[l-.45,sh.nose*H+.12],[l,sh.nose*H-.06],[l,.30],[l*.7,.24],[-l*.7,.24]],W,paint,.12));
  // glass cabin and roof
  const tint=cos.tint||0;
  const glass=new THREE.MeshStandardMaterial({color:[0x223244,0x0c1118,0x030304,0x1a4f8a][tint],metalness:.9,roughness:.06,transparent:true,opacity:[.72,.86,.98,.9][tint]});
  const cabin=new THREE.Group(); body.add(cabin);
  cabin.add(slab([[L*sh.d,.88*H],[L*sh.c,sh.roof*H],[L*sh.b,sh.roof*H],[L*sh.a,.85*H]],W*.80,glass,.05));
  cabin.add(slab([[L*sh.c-.04,sh.roof*H-.02],[L*sh.c+.04,sh.roof*H+.07],[L*sh.b-.04,sh.roof*H+.07],[L*sh.b+.04,sh.roof*H-.02]],W*.76,paint,.03));
  for(const s of [-1,1]) box(.16,.1,.24,paint,s*(W/2+.08),.93*H,L*sh.a-.15,body);
  // dark sills, grille, plates
  for(const s of [-1,1]) box(.08,.14,L*.52,shared.dark,s*(W/2-.02),.30,0,body);
  box(W*.5,.14,.05,shared.dark,0,.42,l+.07,body);
  // arches
  const r=.37, track=W/2-.12+(kit?0.07:0), wb=L*.315;
  if(kit) for(const s of [-1,1]) for(const z of [wb,-wb]){ const a=new THREE.Mesh(new THREE.TorusGeometry(r+.07,.085,6,14,Math.PI),kit===2?shared.dark:paint); a.rotation.y=Math.PI/2; a.position.set(s*(W/2+.02),r,z); body.add(a); }
  if(kit===2){ for(const s of [-1,1]) box(.12,.1,L*.5,shared.dark,s*(W/2+.06),.24,0,body); box(.5,.06,.5,shared.dark,0,.89*H,L*(sh.a+.5)/2,body); }
  if(cos.front){ box(W*1.02,.05,.34,shared.dark,0,.23,l+.06,body); if(cos.front===2) for(const s of [-1,1]){ const v=box(.36,.2,.08,shared.dark,s*W*.34,.4,l+.07,body); v.rotation.z=s*.25; } }
  if(cos.rear){ box(W*.8,.08,.3,shared.dark,0,.27,-l-.04,body); for(let i=-(cos.rear+1);i<=cos.rear+1;i++) box(.035,.16,.34,shared.dark,i*.2,.25,-l-.05,body); }
  const sp=cos.spoiler||0, ty=sh.tail*H+.06;
  if(sp===1) box(W*.82,.07,.2,paint,0,ty+.05,-l+.18,body);
  if(sp===2){ box(W*.86,.05,.32,paint,0,ty+.26,-l+.2,body); for(const s of [-1,1]) box(.07,.26,.14,shared.dark,s*W*.3,ty+.12,-l+.24,body); }
  if(sp===3){ box(W*1.04,.05,.44,shared.dark,0,ty+.5,-l+.15,body); for(const s of [-1,1]){ box(.05,.24,.5,paint,s*W*.52,ty+.5,-l+.15,body); box(.06,.5,.12,shared.dark,s*W*.28,ty+.24,-l+.26,body);} }
  vinylMeshes(cos.vinyl||0,def,paint,body,sh);
  // lamps
  const tail=new THREE.MeshBasicMaterial({color:0x660000}), rev=new THREE.MeshBasicMaterial({color:0x333333});
  for(const s of [-1,1]){
    box(.40,.10,.09,shared.head,s*W*.32,sh.nose*H-.05,l+.08,body);
    box(.46,.11,.09,tail,s*W*.30,sh.tail*H-.14,-l-.09,body);
    box(.12,.07,.09,rev,s*W*.10,.45,-l-.09,body);
    const ex=new THREE.Mesh(new THREE.CylinderGeometry(.085,.085,.22,10),shared.chrome); ex.rotation.x=Math.PI/2; ex.position.set(s*W*.22,.36,-l-.07); body.add(ex);
  }
  // exhaust flames
  const flameMat=new THREE.MeshBasicMaterial({color:0x2f9bff,transparent:true,opacity:.85,blending:THREE.AdditiveBlending,depthWrite:false});
  const coreMat=flameMat.clone(); coreMat.color.set(0xcdeeff);
  const flames=[];
  for(const s of [-1,1]){ const f=new THREE.Group(); f.position.set(s*W*.22,.36,-l-.18);
    for(const [rr,len,mm] of [[.13,1.3,flameMat],[.06,.75,coreMat]]){ const c=new THREE.Mesh(new THREE.ConeGeometry(rr,len,10,1,true),mm); c.rotation.x=-Math.PI/2; c.position.z=-len/2; f.add(c); }
    f.visible=false; body.add(f); flames.push(f); }
  // wheels
  const wheels=[];
  for(const [s,z,front] of [[-1,wb,true],[1,wb,true],[-1,-wb,false],[1,-wb,false]]){ const w=makeWheel(cos.wheels||0,r,.30); w.position.set(s*track,r,z); root.add(w); wheels.push({g:w,front}); }
  // underglow and contact shadow
  const shadow=new THREE.Mesh(new THREE.PlaneGeometry(W*1.5,L*1.2),new THREE.MeshBasicMaterial({map:radial(),color:0x000000,transparent:true,opacity:.7,depthWrite:false}));
  shadow.rotation.x=-Math.PI/2; shadow.position.y=.03; root.add(shadow);
  if(cos.neon){ const n=new THREE.Mesh(new THREE.PlaneGeometry(W*2.4,L*1.5),new THREE.MeshBasicMaterial({map:radial(),color:COSMETIC.neon.opts[cos.neon][1],transparent:true,opacity:.95,blending:THREE.AdditiveBlending,depthWrite:false})); n.rotation.x=-Math.PI/2; n.position.y=.06; root.add(n); }
  // cockpit interior (only shown from the driver's seat)
  let interior=null, steering=null;
  if(opts.interior){
    interior=new THREE.Group(); interior.visible=false; root.add(interior);
    const dy=.86*H, zd=L*sh.a;
    const hood=slab([[zd,dy-.08],[zd,dy],[l-.1,sh.nose*H+.04],[l-.1,sh.nose*H-.04]],W*.84,paint,.03); interior.add(hood);
    box(W*.92,.12,.46,shared.interior,0,dy,zd-.1,interior);
    box(W*.92,.5,.08,shared.interior,0,dy-.3,zd-.3,interior);
    box(.44,.09,.16,shared.interior,.38,dy+.1,zd-.24,interior);
    box(.24,.05,.01,new THREE.MeshBasicMaterial({color:0x00c8ff}),.38,dy+.11,zd-.325,interior);
    box(.34,.18,.02,new THREE.MeshBasicMaterial({color:0x14213f}),-.05,dy+.1,zd-.33,interior);
    steering=new THREE.Group(); steering.position.set(.38,dy+.04,zd-.42); interior.add(steering);
    const rimW=new THREE.MeshStandardMaterial({color:0x2a2d36,roughness:.5});
    steering.add(new THREE.Mesh(new THREE.TorusGeometry(.17,.025,8,28),rimW)); box(.32,.035,.03,rimW,0,0,0,steering); box(.035,.16,.03,rimW,0,-.08,0,steering);
    box(.05,.03,.035,new THREE.MeshBasicMaterial({color:0xff2233}),0,.17,0,steering);
    for(const s of [-1,1]){ const p=box(.07,.78,.07,shared.interior,s*W*.45,(dy+sh.roof*H)/2+.04,L*(sh.a+sh.b)/2,interior); p.rotation.x=-Math.atan2(L*(sh.a-sh.b),(sh.roof-.86)*H); }
    box(W*.94,.06,.3,shared.interior,0,sh.roof*H+.42,L*sh.b-.15,interior);
  }
  root.traverse(o=>{ if(o.isMesh && o.material!==glass && o!==shadow && !o.material.transparent) o.castShadow=true; });
  const eye=new THREE.Vector3(.38,.86*H+.36,L*sh.a-1.0);
  return {root,body,cabin,wheels,flames,tail,rev,interior,steering,eye,def,r};
}
export function animateCar(m,b,dt,t){
  m.root.position.set(b.x,b.y,b.z); m.root.rotation.y=b.h;
  // suspension: body rolls and pitches under load
  const roll=Math.max(-.07,Math.min(.07,-(b.yaw||0)*(b.vLong||0)*.0022)), pitch=Math.max(-.045,Math.min(.045,-(b.aLong||0)*.0024));
  const k=Math.min(1,dt*7); m.body.rotation.z+=(roll-m.body.rotation.z)*k; m.body.rotation.x+=(pitch-m.body.rotation.x)*k;
  const sp=Math.hypot(b.vx,b.vz);
  m.body.position.y=Math.sin(t*22)*Math.min(sp,50)*.00022;
  for(const w of m.wheels){ w.g.userData.spin.rotation.x+=(b.vLong||0)/m.r*dt*(b.handbrake&&!w.front?0:1); if(w.front) w.g.rotation.y=-(b.steer||0)*.45; }
  m.tail.color.setHex(b.braking||b.handbrake?0xff1500:0x770000);
  m.rev.color.setHex(b.reversing?0xffffff:0x333333);
  const popping=b.throttle===0 && b.rpm>6000 && Math.random()<.04;
  for(const f of m.flames){ f.visible=!!b.nitroOn||popping; if(f.visible) f.scale.set(1,1,b.nitroOn?.8+Math.random()*.6:.25); }
  if(m.steering) m.steering.rotation.z=(b.steer||0)*1.6;
}
export function makeLightbar(m){
  const red=new THREE.MeshBasicMaterial({color:0xff0022}), blue=new THREE.MeshBasicMaterial({color:0x0044ff});
  const y=m.def.H*1.36;
  const a=box(.42,.13,.24,red,-.24,y,-.2,m.body), b=box(.42,.13,.24,blue,.24,y,-.2,m.body);
  const glow=c=>{ const s=new THREE.Sprite(new THREE.SpriteMaterial({map:radial(),color:c,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false})); s.scale.set(3.6,3.6,1); m.body.add(s); return s; };
  const ga=glow(0xff0022), gb=glow(0x0055ff); ga.position.copy(a.position); gb.position.copy(b.position);
  const white=M({color:0xf2f2f2,metalness:.3,roughness:.35});
  for(const s of [-1,1]) box(.02,.34,1.3,white,s*(m.def.W/2+.015),.6,-.1,m.body);
  return {flash(t,on){ const p=on && Math.floor(t*6)%2; ga.visible=on&&!p; gb.visible=on&&!!p; red.color.setHex(on&&!p?0xff0022:0x440008); blue.color.setHex(on&&p?0x2266ff:0x001044); }};
}
// cheap merged car used for city traffic
export function trafficGeometry(){
  const parts=[slab([[-2.15,.35],[-2.15,.95],[-1.2,1.0],[1.0,.98],[2.15,.75],[2.15,.35]],1.85,shared.dark,0).geometry,
    slab([[-1.5,.98],[-.95,1.55],[.45,1.55],[1.05,.98]],1.7,shared.dark,0).geometry];
  return parts;
}
