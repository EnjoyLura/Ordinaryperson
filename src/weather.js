import {ease} from './world.js'

export const weathers=Object.freeze([
 {name:'晴天',icon:'sun',cover:0},
 {name:'多云',icon:'cloudy',cover:.264},
 {name:'山雨',icon:'rain',cover:1},
 {name:'飞雪',icon:'snow',cover:.91}
])
export const transitionSeconds=5.6

// A change is the difference of two smooth steps. Their overlapping
// contributions telescope, so even a reversal during a shower preserves
// the current look and its first two derivatives. No timer or frame count.
const curve=x=>x*x*x*(10+x*(6*x-15))
const settle=(a,b,seconds,dt)=>Math.abs(a-b)<.0001?b:a+(b-a)*(-Math.expm1(-dt/seconds))
export function createWeather(){
 const weights=new Float64Array(weathers.length)
 const changes=[]
 let base=0,clock=0,droplets=0
 const state={index:0,time:0,progress:1,cover:0,shade:0,rain:0,snow:0,wet:0,frost:0,bow:0,wind:0,weights,restore,choose,advance}
 function valid(id){return Number.isInteger(id)&&id>=0&&id<weathers.length}
 function restore(id=0){
   changes.length=0
   clock=state.time=droplets=0
   base=state.index=valid(id)?id:0
   state.progress=1
   weights.fill(0);weights[base]=1
   advance(0,0)
   state.frost=state.snow;droplets=state.wet=state.rain
 }
 function choose(id=(state.index+1)%weathers.length){
   if(!valid(id)||id===state.index)return false
   const last=changes.at(-1)
   if(last&&last.start===clock){
     last.to=id
     if(last.from===id)changes.pop()
   }else changes.push({from:state.index,to:id,start:clock})
   state.index=id
   state.progress=changes.length?(clock-changes.at(-1).start)/transitionSeconds:1
   return true
 }
 function advance(dt,height,animate=true){
   if(animate)state.time+=dt
   // In photo mode a chosen front can still arrive, but a still frame
   // must not keep melting, accumulating snow or losing its rainbow.
   else if(!changes.length)dt=0
   if(changes.length){
     clock+=Math.max(0,dt)
     while(changes.length&&clock-changes[0].start>=transitionSeconds-1e-9){
       base=changes.shift().to
     }
     weights.fill(0);weights[base]=1
     for(const change of changes){
       const amount=curve((clock-change.start)/transitionSeconds)
       weights[change.from]-=amount
       weights[change.to]+=amount
     }
     state.progress=changes.length?(clock-changes.at(-1).start)/transitionSeconds:1
   }
   // The weather deck stays below the high clear air. A climb restores
   // the sun progressively while the player can still see clouds below.
   const low=1-ease(1320,1720,height)
   state.cover=weights[1]*weathers[1].cover+weights[2]+weights[3]*weathers[3].cover
   state.shade=state.cover*(1-ease(1330,1940,height))
   // Cloud and light lead the storm. Drops peter out before the sun returns.
   const showers=ease(.12,.96,weights[2]),flakes=ease(.09,.95,weights[3])
   state.rain=low*showers
   state.snow=(1-ease(1500,1810,height))*flakes
   // Ground conditions persist below a climber. Snow settles on exposed
   // slopes, melts faster in rain, and leaves the grass damp for a while.
   if(dt>0){
     state.frost=settle(state.frost,flakes,flakes>state.frost?2.45:2.57-1.7*showers,dt)
     const melt=.46*Math.max(0,state.frost-flakes)
     state.wet=settle(state.wet,Math.max(melt,showers),showers>state.wet?.76:2.08,dt)
     // Only airborne drops from rain can catch the returning sun.
     // Separate this from damp ground left by thawing snow.
     droplets=settle(droplets,showers,showers>droplets?.93:10.5-9.1*flakes,dt)
   }
   state.bow=ease(.12,.81,droplets)*(1-ease(.12,.73,state.cover))*(1-ease(576,1220,height))
   state.wind=(.32*weights[1]+showers+.47*flakes)*(.79+.14*Math.sin(.83*state.time)+.07*Math.sin(1.62*state.time))
 }
 restore()
 return state
}
