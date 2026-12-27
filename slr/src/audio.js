// All sound is synthesised with WebAudio, so the game ships with no audio files.
export class Audio{
  constructor(){ this.ctx=null; this.vol={master:.8,music:.4,sfx:.8}; this.counts={}; }
  start(){
    if(this.ctx){ if(this.ctx.state==='suspended') this.ctx.resume(); return; }
    const AC=window.AudioContext||window.webkitAudioContext; if(!AC) return;
    const c=this.ctx=new AC();
    this.master=c.createGain(); this.master.connect(c.destination);
    this.sfxG=c.createGain(); this.sfxG.connect(this.master); this.musG=c.createGain(); this.musG.connect(this.master);
    const n=c.createBuffer(1,c.sampleRate*2,c.sampleRate), d=n.getChannelData(0); for(let i=0;i<d.length;i++) d[i]=Math.random()*2-1; this.noise=n;
    const osc=(type,f)=>{ const o=c.createOscillator(); o.type=type; o.frequency.value=f; o.start(); return o; };
    const gain=(v,to)=>{ const g=c.createGain(); g.gain.value=v; g.connect(to); return g; };
    const filt=(type,f,q,to)=>{ const x=c.createBiquadFilter(); x.type=type; x.frequency.value=f; x.Q.value=q; x.connect(to); return x; };
    const loopNoise=(to)=>{ const s=c.createBufferSource(); s.buffer=n; s.loop=true; s.connect(to); s.start(); return s; };
    // engine
    this.engG=gain(0,this.sfxG); this.engF=filt('lowpass',600,4,this.engG);
    this.eng=[osc('sawtooth',60),osc('square',30),osc('sawtooth',90)];
    this.eng.forEach((o,i)=>{ const g=gain([.5,.35,.18][i],this.engF); o.connect(g); });
    // turbo whistle
    this.turG=gain(0,this.sfxG); this.tur=osc('sine',900); this.tur.connect(this.turG);
    // tyre screech, nitro roar, city ambience, rain
    this.scrG=gain(0,this.sfxG); loopNoise(filt('bandpass',1900,9,this.scrG));
    this.nitG=gain(0,this.sfxG); loopNoise(filt('bandpass',700,.8,this.nitG));
    this.ambG=gain(0,this.sfxG); loopNoise(filt('lowpass',220,.5,this.ambG));
    this.rainG=gain(0,this.sfxG); loopNoise(filt('highpass',2500,.5,this.rainG));
    // siren
    this.sirG=gain(0,this.sfxG); this.sir=osc('square',700); this.sir.connect(filt('lowpass',1800,1,this.sirG));
    const lfo=osc('triangle',.7), lg=c.createGain(); lg.gain.value=260; lfo.connect(lg); lg.connect(this.sir.frequency);
    this.setVolumes(this.vol);
    this.step=0; this.nextT=c.currentTime+.1; this.timer=setInterval(()=>this.music(),90);
  }
  setVolumes(v){ this.vol={...this.vol,...v}; if(!this.ctx) return; this.master.gain.value=this.vol.master; this.sfxG.gain.value=this.vol.sfx; this.musG.gain.value=this.vol.music*.5; }
  set(p,v,t=.05){ p.setTargetAtTime(v,this.ctx.currentTime,t); }
  update(s){
    if(!this.ctx) return;
    const on=s.active?1:0, f=28+s.rpm/8200*150;
    this.set(this.eng[0].frequency,f); this.set(this.eng[1].frequency,f/2); this.set(this.eng[2].frequency,f*1.51);
    this.set(this.engF.frequency,350+s.rpm*.28+s.throttle*900);
    this.set(this.engG.gain,on*(.08+s.throttle*.1+s.rpm/8200*.05));
    this.set(this.tur.frequency,700+s.rpm*.35,.2); this.set(this.turG.gain,on*(s.throttle&&s.rpm>4500?.012:0),.25);
    this.set(this.scrG.gain,on*(s.skid?.14:0),.06); this.set(this.nitG.gain,on*(s.nitro?.3:0),.08);
    this.set(this.sirG.gain,on*s.siren*.09,.1); this.set(this.ambG.gain,on*.18,.5); this.set(this.rainG.gain,on*s.wet*.09,.5);
  }
  tone(f,dur,type='square',v=.2,to=this.sfxG,when=0,slide){
    const c=this.ctx, t=when||c.currentTime, o=c.createOscillator(), g=c.createGain(); o.type=type; o.frequency.setValueAtTime(f,t); if(slide) o.frequency.exponentialRampToValueAtTime(slide,t+dur);
    g.gain.setValueAtTime(v,t); g.gain.exponentialRampToValueAtTime(.001,t+dur); o.connect(g); g.connect(to); o.start(t); o.stop(t+dur+.02);
  }
  burst(f,dur,v,type='lowpass',when=0,to=this.sfxG){
    const c=this.ctx, t=when||c.currentTime, s=c.createBufferSource(), x=c.createBiquadFilter(), g=c.createGain(); s.buffer=this.noise; x.type=type; x.frequency.value=f;
    g.gain.setValueAtTime(v,t); g.gain.exponentialRampToValueAtTime(.001,t+dur); s.connect(x); x.connect(g); g.connect(to); s.start(t,Math.random()); s.stop(t+dur+.02);
  }
  play(name,v=1){
    this.counts[name]=(this.counts[name]||0)+1;
    if(!this.ctx) return;
    switch(name){
      case 'crash': this.burst(900,.5,Math.min(1,.2+v*.03)); this.tone(90,.25,'sine',.5,this.sfxG,0,35); break;
      case 'shift': this.burst(2600,.09,.16,'highpass'); this.tone(150,.08,'sawtooth',.12,this.sfxG,0,70); break;
      case 'nitro': this.tone(120,.6,'sawtooth',.25,this.sfxG,0,900); this.burst(3000,.7,.25,'bandpass'); break;
      case 'beep': this.tone(520,.18,'square',.2); break;
      case 'go': this.tone(1040,.5,'square',.22); break;
      case 'cp': this.tone(880,.09,'triangle',.3); this.tone(1320,.14,'triangle',.25,this.sfxG,this.ctx.currentTime+.08); break;
      case 'camera': this.burst(5000,.12,.4,'highpass'); this.tone(1500,.1,'sine',.25); break;
      case 'whoosh': this.burst(1200,.3,.3,'bandpass'); break;
      case 'win': [523,659,784,1047].forEach((f,i)=>this.tone(f,.28,'triangle',.3,this.sfxG,this.ctx.currentTime+i*.12)); break;
      case 'lose': [392,330,262].forEach((f,i)=>this.tone(f,.35,'sawtooth',.18,this.sfxG,this.ctx.currentTime+i*.16)); break;
      case 'siren': this.tone(600,.5,'square',.15,this.sfxG,0,1200); break;
      case 'reset': this.tone(300,.2,'sine',.3,this.sfxG,0,600); break;
      case 'click': this.tone(700,.05,'triangle',.15); break;
    }
  }
  music(){ // synthwave loop, scheduled slightly ahead
    const c=this.ctx; if(!c||c.state!=='running'||this.vol.music<=0){ if(c) this.nextT=c.currentTime+.1; return; }
    const S=60/112/4, roots=[45,41,48,43], hz=m=>440*Math.pow(2,(m-69)/12);
    while(this.nextT<c.currentTime+.35){
      const i=this.step%64, root=roots[(i/16)|0], t=this.nextT;
      if(i%4===0) this.tone(130,.14,'sine',.55,this.musG,t,40);
      if(i%8===4) this.burst(1800,.14,.25,'highpass',t,this.musG);
      if(i%2===1) this.burst(8000,.03,.14,'highpass',t,this.musG);
      if(i%2===0) this.tone(hz(root-12),S*1.6,'sawtooth',.16,this.musG,t);
      this.tone(hz(root+12+[0,7,12,15,12,7,3,7][i%8]),S*.9,'square',.045,this.musG,t);
      this.step++; this.nextT+=S;
    }
  }
}
