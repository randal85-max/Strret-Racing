export const CREDIT = 'Developed by CA Randal Rodrigues';
// top: m/s, accel/brake: m/s^2, grip: lateral m/s^2, mass: kg
export const CARS = [
 {id:'striker', name:'Striker GT', cls:'D', price:0,      top:56, accel:9,   brake:19, grip:17, mass:1350, turn:1.00, color:0x2d7dff, L:4.3,W:1.95,H:1.0, style:'coupe'},
 {id:'vento',   name:'Vento RS',   cls:'D', price:18000,  top:59, accel:10,  brake:20, grip:19, mass:1200, turn:1.12, color:0xffd21f, L:4.0,W:1.90,H:1.05,style:'hatch'},
 {id:'bulldog', name:'Bulldog V8', cls:'C', price:32000,  top:66, accel:12,  brake:19, grip:16, mass:1750, turn:0.90, color:0xff5a1f, L:4.8,W:2.05,H:1.05,style:'muscle'},
 {id:'kaze',    name:'Kaze Z',     cls:'C', price:45000,  top:68, accel:11.5,brake:22, grip:18, mass:1420, turn:1.15, color:0xeeeeee, L:4.4,W:1.95,H:0.98,style:'coupe'},
 {id:'rallye',  name:'Rallye AWD', cls:'B', price:62000,  top:69, accel:13,  brake:23, grip:22, mass:1500, turn:1.08, color:0x1747c9, L:4.4,W:1.90,H:1.12,style:'hatch'},
 {id:'bavaria', name:'Bavaria M',  cls:'B', price:85000,  top:74, accel:13,  brake:24, grip:21, mass:1600, turn:1.05, color:0x18a558, L:4.6,W:2.00,H:1.04,style:'muscle'},
 {id:'stutt',   name:'Stuttgart S',cls:'A', price:130000, top:80, accel:14.5,brake:27, grip:23, mass:1450, turn:1.12, color:0xc9c9d1, L:4.5,W:2.00,H:0.96,style:'gt'},
 {id:'toro',    name:'Toro V10',   cls:'A', price:190000, top:85, accel:15.5,brake:27, grip:23, mass:1550, turn:1.02, color:0xa7ff1f, L:4.6,W:2.12,H:0.90,style:'super'},
 {id:'cavallo', name:'Cavallo F8', cls:'S', price:260000, top:88, accel:16.5,brake:29, grip:24, mass:1430, turn:1.10, color:0xd9101e, L:4.6,W:2.08,H:0.90,style:'super'},
 {id:'mac',     name:'Apex 720',   cls:'S', price:340000, top:91, accel:17,  brake:30, grip:25, mass:1330, turn:1.14, color:0xff8a00, L:4.6,W:2.08,H:0.90,style:'super'},
 {id:'regent',  name:'Regent W16', cls:'X', price:600000, top:105,accel:19,  brake:31, grip:25, mass:1950, turn:0.98, color:0x0c1a4a, L:4.8,W:2.15,H:0.94,style:'hyper'},
 {id:'phantom', name:'Phantom EV', cls:'X', price:750000, top:100,accel:22,  brake:32, grip:27, mass:1700, turn:1.08, color:0x6a11cb, L:4.7,W:2.12,H:0.90,style:'hyper'},
];
export const PERF = {
 engine:      {label:'Engine',        base:2500, info:'+7% acceleration, +3% top speed per level'},
 turbo:       {label:'Turbocharger',  base:3000, info:'+8% high-speed pull per level'},
 transmission:{label:'Transmission',  base:2200, info:'+4% top speed, faster shifts per level'},
 suspension:  {label:'Suspension',    base:1800, info:'+7% steering response per level'},
 brakes:      {label:'Brakes',        base:1500, info:'+12% braking force per level'},
 tyres:       {label:'Tyres',         base:2000, info:'+8% cornering grip per level'},
 nitro:       {label:'Nitro capacity',base:2000, info:'+30% nitro tank per level'},
};
export const MAX_LEVEL = 3;
export const perfCost = (car, key, lvl) => Math.round(PERF[key].base*(lvl+1)*(1+car.price/150000)/100)*100;
export function statsFor(car, up={}) {
  const l = k => up[k]||0;
  return {
    top: car.top*(1+0.03*l('engine'))*(1+0.04*l('transmission')),
    accel: car.accel*(1+0.07*l('engine')),
    turbo: 0.08*l('turbo'),
    shift: Math.max(0.05, 0.22-0.05*l('transmission')),
    brake: car.brake*(1+0.12*l('brakes')),
    grip: car.grip*(1+0.08*l('tyres')),
    turn: car.turn*(1+0.07*l('suspension')),
    nitroCap: 100*(1+0.3*l('nitro')),
    mass: car.mass,
  };
}
export const CAR_REP={D:0,C:200,B:600,A:1500,S:2800,X:4500};
export const PART_REP=[0,300,1200];
export const COSMETIC = {
 paint:   {label:'Paint', price:500, opts:[['Factory',null],['Racing Red',0xe10600],['Midnight',0x111319],['Pearl White',0xf4f4f8],['Electric Blue',0x0066ff],['Toxic Green',0x39ff14],['Sunset Orange',0xff6a00],['Royal Purple',0x7b1fe0],['Gold',0xd4a017],['Hot Pink',0xff2e93]]},
 finish:  {label:'Finish', price:800, opts:[['Metallic'],['Gloss'],['Matte'],['Chrome']]},
 wheels:  {label:'Wheels', price:1200, opts:[['Stock 5-spoke'],['Mesh'],['Turbofan'],['Gold 3-spoke']]},
 spoiler: {label:'Spoiler', price:1500, opts:[['None'],['Lip'],['Street wing'],['GT wing']]},
 bodykit: {label:'Body kit', price:3000, opts:[['Stock'],['Wide arches'],['Race kit']]},
 front:   {label:'Front bumper', price:1000, opts:[['Stock'],['Splitter'],['Aggressive intakes']]},
 rear:    {label:'Rear bumper', price:1000, opts:[['Stock'],['Diffuser'],['Race diffuser']]},
 vinyl:   {label:'Vinyl wrap', price:900, opts:[['None'],['Twin stripes'],['Side slash'],['Flames'],['Chequer']]},
 tint:    {label:'Window tint', price:400, opts:[['Light'],['Dark'],['Limo black'],['Blue mirror']]},
 neon:    {label:'Neon underglow', price:1500, opts:[['None'],['Cyan',0x00f0ff],['Magenta',0xff00d4],['Green',0x39ff14],['Red',0xff1a1a],['Purple',0x8a2bff]]},
};
export const eventUnlocked=(e,rep)=>rep>=DISTRICTS_REP(e.district);
const DISTRICTS_REP=id=>DISTRICTS.find(d=>d.id===id).rep;
export const DISTRICTS = [
 {id:'downtown', name:'Downtown', rep:0},
 {id:'residential', name:'Maple Heights', rep:300},
 {id:'industrial', name:'Ironworks', rep:900},
 {id:'waterfront', name:'Waterfront', rep:1800},
 {id:'highway', name:'Ring Expressway', rep:2800},
];
export function districtAt(x,z){
  if(Math.abs(x)>640||Math.abs(z)>640) return 'highway';
  if(z>320) return 'waterfront';
  if(x<-240) return 'residential';
  if(x>240) return 'industrial';
  return 'downtown';
}
export const HEAT_REP = [0,0,400,1200,2400,4000]; // rep needed to unlock heat level i
export const maxHeat = rep => { let h=1; for(let i=2;i<=5;i++) if(rep>=HEAT_REP[i]) h=i; return h; };
// route points are [x,z] on road grid (lines at -720+160k)
export const EVENTS = [
 {id:'sp1', type:'sprint',  name:'Downtown Dash',   district:'downtown', cash:4000, rep:120, pts:[[-240,240],[-240,-80],[80,-80],[80,-400],[240,-400]], rivals:3, skill:.72},
 {id:'ci1', type:'circuit', name:'Core Loop',       district:'downtown', cash:6000, rep:160, laps:3, pts:[[-80,0],[-80,-240],[80,-240],[80,80],[-80,80],[-80,0]], rivals:3, skill:.75},
 {id:'tt1', type:'timetrial',name:'Clock Breaker',  district:'downtown', cash:4500, rep:120, pts:[[-80,-240],[80,-240],[80,80],[-240,80],[-240,-240],[-80,-240]], laps:2},
 {id:'dr1', type:'drift',   name:'Sideways Square', district:'downtown', cash:4000, rep:140, time:75, target:2500, pts:[[160,-80],[240,-80],[240,80],[80,80],[80,-80],[160,-80]]},
 {id:'st1', type:'speedtrap',name:'Radar Run',      district:'downtown', cash:4500, rep:130, target:165, pts:[[-240,-400],[240,-400],[240,80],[-240,80]]},
 {id:'pe1', type:'escape',  name:'First Heat',      district:'downtown', cash:5000, rep:180, heat:1, pts:[[80,0],[80,-80]]},
 {id:'sp4', type:'sprint',  name:'Skyway and Under',district:'downtown', cash:6500, rep:170, pts:[[-80,-400],[0,-400],[0,240],[320,240],[320,-400],[400,-400]], rivals:3, skill:.76},
 {id:'sp2', type:'sprint',  name:'Suburb Sprint',   district:'residential', cash:7000, rep:200, pts:[[-560,560],[-560,80],[-400,80],[-400,-240],[-560,-240],[-560,-560]], rivals:4, skill:.8},
 {id:'ci2', type:'circuit', name:'Maple Circuit',   district:'residential', cash:9000, rep:240, laps:3, pts:[[-560,-240],[-560,-400],[-400,-400],[-400,-80],[-560,-80],[-560,-240]], rivals:4, skill:.82},
 {id:'ci3', type:'circuit', name:'Ironworks GP',    district:'industrial', cash:12000, rep:300, laps:3, pts:[[560,0],[560,-400],[400,-400],[400,240],[560,240],[560,0]], rivals:4, skill:.85},
 {id:'dr2', type:'drift',   name:'Foundry Drift',   district:'industrial', cash:9000, rep:260, time:80, target:5000, pts:[[480,-560],[560,-560],[560,-400],[400,-400],[400,-560],[480,-560]]},
 {id:'pe2', type:'escape',  name:'Hot Pursuit',     district:'industrial', cash:12000, rep:350, heat:3, pts:[[400,0],[400,-80]]},
 {id:'sp3', type:'sprint',  name:'Bridge Burner',   district:'waterfront', cash:13000, rep:320, pts:[[-560,400],[-240,400],[-240,240],[80,240],[80,560],[560,560]], rivals:5, skill:.88},
 {id:'st2', type:'speedtrap',name:'Harbour Traps',  district:'waterfront', cash:12000, rep:300, target:180, pts:[[-400,560],[80,560],[560,560],[560,400]]},
 {id:'hw1', type:'highway', name:'Ring Rush',       district:'highway', cash:20000, rep:450, laps:1, pts:[[0,720],[-720,720],[-720,-720],[720,-720],[720,720],[0,720]], rivals:5, skill:.9},
 {id:'hw2', type:'highway', name:'Legend Highway',  district:'highway', cash:40000, rep:800, laps:2, pts:[[0,-720],[720,-720],[720,720],[-720,720],[-720,-720],[0,-720]], rivals:5, skill:.97},
 {id:'pe3', type:'escape',  name:'Most Wanted',     district:'highway', cash:30000, rep:900, heat:5, pts:[[-240,0],[-240,-80]]},
];
export const TYPE_LABEL = {sprint:'Sprint Race',circuit:'Circuit Race',timetrial:'Time Trial',drift:'Drift Challenge',speedtrap:'Speed Trap',escape:'Police Escape',highway:'Highway Race'};
