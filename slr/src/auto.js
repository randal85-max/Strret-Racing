// test autopilot: drives the player along the active race route or road graph
import {driveTo,routeSpeed} from './game.js';
import {speedOf} from './physics.js';
export function autoInput(g){
  const R=g.race, p=g.player; if(!R) return {};
  const route=R.route, i=R.pi, sp=speedOf(p);
  const look=Math.min(route.length-1,i+Math.max(2,Math.round((5+sp*0.26)/6)));
  let [tx,tz]=route[look];
  if(R.cp<R.cps.length && i>R.cps[R.cp]+1) [tx,tz]=route[R.cps[R.cp]];
  const want=routeSpeed(route,i,p.x,p.z,p.stats,0.8);
  const inp=driveTo(p,tx,tz,want);
  if(want>p.stats.top*0.9 && p.vLong>20 && Math.abs(inp.steer)<0.12) inp.nitro=true;
  g._as=(g._as||0); if(sp<2 && R.state==='racing') g._as+=1/120; else if(!g._ar) g._as=0;
  if(g._as>1.5){ g._ar=1; g._as=0; }
  if(g._ar>0){ g._ar-=1/120; return {brake:1,steer:-inp.steer}; }
  return inp;
}
