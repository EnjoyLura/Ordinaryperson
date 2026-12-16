import {sunPath} from './daylight.js'
import {proximity} from './aerodynamics.js'
import {waterSound} from './cascades.js'
import {along,across,site,pavilion,platform,nearby,soffit} from './crossing.js'
import {ease} from './world.js'
const [bellX,bellZ]=site(pavilion,0)
export function audioEngine(settings,world){
 let ctx,master,noise,wind,windVolume,windTone,track,trackVolume,water,spray,rustle,hollow,bell
 const sun=sunPath(12)
 let gesture,shower,patters,rainLeaf,rainWater,capturing=false
 // A temporary branch of the game mix. Never request a microphone or a
 // system capture stream, and leave the speaker path connected on stop.
 function capture(){
   if(!ctx?.createMediaStreamDestination)return null
   const destination=ctx.createMediaStreamDestination()
   const audio=destination.stream.getAudioTracks()[0]
   if(!audio)return null
   master.connect(destination);capturing=true
   return {track:audio,release(){
     master.disconnect(destination)
     capturing=false;audio.stop()
     if(document.hidden)ctx.suspend()
   }}
 }
 function layer(type,hz,output=master){
   let src=ctx.createBufferSource(),tone=ctx.createBiquadFilter(),vol=ctx.createGain()
   src.buffer=noise;src.loop=true;tone.type=type;tone.frequency.value=hz;vol.gain.value=0
   src.connect(tone).connect(vol).connect(output)
   src.start(0,Math.random()*2)
   return [src,tone,vol]
 }
 // Individual rain contacts sit below a diffuse bed. Slightly different
 // loop lengths keep the water taps and leaf patter from repeating together.
 function contacts(pool){
   const rate=ctx.sampleRate,size=Math.ceil((pool?7.76:8.83)*rate)
   const buffer=ctx.createBuffer(2,size,rate)
   const player=ctx.createBufferSource(),level=ctx.createGain()
   level.gain.value=0
   let i=0
   const count=pool?223:432
   // Spread synthesis across the approach of the front. A first shower
   // must not stall the renderer while creating several seconds of audio.
   function fill(){
     const end=performance.now()+.71
     while(i<2*count){
       const samples=buffer.getChannelData(i++%2)
       const start=Math.floor(Math.random()*size)
       const pitch=(pool?660:1320)*(1+2.1*Math.random())*Math.PI*2/rate
       const strength=.14+.73*Math.random()**3
       const decay=Math.exp(-1/(rate*(.004+Math.random()*.013)))
       let env=strength,phase=0,low=0
       for(let j=0;env>.0017;j++){
         const attack=Math.min(1,j/(rate*.0014))
         env*=decay
         const noise=Math.random()*2-1
         low+=.31*(noise-low)
         phase+=pitch*(1+(pool?9:-4)*j/rate)
         const value=pool?.48*Math.sin(phase)+.37*low:.74*(noise-low)+.14*Math.sin(phase)
         samples[(start+j)%size]+=value*attack*env
       }
       if(performance.now()>=end){requestAnimationFrame(fill);return}
     }
     player.buffer=buffer;player.loop=true
     player.connect(level).connect(master);player.start()
   }
   requestAnimationFrame(fill)
   return level.gain
 }
 function sync(){
   if(!ctx)return
   master.gain.setTargetAtTime(settings.muted?0:settings.volume*.01,ctx.currentTime,.04)
   trackVolume.gain.setTargetAtTime(settings.music?.78:0,ctx.currentTime,.2)
 }
 function start(){
   if(ctx){if(ctx.state==='suspended')ctx.resume();return}
   ctx=new AudioContext()
   master=ctx.createGain();master.gain.value=0;master.connect(ctx.destination)
   noise=ctx.createBuffer(2,ctx.sampleRate*4,ctx.sampleRate)
   for(let j=0;j<2;j++){
     const a=noise.getChannelData(j)
     for(let i=0;i<a.length;i++)a[i]=Math.random()*2-1
   }
   ;[wind,windTone,windVolume]=layer('lowpass',500)
   water=layer('bandpass',918)[2]
   spray=layer('bandpass',2270)[2];hollow=layer('bandpass',247)[2]
   rustle=layer('bandpass',1450)[2]
   bell=ctx.createStereoPanner();bell.connect(master)
   trackVolume=ctx.createGain();trackVolume.connect(master)
   sync()
   fetch(window.JIANYOU.assets['flight.mp3']).then(r=>r.arrayBuffer()).then(bytes=>ctx.decodeAudioData(bytes)).then(buf=>{
     track=ctx.createBufferSource();track.buffer=buf;track.loop=true;track.connect(trackVolume);track.start()
   }).catch(()=>{})
 }
 function tone(from,to,length,amp,offset=0,out=master){
   const time=ctx.currentTime+offset,s=ctx.createOscillator(),g=ctx.createGain()
   s.frequency.setValueAtTime(from,time);s.frequency.exponentialRampToValueAtTime(to,time+length)
   s.connect(g).connect(out);g.gain.setValueAtTime(0,time);g.gain.linearRampToValueAtTime(amp,time+.017);g.gain.exponentialRampToValueAtTime(.0001,time+length)
   s.start(time);s.stop(time+length)
 }
 function thunder(delay,amp){
   const a=ctx.currentTime+delay
   const [s,t,g]=layer('lowpass',6400)
   t.frequency.setValueAtTime(6400,a);t.frequency.exponentialRampToValueAtTime(390,a+.165)
   t.frequency.exponentialRampToValueAtTime(85,a+.88)
   g.gain.setValueAtTime(0,a);g.gain.linearRampToValueAtTime(.45*amp,a+.004)
   g.gain.exponentialRampToValueAtTime(.095*amp,a+.094)
   g.gain.exponentialRampToValueAtTime(.001,a+.9);s.stop(a+.91)
   tone(117,36,.46,.31*amp,delay);tone(65,32,.95,.14*amp,delay+.05)
 }
 function cue(name,light=false){
   if(!ctx||settings.muted)return
   if(name==='change'){
     // Start a new sweep from silence, fading out any ringing from
     // the previous gesture if the player reverses in mid-motion.
     const a=ctx.currentTime
     gesture?.gain.setTargetAtTime(0,a,.046)
     gesture=ctx.createGain();gesture.connect(master)
     const [s,f,g]=layer('bandpass',740,gesture)
     f.frequency.setValueAtTime(light?390:4130,a)
     f.frequency.exponentialRampToValueAtTime(light?4190:477,a+.49)
     g.gain.linearRampToValueAtTime(.226,a+.227)
     g.gain.exponentialRampToValueAtTime(.0001,a+.827);s.stop(a+.85)
     const chord=light?[523.25,783.99,1174.66,1567.98]:[1567.98,1174.66,783.99,523.25]
     chord.forEach((n,i)=>tone(n,n*.998,1.17+i*.19,.033+i*.002,.087+i*.081,gesture))
     if(!light)tone(3135.96,3131,1.23,.018,.423,gesture)
   }else if(name==='dash'){
     const a=ctx.currentTime,[s,f,g]=layer('lowpass',1800)
     f.frequency.setValueAtTime(4700,a);f.frequency.exponentialRampToValueAtTime(90,a+.73)
     g.gain.setValueAtTime(0,a);g.gain.linearRampToValueAtTime(.49,a+.051);g.gain.exponentialRampToValueAtTime(.001,a+.81)
     s.stop(a+.86)
     tone(157,63,.31,.18);thunder(.186,1);thunder(.347,.58)
   }else if(name==='visit'){
     ;[523,784,1174,1568].forEach((n,i)=>tone(n,n*.998,2.1,.062-i*.011,.14*i))
   }else tone(659,660,.59,.032)
 }
 // A heel hit and a quieter toe roll share one contact event. Keep a
 // separate counter for each walker so resting, posing or stopping the
 // clock cannot keep a metronomic walking loop alive.
 const heard=[0,0]
 function footsteps(g,id,f,quiet){
   if(!g||g.steps===heard[id])return
   heard[id]=g.steps
   if(quiet||g.weight<.85||g.phase!=='walk')return
   const a=ctx.currentTime,pan=ctx.createStereoPanner()
   const az=f.look+f.orbitX
   const offset=(g.x-f.p.x)*Math.cos(az)+(g.z-f.p.z)*Math.sin(az)
   pan.pan.value=Math.tanh(.42*offset+.062*g.stepSide)
   pan.connect(master)
   const landing=g.impact>.56,hard=g.stone,snow=g.y>884||f.weather?.frost>.51
   const scale=(id?.39:1)*(landing?1.47:.86+.33*g.run)*(.92+.16*Math.random())
   const pitch=.91+.147*Math.random()+.034*g.stepSide
   function scuff(offset,freq,amp,duration,attack,type='bandpass'){
     const [src,filter,volume]=layer(type,freq*pitch,pan)
     const at=a+offset,stop=at+duration
     filter.Q.value=.71
     filter.frequency.exponentialRampToValueAtTime(freq*pitch*.57,stop)
     volume.gain.setValueAtTime(0,at)
     volume.gain.linearRampToValueAtTime(scale*amp,at+attack)
     volume.gain.exponentialRampToValueAtTime(.0001,stop)
     src.stop(stop+.008)
   }
   scuff(0,hard?751:417,hard?.29:.25,.132,.008,'lowpass')
   scuff(.021,hard?2680:snow?1550:3110,hard?.071:snow?.114:.057,snow?.242:.143,.013)
   scuff(.062-.022*g.run,hard?1205:snow?1910:2340,hard?.043:.061,hard?.083:.189,hard?.006:.026)
   if(hard)tone(154*pitch,63,.113,.044*scale,.002,pan)
   else if(landing)tone(101,42,.196,.049*scale,.003,pan)
 }
 let bird=4,nextBell=0,lastCrossing=0
 function update(f,dt,paused,preview=false){
   if(!ctx)return
   const t=f.clock
   const {x,y,z}=f.p
   const quiet=paused||settings.muted
   footsteps(f.gait,0,f,quiet)
   footsteps(f.escort?.gait,1,f,quiet||!f.escort.active)
   const pace=paused?0:Math.hypot(f.v.x,f.v.z)
   // Use the very same height and habitat falloff as the visible wake.
   const wake=pace>6&&!f.gait.weight?proximity(world,x,y,z,pace,f.boost):null
   const skim=wake?wake.wet*wake.force:0
   const grass=wake?wake.force*(1-wake.wet)*(.27+.73*wake.petal):0
   const flutter=.83+.12*Math.sin(t*37)+.05*Math.sin(t*76)
   rustle.gain.setTargetAtTime(grass*flutter*.078,ctx.currentTime,.074)
   spray.gain.setTargetAtTime(skim*(.11+.087*f.boost),ctx.currentTime,.102)
   let under=0
   if(!paused&&nearby(x,z)){
     const dist=Math.hypot(bellX-x,bellZ-z,platform+5-y)
     const azimuth=f.look+f.orbitX
     const side=((bellX-x)*Math.cos(azimuth)+(bellZ-z)*Math.sin(azimuth))/Math.max(1,dist)
     bell.pan.setTargetAtTime(.87*side,ctx.currentTime,.093)
     const gain=.032*(1-ease(8,53,dist))
     if(gain>.004&&t>nextBell&&!settings.muted){
       nextBell=t+5.3+5.2*Math.random()
       const note=Math.random()<.45?1174.65:1567.98
       tone(note,note*.997,2.4,gain,0,bell)
       tone(note*2.617,note*2.61,.8,gain*.135,.015,bell)
       tone(note*1.333,note*1.329,1.68,gain*.48,.29,bell)
     }
     under=(1-ease(3,12,Math.abs(along(x,z))))*(1-ease(9,16,Math.abs(across(x,z))))*(1-ease(7,12,y))
   }
   hollow.gain.setTargetAtTime(under*ease(.5,33,f.speed)*(.23+.24*f.boost),ctx.currentTime,.062)
   water.gain.setTargetAtTime(paused?.0:.204*waterSound(f.p),ctx.currentTime,.23)
   const cloud=f.cloud,windInCloud=cloud?.wind||0
   if(cloud&&lastCrossing!==cloud.crossings){
     lastCrossing=cloud.crossings
     if(!paused&&!settings.muted&&cloud.age<.24){
       const gain=cloud.strength
       const [s,freq,g]=layer('bandpass',670)
       const a=ctx.currentTime
       freq.frequency.setValueAtTime(590,a)
       freq.frequency.exponentialRampToValueAtTime(5230,a+.39)
       g.gain.setValueAtTime(0,a);g.gain.linearRampToValueAtTime(.266*gain,a+.079)
       g.gain.exponentialRampToValueAtTime(.0001,a+1.59);s.stop(a+1.6)
       tone(128,42,.49,.15*gain)
       for(const [i,hz]of [659.26,987.77,1318.51,1975.53].entries())
         tone(hz,hz*1.001,2.3,.029*gain,.058+i*.077)
     }
   }
   let rain=paused&&!preview?0:f.weather?.rain||0
   const snow=f.weather?.snow||0
   if(rain&&nearby(x,z)){
     const u=across(x,z),v=Math.abs(along(x,z))
     const arch=(1-ease(2.87,4.66,v))*(1-ease(soffit(u),soffit(u)+1.46,y))
     const roof=(1-ease(3.49,5.19,Math.max(Math.abs(u-pavilion),v)))*(1-ease(platform+6,platform+7.2,y))
     rain*=1-.76*Math.max(arch,roof)
   }
   if((rain||f.weather?.index===2)&&!shower){
     shower=layer('bandpass',1370)[2]
     patters=layer('highpass',4300)[2]
     rainLeaf=contacts(false);rainWater=contacts(true)
   }
   if(shower){
     const ground=rain?world.height(x,z):0
     const close=rain*(1-ease(3,39,y-Math.max(0,ground)))
     const foliage=rain?world.forest(x,z):0
     const lake=1-ease(-.14,.21,ground)
     const clock=f.weather.time
     rainWater.setTargetAtTime(.172*close*lake,ctx.currentTime,.21)
     rainLeaf.setTargetAtTime((.061+.067*foliage)*close*(1-lake),ctx.currentTime,.16)
     shower.gain.setTargetAtTime(rain*(.054+.009*Math.sin(.95*clock)),ctx.currentTime,.19)
     patters.gain.setTargetAtTime(rain*(.012+.002*Math.sin(1.6*clock+.4)),ctx.currentTime,.17)
   }
   windVolume.gain.setTargetAtTime(paused?.003:.037+.023*rain+.035*snow+.012*Math.sin(t*.85)+Math.min(.13,f.speed*.002)+.239*f.boost+.236*windInCloud,ctx.currentTime,.12)
   windTone.frequency.setTargetAtTime((390+98*rain-67*snow+Math.min(977,f.speed*6)+Math.sin(t*3)*88)*(1-.63*windInCloud)+781*(cloud?.light||0),ctx.currentTime,.108)
   if(!paused&&!settings.muted&&rain+snow<.3&&t>bird&&f.p.y<500&&f.speed<42){
     const height=sunPath(f.hour,sun).y
     if(height<-.063){
       // Short, separated calls leave the night sky quiet at altitude.
       bird=t+5+7*Math.random()
       if(y-world.ground(x,z)<22&&f.speed<11){
         const hz=2140+Math.random()*540
         for(let i=0;i<4;i++)tone(hz,hz*.965,.069,.0037,i*.088)
       }
     }else{
       bird=t+6+13*Math.random()
       tone(2100,3700,.179,.011);tone(3200,1700,.228,.008,.13);tone(2330,3000,.18,.006,.46)
     }
   }
 }
 function suspend(){
   // Suspending the audio clock as well as MediaRecorder can remove the
   // background interval twice from an AAC track. Keep a silent clock.
   if(capturing)master.gain.setTargetAtTime(0,ctx.currentTime,.015)
   else ctx?.suspend()
 }
 function resume(){ctx?.resume();sync()}
 return {start,sync,cue,update,capture,suspend,resume}
}
