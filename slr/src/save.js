import {CARS, COSMETIC, PERF, MAX_LEVEL, EVENTS} from './data.js';
export const KEY='slr_save_v1';
export const fresh = () => ({v:1, t:0, cash:25000, rep:0, car:'striker', owned:{striker:newCar()}, wins:{}, best:{}, escapes:0, topSpeed:0, damage:0,
  settings:{master:.8, music:.4, sfx:.8, quality:'auto', touch:'auto', time:'cycle', weather:'auto'}});
export function newCar(){ return {up:{}, cos:{}, bought:{}}; }
export function sanitize(d){
  const f=fresh(); if(!d||typeof d!=='object') return f;
  const num=(v,def)=>Number.isFinite(v)&&v>=0?v:def;
  for(const k of ['cash','rep','escapes','topSpeed','damage','t']) f[k]=num(d[k],f[k]);
  f.damage=Math.min(100,f.damage);
  if(d.owned) for(const c of CARS){ const o=d.owned[c.id]; if(!o) continue; const n=newCar();
    for(const k in PERF) n.up[k]=Math.min(MAX_LEVEL, Math.floor(num(o.up?.[k],0)));
    for(const k in COSMETIC){ const i=o.cos?.[k]; if(Number.isInteger(i)&&i>=0&&i<COSMETIC[k].opts.length) n.cos[k]=i; }
    for(const k in (o.bought||{})) n.bought[k]=true;
    f.owned[c.id]=n; }
  if(f.owned[d.car]) f.car=d.car;
  for(const e of EVENTS){ if(d.wins?.[e.id]) f.wins[e.id]=num(d.wins[e.id],0); if(d.best?.[e.id]) f.best[e.id]=num(d.best[e.id],0); }
  Object.assign(f.settings, d.settings||{});
  return f;
}
const read = () => { try{ return JSON.parse(localStorage.getItem(KEY)); }catch(e){ return null; } };
export const store = {
  data: fresh(),
  async load(){
    let local=read(), disk=null;
    try{ const r=await fetch('save',{cache:'no-store'}); if(r.ok) disk=await r.json(); }catch(e){}
    const pick = disk && disk.v && (!local || (disk.t||0)>(local.t||0)) ? disk : local;
    this.data=sanitize(pick); return this.data;
  },
  save(){
    this.data.t=Date.now(); const s=JSON.stringify(this.data);
    try{ localStorage.setItem(KEY,s); }catch(e){}
    if(location.protocol.startsWith('http')) fetch('save',{method:'POST',headers:{'Content-Type':'application/json'},body:s,keepalive:true}).catch(()=>{});
  },
  reset(){ const s=this.data.settings; this.data=fresh(); this.data.settings=s; this.save(); }
};
