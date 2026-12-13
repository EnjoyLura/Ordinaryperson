import {meadowContact} from './grass-contact.js'
import {footMarks} from './footprints.js'
import {passage} from './aerodynamics.js'
import {entrainment} from './entrainment.js'
import {bowSpray} from './spray.js'

// The two riders deposit independent impulses. Retiring the escort stops
// new emissions but allows existing ripples, droplets and petals to settle.
export function meadowWind(scene,world,terrain){
 const uniforms={...scene.userData.weather,farmland:terrain.farmland,windTime:{value:0}}
 const clouds=entrainment(scene,uniforms)
 const spray=bowSpray(scene,world,uniforms),second=bowSpray(scene,world,uniforms)
 const track=passage(world,clouds.emit)
 const other=passage(world,clouds.emit,613572)
 terrain.surgeOrigin={value:track.surge}
 terrain.escortOrigin={value:other.surge}
 const steps=footMarks(terrain)
 const contact=meadowContact()
 const plants={...contact.uniforms,uWake:{value:track.path},escortWake:{value:other.path},escortGust:{value:0},
   surgeOrigin:terrain.surgeOrigin,escortOrigin:terrain.escortOrigin}
 let present=false,latest=0
 const update=(t,p,velocity,boost,state)=>{
   uniforms.windTime.value=t
   const reset=track.advance(t,p,velocity,boost,state)
   if(reset)clouds.reset()
   spray.update(t,p,velocity,boost,reset)
   const wing=state?.escort
   steps(t,state);contact.update(t,state)
   if(wing?.active){
     const fresh=other.advance(t,wing.p,wing.v,boost,wing)
     second.update(t,wing.p,wing.v,boost,fresh)
     plants.escortGust.value=1
   }else if(present||reset||plants.escortGust.value>0||other.surge.w<1.3){
     const dt=Math.max(0,t-latest)
     second.mesh.visible=false
     other.surge.w=reset?9:other.surge.w+dt
     let energy=0
     for(const point of other.path){
       point.w=reset?0:point.w*Math.exp(-10.3*dt)
       energy=Math.max(energy,point.w)
     }
     plants.escortGust.value=energy<.001?0:energy
   }
   present=!!wing?.active;latest=t
   clouds.update(t)
 }
 return {update,clouds,plants,effects:[clouds.petals.mesh,clouds.drops.mesh,spray.mesh,second.mesh],
   path:track.path,surge:terrain.surgeOrigin,
   dispose(){contact.dispose();clouds.dispose();spray.dispose();second.dispose()}}
}
