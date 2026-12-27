// garage / dealership transactions (pure; used by the UI and the tests)
import {CARS,PERF,COSMETIC,MAX_LEVEL,perfCost,CAR_REP,PART_REP} from './data.js';
import {newCar} from './save.js';
const fail=why=>({ok:false,why});
export function buyCar(s,id){
  const c=CARS.find(q=>q.id===id); if(!c) return fail('Unknown car');
  if(s.owned[id]) return fail('Already owned');
  if(s.rep<CAR_REP[c.cls]) return fail(`Needs ${CAR_REP[c.cls]} REP`);
  if(s.cash<c.price) return fail('Not enough cash');
  s.cash-=c.price; s.owned[id]=newCar(); s.car=id; return {ok:true};
}
export function selectCar(s,id){ if(!s.owned[id]) return fail('Not owned'); s.car=id; return {ok:true}; }
export function buyUpgrade(s,key){
  const c=CARS.find(q=>q.id===s.car), o=s.owned[s.car], l=o.up[key]||0;
  if(!PERF[key]) return fail('Unknown part');
  if(l>=MAX_LEVEL) return fail('Maxed out');
  if(s.rep<PART_REP[l]) return fail(`Needs ${PART_REP[l]} REP`);
  const cost=perfCost(c,key,l); if(s.cash<cost) return fail('Not enough cash');
  s.cash-=cost; o.up[key]=l+1; return {ok:true,cost};
}
export function applyCosmetic(s,key,i){
  const cat=COSMETIC[key], o=s.owned[s.car];
  if(!cat||!cat.opts[i]) return fail('Unknown option');
  const tag=key+':'+i, free=i===0||o.bought[tag];
  if(!free){ if(s.cash<cat.price) return fail('Not enough cash'); s.cash-=cat.price; o.bought[tag]=true; }
  o.cos[key]=i; return {ok:true,cost:free?0:cat.price};
}
