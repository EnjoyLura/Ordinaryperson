import {clamp,ease} from './world.js'

// One full reserve sustains a little over sixteen seconds. Holding an
// empty input coasts, then resumes silently. A fresh press may spend any
// restored amount. There is no timer limiting a paid dash.
export const spiritRules=Object.freeze({capacity:100,drain:6,recovery:11,quiet:.43,resume:22,launch:2.4})
export function useSpirit(f,held,dt){
 const rules=spiritRules
 if(dt<=0)return !!f.takeoff
 if(!held)f.resting=false
 if(f.resting&&f.spirit>=rules.resume)f.resting=false
 const active=held&&f.spirit>1e-6&&!f.resting
 if(active){
   const fresh=!f.pressing&&f.takeoff===0
   if(fresh){
     f.burst=0
     f.impulse=clamp(f.spirit/rules.launch)
     f.spirit=Math.max(0,f.spirit-rules.launch)
     f.launches++
     f.launchPoint.copy(f.p)
   }
   f.rest=0
   f.spirit=Math.max(0,f.spirit-dt*rules.drain)
   if(f.spirit<1e-6){f.spirit=0;f.resting=true}
 }else{
   const elapsed=Math.min(dt,Math.max(0,f.rest+dt-rules.quiet))
   f.rest+=dt
   f.spirit=Math.min(rules.capacity,f.spirit+elapsed*rules.recovery)
   if(held&&f.spirit<1e-6)f.resting=true
 }
 f.pressing=held
 f.takeoff=+active
 return active
}
export function launchPower(age){
 return 1-ease(.064,.434,age)
}
// Apply the same change to the entire manual flight curve, including the
// launch and the handover between forms. The scripted tour uses its rail.
export const flightRate=.7
export function flightLimit(light,boost,age,force){
 const cruise=36+24*light
 const previous=152+45*light
 // Keep the previous taper between the launch and the lower sustained speed.
 const cut=.30*ease(.137,.434,age)
 return flightRate*(cruise+boost*(previous*(1-cut)-cruise)+(114+33*light)*launchPower(age)*force)
}
