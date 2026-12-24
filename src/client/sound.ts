import {bearing,clamp,dist,type Point,type Shot} from '../shared/world.ts'
import {isGun,guns} from '../shared/firearms.ts'
import {FIRE,SCATTER} from '../shared/gunnery.ts'
import type {Effect} from '../shared/protocol.ts'
/** Entirely synthesized locally. No playback until the first user gesture. */
export class Sound {
  enabled=localStorage.getItem('gw:sound')!=='0'
  private ctx?:AudioContext
  private out?:GainNode
  private surf?:GainNode
  private waves?:AudioBuffer
  private noise?:AudioBuffer
  private channels:StereoPannerNode[]=[]
  private channel?:AudioNode
  private passed=new Set<number>()
  private nextPing=0
  unlock(){
    if(!this.enabled||!window.AudioContext)return
    if(this.ctx){if(this.ctx.state==='suspended')void this.ctx.resume();return}
    const c=this.ctx=new AudioContext()
    this.out=c.createGain();this.out.gain.value=.53;const limiter=c.createDynamicsCompressor()
    limiter.threshold.value=-9;limiter.knee.value=8;limiter.ratio.value=7
    limiter.attack.value=.002;limiter.release.value=.17
    this.out.connect(limiter).connect(c.destination)
    for(let i=-5;i<=5;i++){
      const pan=c.createStereoPanner()
      pan.pan.value=i*.18;pan.connect(this.out);this.channels.push(pan)
    }
    const noise=this.noise=c.createBuffer(1,c.sampleRate*3,c.sampleRate)
    const white=noise.getChannelData(0)
    for(let i=0;i<white.length;i++)white[i]=Math.random()*2-1
    const n=c.sampleRate*4,buf=this.waves=c.createBuffer(1,n,c.sampleRate),data=buf.getChannelData(0)
    let last=0
    for(let k=0;k<n;k++){last=.94*last+.063*(Math.random()*2-1);data[k]=last}
    const ambient=c.createBufferSource(),filter=c.createBiquadFilter()
    ambient.buffer=buf;ambient.loop=true;filter.type='lowpass';filter.frequency.value=840
    this.surf=c.createGain();this.surf.gain.value=.072
    ambient.connect(filter).connect(this.surf).connect(this.out);ambient.start()
    const lfo=c.createOscillator(),amount=c.createGain()
    lfo.frequency.value=.19;amount.gain.value=.047
    lfo.connect(amount).connect(this.surf.gain);lfo.start()
  }
  mute(muted:boolean){
    this.enabled=!muted
    if(this.enabled)this.unlock()
    if(this.ctx&&this.out)this.out.gain.setTargetAtTime(this.enabled?.53:0,this.ctx.currentTime,.022)
    localStorage.setItem('gw:sound',this.enabled?'1':'0')
  }
  private tone(f:number,duration:number,gain:number,after=0,end=f,type:OscillatorType='sine'){
    if(!this.enabled||!this.ctx||!this.out)return
    const c=this.ctx,t=c.currentTime+after,o=c.createOscillator(),g=c.createGain()
    o.type=type;o.frequency.setValueAtTime(f,t);o.frequency.exponentialRampToValueAtTime(end,t+duration)
    g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(gain,t+.011)
    g.gain.exponentialRampToValueAtTime(.0001,t+duration)
    o.connect(g).connect(this.channel??this.out);o.start(t);o.stop(t+duration+.03)
  }
  private rush(d:number,v:number,cutoff:number){
    if(!this.enabled||!this.ctx||!this.out||!this.waves)return
    const c=this.ctx,t=c.currentTime,src=c.createBufferSource(),g=c.createGain(),filter=c.createBiquadFilter()
    src.buffer=this.waves;filter.type='lowpass';filter.frequency.value=cutoff
    g.gain.setValueAtTime(v,t);g.gain.exponentialRampToValueAtTime(.001,t+d)
    src.connect(filter).connect(g).connect(this.channel??this.out)
    src.start(t);src.stop(t+d)
  }
  // Short pressure crack, resonant wood and a longer low-frequency tail
  // use different envelopes. Random buffer offsets keep volleys from phasing.
  private band(freq:number,end:number,seconds:number,amount:number,delay=0,q=.76){
    if(!this.ctx||!this.out||!this.enabled||!this.noise)return
    const c=this.ctx, t=c.currentTime+delay
    const src=c.createBufferSource(),filter=c.createBiquadFilter(),env=c.createGain()
    src.buffer=this.noise
    filter.type='bandpass';filter.Q.value=q
    filter.frequency.setValueAtTime(freq,t);filter.frequency.exponentialRampToValueAtTime(end,t+seconds)
    env.gain.setValueAtTime(.001,t);env.gain.linearRampToValueAtTime(amount,t+.003)
    env.gain.exponentialRampToValueAtTime(.001,t+seconds)
    src.connect(filter).connect(env).connect(this.channel??this.out)
    src.start(t,Math.random()*.8);src.stop(t+seconds+.01)
  }
  private cannon(v:number){
    const k=.95+Math.random()*.1
    this.band(3300*k,420,.19,.93*v)
    this.band(690*k,92,.61,1.91*v,.008)
    this.tone(143*k,.29,.84*v,.005,46,'triangle')
    this.tone(82*k,1.03,1.17*v,.016,29)
    this.band(160*k,51,1.87,2.6*v,.035,.52)
    this.band(640,84,.73,.61*v,.184)
    this.band(418,72,.88,.38*v,.326)
    this.tone(310*k,.224,.17*v,.094,109,'triangle')
  }
  private timber(v:number){
    this.band(2110,495,.32,v)
    this.band(365,113,.75,1.96*v,.014)
    this.tone(117,.67,.97*v,0,36,'triangle')
    for(let i=0;i<6;i++){
      const f=260+Math.random()*520,t=.03+i*.043+Math.random()*.043
      this.tone(f,.14,.23*v,t,f*.38,'triangle')
      this.band(f*3,f,.15,.56*v,t,1.21)
    }
    this.band(201,79,.93,1.5*v,.12)
  }
  effect(e:Effect,pos:Point,yaw:number){
    const loud=e.type==='ram'||e.type==='impact'||e.type==='splash'||e.type==='sink'||(e.type==='fire'&&(e.n===0||e.n===5))
    const src=e.x!=null&&e.z!=null?{x:e.x,z:e.z}:undefined
    const d=src?dist(pos,src):0
    const amount=clamp(1-d/(loud?164:75),0,1)
    if(!this.enabled||amount<.01)return
    const side=src?Math.sin(bearing(pos,src)-yaw)*Math.min(1,d/8):0
    const type=e.type==='fire'?(e.n!=null&&isGun(e.n)?guns[e.n].sound:e.n===0?'cannon':'cut'):e.type==='impact'?e.surface:e.type
    if(type)this.play(type,amount*(type!=='cannon'&&e.ammo===SCATTER?.28:1),side,e.ammo)
  }
  signal(level:number){
    const c=this.ctx
    if(!c||!this.enabled||!level||c.currentTime<this.nextPing)return
    this.nextPing=c.currentTime+[0,1.35,.84,.49][level]
    this.channel=this.out
    this.tone(580+level*184,.17,.088)
    if(level===3)this.tone(1380,.14,.062,.088)
  }
  flybys(shots:Shot[],team:number,pos:Point & {y:number},yaw:number){
    for(const id of this.passed)if(!shots.some(o=>o.id===id))this.passed.delete(id)
    if(!this.enabled)return
    for(const o of shots){
      if(o.team===team||this.passed.has(o.id))continue
      const dx=pos.x-o.x,dz=pos.z-o.z,d=Math.hypot(dx,dz,pos.y-o.y)
      if(d>18||dx*o.vx+dz*o.vz<=0)continue
      this.passed.add(o.id)
      this.play('flyby',o.ammo===SCATTER?.17:.71,Math.sin(bearing(pos,o)-yaw))
    }
  }
  play(type:string,volume=1,pan=0,ammo=0){
    if(!this.enabled||!this.ctx)return
    this.channel=this.channels[5+Math.round(clamp(pan,-1,1)*5)]
    const v=clamp(volume,.01,1)
    switch(type){
      case 'bank':case 'win':case 'board':
        (type==='win'?[392,494,587,784,988,1175,1568]:type==='bank'?[523,659,784,1047]:[294,440,554]).forEach((n,i)=>{
          this.tone(n,.79,.154*v,i*.119);this.tone(n*2,.33,.045*v,i*.119)
        });break
      case 'bell':this.tone(988,.29,.124*v);this.tone(1318,.4,.11*v,.085);break
      case 'scan':this.tone(1200,.95,.16*v,0,640);break
      case 'cannon':
        this.cannon(v)
        if(ammo===SCATTER)for(let j=0;j<6;j++)this.band(5100-j*392,620,.16,.69*v,.025*j)
        if(ammo===FIRE){this.band(1240,74,1.13,1.72*v,.034);this.tone(108,.84,.8*v,.08,33,'triangle')}
        break
      case 'ram':
        this.timber(v);this.tone(108,.87,v,.04,28);this.band(404,91,.96,2.32*v,.084)
        this.tone(262,.57,.23*v,.13,88,'sawtooth');this.rush(.7,2*v,1740);break
      case 'hull':
        if(ammo===SCATTER){this.band(2020,440,.18,1.69*v);this.tone(180,.28,v,0,69,'triangle');break}
        this.timber(v)
        if(ammo===FIRE){this.rush(1.56,3*v,2700);this.band(290,49,1.4,2.6*v,.02)}
        break
      case 'ground':this.band(755,142,.66,1.8*v);this.rush(.49,2*v,3200);break
      case 'pirate':this.tone(181,.38,.78*v,0,44,'triangle');this.band(766,189,.24,1.3*v);break
      case 'flyby':this.band(1250,235,.53,.67*v,0,3);this.tone(683,.39,.107*v,0,213);break
      case 'sink':this.timber(v);this.tone(198,1.67,.62*v,.19,41,'triangle')
        this.band(396,73,1.97,2.35*v,.36);this.band(1330,552,1.2,1.02*v,.62);break
      case 'rifle':
        this.band(4750,1420,.16,1.4*v);this.band(970,153,.73,1.65*v,.01)
        this.tone(211,.42,.6*v,.001,54,'triangle');this.band(1570,300,.72,.46*v,.18)
        this.band(2850,1100,.12,.37*v,.93);this.tone(488,.14,.12*v,1.82,250,'triangle');break
      case 'blunderbuss':
        this.band(2370,455,.31,1.52*v);this.band(415,70,.81,2.1*v,.01)
        this.tone(115,.48,.84*v,.002,33);this.band(3450,1400,.18,.41*v,1.1)
        this.band(560,280,.28,.87*v,1.6);break
      case 'fire':this.rush(.47,2*v,5300);this.tone(232,.34,.43*v,0,51,'triangle');this.band(2670,580,.2,.53*v);break
      case 'cut':this.rush(.19,.96*v,2200);break
      case 'hit':this.tone(580,.19,.26*v,0,231);break
      case 'hurt':this.tone(157,.32,.45*v,0,54,'triangle');break
      case 'splash':this.band(268,92,.5,1.47*v);this.band(1670,603,1.22,1.04*v,.038)
        this.band(3770,837,.86,.45*v,.29);break
      case 'click':this.tone(455,.095,.158,0,327,'triangle');break
      case 'plank':
        this.tone(146+Math.random()*20,.14,.14*v,0,62,'triangle')
        this.band(490,164,.15,.5*v,.006);break
      case 'walk':
        this.band(272,84,.16,.65*v)
        this.band(1750+Math.random()*690,720,.13,.16*v,.012);break
      case 'raid':
        this.tone(622,.33,.21,0,494,'triangle')
        this.tone(494,.42,.2,.17,330,'triangle');break
    }
  }
}
