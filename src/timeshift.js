import {hoursPerSecond,nextHour,wrapHour} from './daylight.js'

// Work on an unwrapped arc. G always advances (including starry night to
// dawn). Choosing an individual preset takes the shorter path. Restart a
// cubic from the current clock and angular speed if a key is pressed again.
export function createTimeShift(){
 let start=0,distance=0,seconds=0,elapsed=0,initial=0,velocity=0
 const shift={target:null,progress:1,choose,next,scrub,advance}
 function scrub(f,t){
   f.hour=wrapHour(t)
   shift.target=null;shift.progress=1;velocity=0
 }
 function next(f){
   return choose(f,nextHour(shift.target??f.hour),true)
 }
 function choose(f,t,forward=false){
   if(shift.target===t)return t
   const moving=shift.target!==null
   start=f.hour
   distance=wrapHour(t-start)
   if(!forward&&distance>12)distance-=24
   if(Math.abs(distance)<.00001){scrub(f,t);return t}
   // Keep dusk readable even when the target is just over the horizon.
   seconds=2.32+.96*Math.sqrt(Math.abs(distance))+.116*Math.abs(distance)
   initial=moving?velocity:0
   elapsed=0
   shift.target=t;shift.progress=0
   return t
 }
 function advance(f,dt,flow){
   if(dt<=0)return
   if(shift.target!==null){
     elapsed+=dt
     if(elapsed<seconds){
       const u=shift.progress=elapsed/seconds,v=1-u
       f.hour=wrapHour(start+u*u*(3-2*u)*distance+initial*elapsed*v*v)
       velocity=6*u*v*distance/seconds+initial*v*(1-3*u)
       return
     }
     dt=elapsed-seconds
     scrub(f,shift.target)
   }
   if(flow&&f.timeFlow)f.hour=wrapHour(f.hour+dt*hoursPerSecond*f.timeRate)
 }
 return shift
}