import {Vector3,Vector4} from 'three'
import {ease,clamp} from './world.js'
import {sunPath} from './daylight.js'

// A world-space tube follows the path the rider actually flew. Retain
// bends and changes in speed, collapse long straight stretches into a
// single segment. Time of passage is interpolated independently of FPS.
export const wakeLife=6.35
export const maxLinks=22
const step=.052
const point=()=>({p:new Vector3(),t:0,power:0,vapor:0})
function set(q,p,t,power,vapor){q.p.copy(p);q.t=t;q.power=power;q.vapor=vapor;return q}
export function cloudTrack(){
 const history=Array.from({length:Math.ceil(wakeLife/step)+3},point)
 const head=point(),lead=point(),previous=point(),delta=new Vector3(),off=new Vector3()
 const links=Array.from({length:maxLinks*4},()=>new Vector4())
 const low=new Vector3(),high=new Vector3()
 const tail=Array.from({length:maxLinks*2},()=>new Vector3())
 const uniforms={vortexTail:{value:tail},vortexData:{value:links},vortexTotal:{value:0},vortexMin:{value:low},vortexMax:{value:high}}
 let start=0,size=0,last=0
 const at=i=>history[(start+i)%history.length]
 const append=(p,t,w,vapor)=>{
   start=(start+history.length-1)%history.length
   size=Math.min(size+1,history.length)
   set(at(0),p,t,w,vapor)
 }
 const get=i=>i<0?lead:i===0?head:at(i-1)
 function pack(a,b,now){
   if(Math.max(a.power,b.power)<.007||now-b.t>wakeLife+.23)return
   const i=uniforms.vortexTotal.value*4
   delta.subVectors(b.p,a.p)
   const len=delta.lengthSq()
   if(len<.0005)return
   links[i].set(a.p.x,a.p.y,a.p.z,now-a.t)
   links[i+1].set(delta.x,delta.y,delta.z,a.t-b.t)
   links[i+2].set(1/len,a.power,b.power,Math.sqrt(len))
   links[i+3].set(a.vapor,b.vapor,0,0)
   low.min(a.p).min(b.p);high.max(a.p).max(b.p)
   uniforms.vortexTotal.value++
 }
 // Rank straight-segment approximations by their worst position,
 // strength or density error. Split that interval first. This bounds
 // shader work without dropping the oldest half of a tight turn.
 const next=new Uint16Array(history.length+1)
 const divide=new Uint16Array(next.length),cost=new Float64Array(next.length)
 function measure(i,j,t){
   next[i]=j;cost[i]=0
   if(j<=i+1)return
   const a=get(i),b=get(j)
   delta.subVectors(b.p,a.p)
   const duration=Math.max(.00001,a.t-b.t)
   // Keep some samples on very long straight runs for the near-jet
   // age gradient. Position and power take priority over this bound.
   let worst=duration/1.9,where=(i+j)>>1
   for(let k=i+1;k<j;k++){
     const m=get(k),u=(a.t-m.t)/duration
     off.subVectors(m.p,a.p).addScaledVector(delta,-u)
     const tolerance=.27+(t-m.t)*.53
     const power=m.power-a.power-(b.power-a.power)*u
     const vapor=m.vapor-a.vapor-(b.vapor-a.vapor)*u
     const w=Math.max(m.power,a.power,b.power)
     const priority=Math.max(off.lengthSq()*Math.min(1,w*10)/(tolerance*tolerance),
       power*power*219,vapor*vapor*43*w)
     if(priority>worst){worst=priority;where=k}
   }
   divide[i]=where;cost[i]=worst
 }
 function advance(t,p,v,boost,duo,reset,vapor=1){
   const dt=t-previous.t
   const speed=v.length(),band=ease(445,600,p.y)*(1-ease(2970,3120,p.y))
   const power=band*ease(13,81,speed)*(.62+.38*boost)*(duo?1.093:1)*ease(0,.16,vapor)
   if(reset||dt<0||dt>.2){
     size=0;start=0;last=t
     set(previous,p,t,power,vapor);append(p,t,power,vapor)
   }
   if(dt>0&&!reset){
     while(last+step<=t){
       last+=step
       const u=clamp((last-previous.t)/dt)
       off.lerpVectors(previous.p,p,u)
       append(off,last,previous.power+(power-previous.power)*u,previous.vapor+(vapor-previous.vapor)*u)
     }
   }
   set(head,p,t,power,vapor);set(previous,p,t,power,vapor)
   while(size>0&&t-at(size-1).t>wakeLife+.17)size--
   uniforms.vortexTotal.value=0
   low.setScalar(1e8);high.setScalar(-1e8)
   if(!power&&!at(0).power){
     let active=false
     for(let i=1;i<size;i++)if(at(i).power>.007){active=true;break}
     if(!active)return
   }
   if(power>.01){
     // Bow pressure travels ahead of the rider and tapers to a point.
     const reach=19+power*(57+speed*.202)
     set(lead,p,t+reach/Math.max(52,speed),.001,vapor)
     lead.p.addScaledVector(v,reach/speed)
     pack(lead,head,t)
   }
   if(size){
     measure(0,size,t)
     for(let n=1+uniforms.vortexTotal.value;n<maxLinks;n++){
       let highCost=1,best=-1
       for(let i=0;i<size;i=next[i]){
         if(cost[i]>highCost){highCost=cost[i];best=i}
       }
       if(best<0)break
       const mid=divide[best],end=next[best]
       measure(best,mid,t);measure(mid,end,t)
     }
     for(let i=0;i<size;i=next[i])pack(get(i),get(next[i]),t)
   }
   // Build bounds for every suffix, including disconnected stretches.
   // Pad each segment once for the float32 uniforms, even far beyond the
   // map origin. A returning rider can cross an older part of the wake.
   const guard=.25+Math.max(low.length(),high.length())*2e-6
   for(let j=uniforms.vortexTotal.value-1;j>=0;j--){
     const a=links[j*4],b=links[j*4+1],min=tail[2*j],max=tail[2*j+1]
     min.set(a.x+b.x,a.y+b.y,a.z+b.z)
     max.copy(min);min.min(a).addScalar(-guard);max.max(a).addScalar(guard)
     if(j+1<uniforms.vortexTotal.value){min.min(tail[2*j+2]);max.max(tail[2*j+3])}
   }
   low.addScalar(-92);high.addScalar(92)
 }
 return {advance,uniforms}
}

