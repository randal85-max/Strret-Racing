export const clamp=(v,a,b)=>v<a?a:v>b?b:v;
export const lerp=(a,b,t)=>a+(b-a)*t;
export const wrapAngle=a=>Math.atan2(Math.sin(a),Math.cos(a));
export function makeBody(stats,x=0,z=0,h=0){
  return {x,y:0,z,h,vx:0,vz:0,vy:0,yaw:0,steer:0,stats,nitro:stats.nitroCap,nitroOn:false,damage:0,gear:1,rpm:900,shiftT:0,
    drifting:false,slip:0,vLong:0,aLong:0,aLat:0,handbrake:false,braking:false,reversing:false,throttle:0,lastImpact:0,air:false};
}
export const speedOf=b=>Math.hypot(b.vx,b.vz);
export const GEARS=6;
export function stepBody(b,inp,dt,env){
  const s=b.stats, fx=Math.sin(b.h), fz=Math.cos(b.h), rx=-fz, rz=fx;
  let vL=b.vx*fx+b.vz*fz, vS=b.vx*rx+b.vz*rz;
  const dmg=1-0.22*b.damage/100, wet=env&&env.wet?1-0.12*env.wet:1;
  const grip=s.grip*wet;
  b.nitroOn = !!inp.nitro && b.nitro>0.5 && vL>-1;
  if(b.nitroOn) b.nitro=Math.max(0,b.nitro-22*dt);
  const top=s.top*dmg*(b.nitroOn?1.22:1);
  const thr=clamp(inp.throttle||0,0,1), brk=clamp(inp.brake||0,0,1);
  b.throttle=thr; b.handbrake=!!inp.handbrake;
  b.braking=false; b.reversing=false;
  let a=0;
  if(b.shiftT>0) b.shiftT-=dt;
  if(thr>0){
    if(vL<-0.5){ a+=s.brake*thr; b.braking=true; }
    else {
      const u=clamp(vL/top,0,1.2);
      const pull=(1-Math.pow(u,2.2+2*s.turbo)) * (1+s.turbo*u);
      a+=s.accel*dmg*thr*pull*(b.shiftT>0?0.45:1);
    }
  }
  if(b.nitroOn && vL<top) a+=s.accel*0.75+3;
  if(brk>0){
    if(vL>0.8){ a-=Math.min(s.brake*wet*brk, vL/dt); b.braking=true; }
    else if(thr===0){ b.reversing=true; if(vL>-13) a-=s.accel*0.6*brk; }
  }
  a-=vL*0.012 + Math.sign(vL)*(thr>0?0:1.1);
  if(vL>top) a-=(vL-top)*0.6;
  if(b.handbrake) a-=Math.sign(vL)*Math.min(Math.abs(vL)/dt,6);
  const prev=vL; vL+=a*dt;
  if(thr===0 && brk===0 && Math.abs(vL)<0.35) vL=0;
  b.aLong=(vL-prev)/dt;
  // steering
  b.steer+=clamp((inp.steer||0)-b.steer,-6*dt,6*dt);
  const sp=Math.abs(vL);
  const maxA=lerp(0.60,0.11,clamp(sp/60,0,1))*s.turn;
  let target=-vL*Math.tan(b.steer*maxA)/2.7;
  const lim=(b.handbrake?2.6:1.12)*grip*s.turn/Math.max(sp,6);
  target=clamp(target,-lim,lim);
  if(b.handbrake && sp>8) target*=1.35;
  const slip=Math.atan2(vS,Math.max(Math.abs(vL),1));
  if(b.drifting && !b.handbrake) target-=b.steer*0.35*thr;
  b.yaw+=(target-b.yaw)*Math.min(1,dt*(b.handbrake?5:8)*s.turn);
  if(Math.abs(slip)>0.6 && Math.sign(slip)===Math.sign(b.yaw)) b.yaw*=Math.pow(0.0004,dt*clamp((Math.abs(slip)-0.6)/0.5,0,1)); // spin guard
  b.h=wrapAngle(b.h+b.yaw*dt);
  // recompose velocity in new heading, then tyres pull lateral slip to zero
  const wx=fx*vL+rx*vS, wz=fz*vL+rz*vS;
  const nfx=Math.sin(b.h), nfz=Math.cos(b.h), nrx=-nfz, nrz=nfx;
  let nL=wx*nfx+wz*nfz, nS=wx*nrx+wz*nrz;
  const hold = b.handbrake ? 0.22 : (b.drifting ? (thr>0.5 && Math.abs(b.steer)>0.3 ? 0.5 : 0.95) : 1.25);
  const dS=clamp(-nS*9, -grip*hold, grip*hold)*dt;
  nS = Math.abs(dS)>Math.abs(nS)?0:nS+dS;
  if(!b.handbrake && Math.abs(nL)>5) nL+=Math.sign(nL)*Math.abs(dS)*0.45; // keep momentum through corners
  b.aLat=dS/dt;
  b.vx=nfx*nL+nrx*nS; b.vz=nfz*nL+nrz*nS; b.vLong=nL;
  b.slip=Math.atan2(nS,Math.abs(nL));
  b.drifting = Math.hypot(nL,nS)>11 && Math.abs(b.slip)>(b.drifting?0.10:0.19) && nL>0;
  b.x+=b.vx*dt; b.z+=b.vz*dt;
  // gearbox
  const span=s.top/GEARS, v=Math.max(0,nL);
  let g=clamp(Math.floor(v/span)+1,1,GEARS);
  if(g<b.gear && v>(b.gear-1)*span-2) g=b.gear;
  if(g!==b.gear){ if(g>b.gear) b.shiftT=s.shift; b.gear=g; }
  const frac=clamp((v-(g-1)*span)/span,0,1.15);
  const rpm=b.reversing? 1500+sp*200 : 1000+ (g===1?frac*6200:2800+frac*4400) + (thr>0&&sp<3?2500:0);
  b.rpm+=(Math.min(rpm,8200)-b.rpm)*Math.min(1,dt*12);
}
// circle colliders: two per car
export function circles(b,L){ const o=L*0.27, fx=Math.sin(b.h), fz=Math.cos(b.h); return [[b.x+fx*o,b.z+fz*o],[b.x-fx*o,b.z-fz*o]]; }
export const RAD=1.05;
export function hitBox(b,L,box){
  let hit=0;
  for(const [cx,cz] of circles(b,L)){
    const px=clamp(cx,box.x0,box.x1), pz=clamp(cz,box.z0,box.z1);
    let dx=cx-px, dz=cz-pz, d=Math.hypot(dx,dz), push;
    if(d>=RAD) continue;
    if(d<1e-6){ // centre inside box: exit by nearest face
      const l=cx-box.x0, r=box.x1-cx, n=cz-box.z0, f=box.z1-cz, m=Math.min(l,r,n,f);
      dx= m===l?-1:m===r?1:0; dz= dx?0:(m===n?-1:1); push=m+RAD;
    } else { dx/=d; dz/=d; push=RAD-d; }
    b.x+=dx*push; b.z+=dz*push;
    const vn=b.vx*dx+b.vz*dz;
    if(vn<0){ b.vx-=dx*vn*1.25; b.vz-=dz*vn*1.25; const sc=1-clamp(-vn*0.012,0.002,0.4); b.vx*=sc; b.vz*=sc; b.yaw*=0.85; hit=Math.max(hit,-vn); }
  }
  return hit;
}
export function hitCar(a,La,b,Lb){
  if(Math.abs(a.y-b.y)>2.5) return 0;
  if((a.x-b.x)**2+(a.z-b.z)**2>64) return 0;
  let hit=0;
  for(const p of circles(a,La)) for(const q of circles(b,Lb)){
    let dx=p[0]-q[0], dz=p[1]-q[1], d=Math.hypot(dx,dz);
    if(d>=2*RAD||d<1e-6) continue;
    dx/=d; dz/=d; const ov=2*RAD-d, ma=a.stats.mass, mb=b.stats.mass, t=ma+mb;
    a.x+=dx*ov*mb/t; a.z+=dz*ov*mb/t; b.x-=dx*ov*ma/t; b.z-=dz*ov*ma/t;
    const rv=(a.vx-b.vx)*dx+(a.vz-b.vz)*dz;
    if(rv<0){ const j=-(1.3)*rv/(1/ma+1/mb); a.vx+=dx*j/ma; a.vz+=dz*j/ma; b.vx-=dx*j/mb; b.vz-=dz*j/mb; hit=Math.max(hit,-rv); }
  }
  return hit;
}