// Probe unperturbed air rather than the hole we just opened. Detect the
// upper edge of a real bank and reject tiny gaps, descending, time edits,
// teleports, photo orbits and repeated flashes within the same crossing.
export function cloudMotion(sample){
 const track=cloudTrack()
 const state={inside:0,light:0,edge:0,age:12,strength:0,crossings:0,density:0,wind:0,near:0}
 const sun=new Vector3(),old=new Vector3()
 let last=-1,transit=-1,amount=0,armed=false,base=0,peak=0,now=0
 function advance(f){
   const {p,v,clock:t}=f
   const dt=t-last
   const reset=f.transit!==transit||dt<0||dt>.218||old.distanceToSquared(p)>(4+dt*383)**2
   if(!reset&&dt<=0)return
   old.copy(p);transit=f.transit;last=t
   if(reset){
     state.age=12;state.strength=state.light=state.edge=state.wind=state.inside=0
     amount=0;armed=false;peak=0;base=p.y
   }else state.age+=dt
   const {x,y,z}=p
   const valid=y>540&&y<3050
   const read=(dx,dy,dz)=>sample(x+dx,y+dy,z+dz,t,1,f.weather?.cover||0)
   let density=0,near=0
   if(valid){
     density=read(0,0,0)*.38+(read(6,3,-3)+read(-6,-3,3))*.21+
       (read(-2,7,-4)+read(2,-7,4))*.10
     const low=.5*(read(-7,-32,4)+read(7,-32,-4))
     const lifted=.49*read(0,-58,0)+.27*(read(9,-52,-7)+read(-9,-51,7))
     near=ease(.01,.68,Math.max(density,read(0,16,0)*.73,low,read(0,-17,0),.61*lifted))
   }
   state.near+= (near-state.near)*(reset?1:1-Math.exp(-dt*(near>state.near?21:9.4)))
   track.advance(t,p,v,f.boost,f.paired||f.film!==null,reset,state.near)
   state.density=density
   state.inside+=((ease(.016,.69,density))-state.inside)*(reset?1:1-Math.exp(-dt*(density>state.inside?7.7:13.4)))
   const rising=v.y>7&&p.y>=now-.001
   now=y
   state.wind=Math.max(state.inside,.61*state.near)*ease(10,150,f.speed)
   if(reset)return
   if(rising&&density>.18){
     if(amount<.01)base=y
     amount+=dt*(.17+.83*density)*Math.min(292,v.y)
     peak=Math.max(peak,v.y)
     if(amount>23&&y-base>31)armed=true
   }else if(!rising||!valid){
     amount=peak=0;armed=false
   }else if(!armed)amount=Math.max(0,amount-dt*31)
   if(armed&&density<.28){
     const above=.25*read(0,13,0)+.26*read(2,29,1)+.24*read(-2,55,0)+.16*read(3,90,0)+.09*read(0,135,0)
     if(above<.091&&density<.173){
       const day=ease(-.007,.118,sunPath(f.hour,sun).y)
       if(day>.005&&state.age>2.6&&f.film===null&&!f.photo){
         state.age=0
         state.strength=day*(.39+.61*ease(8,131,peak))*(.72+.28*ease(23,121,amount))
         state.crossings++
       }
       amount=peak=0;armed=false
     }
   }
   const a=state.age
   state.light=state.strength*ease(0,.079,a)*(1-ease(.096,1.52,a))*Math.exp(-1.17*Math.max(0,a-.112))
   state.edge=state.strength*ease(0,.065,a)*(1-ease(.074,.453,a))
 }
 return {state,advance,uniforms:track.uniforms,sample}
}
