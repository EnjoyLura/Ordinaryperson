// Browser half of the offline renderer. It uses the same geometry, materials,
// sky, water, wind and flight effects as the game, without mounting its UI.
import {recorder} from './shutter.js'
import * as T from 'three'
import {createPipeline} from '../src/pipeline.js'
import {landscape} from '../src/landscape.js'
import {createSky} from '../src/sky.js'
import {loadWorld} from '../src/load.js'
import {createHero} from '../src/hero.js'
import {createCranes} from '../src/cranes.js'
import {createFlight} from '../src/flight.js'
import {createTrail} from '../src/trail.js'
import {createFlora} from '../src/flora.js'
import {ease} from '../src/world.js'
import {shots,fps} from './scenery-plan.js'

const canvas=document.querySelector('canvas')
const {scene,fx,camera,resize,render,renderer}=createPipeline(canvas)
const q=2
resize(q)
const gl=renderer.getContext()
const info=gl.getExtension('WEBGL_debug_renderer_info')
console.log('WebGL',info&&gl.getParameter(info.UNMASKED_RENDERER_WEBGL),canvas.width,canvas.height)

async function init(){
 const world=await loadWorld(()=>{})
 const sky=createSky(scene,world),land=landscape(scene,world)
 const cast=[createHero(),createHero(true)]
 scene.add(...cast.map(h=>h.root))
 const flora=createFlora(scene,world),cranes=createCranes(scene,world)
 const f=createFlight(world,...cast,camera)
 const trails=[createTrail(fx),createTrail(fx,true)]
 const head=new T.Vector3()
 let then,alignment,clearance

 function draw(plan,refresh=false,simulate=false){
   const {eye,yaw,pitch,fov,roll=0,riders=[],hour,t}=plan
   const dt=refresh?0:t-then
   then=t
   camera.position.fromArray(eye)
   camera.rotation.set(pitch,-yaw,roll,'YXZ')
   camera.fov=fov
   camera.updateProjectionMatrix()
   camera.updateMatrixWorld(true)
   if(refresh){
     f.jump(0)
     f.timeFlow=false
     f.aperture=f.impact=0
     alignment=-1
     clearance=Infinity
     for(let j=0;j<2;j++)trails[j](0,0,cast[j].root,camera,0,0,0,false)
   }
   if(!simulate){
     const above=eye[1]-world.ground(eye[0],eye[2])
     clearance=Math.min(above,clearance)
     if(above<.18)throw Error('Camera clipped ground at '+eye)
   }
   f.clock=t
   f.hour=hour
   f.paired=f.escort.active=riders.length>1
   f.speed=riders[0]?.speed||0
   if(!riders.length){
     f.p.set(0,3500,0)
     f.v.setScalar(0)
   }
   for(let j=0;j<2;j++){
     const h=cast[j],root=h.root
     root.visible=j<riders.length
     if(!root.visible)continue
     const r=riders[j],actor=j?f.escort:f,speed=r.speed/96
     actor.p.fromArray(r.p)
     actor.v.set(Math.sin(r.yaw)*r.speed,r.lift||0,-Math.cos(r.yaw)*r.speed)
     root.position.copy(actor.p)
     root.rotation.set(.012,-r.yaw,r.bank||0,'YXZ')
     h.update(t+j*.4,dt,0,speed,r.bank||0,0)
     h.portraitCenter(head)
     const face=h.faceAngle(),x=eye[0]-head.x,z=eye[2]-head.z
     // Test the actual head pose, not just the path tangent. Applies to
     // both riders at every sub-frame, including warm-up and stills.
     const dot=(Math.sin(face)*x-Math.cos(face)*z)/Math.hypot(x,z)
     if(!(dot<-.86))throw Error('Not a rear view: '+j+' @ '+t+' ('+dot+')')
     alignment=Math.max(alignment,dot)
     trails[j](t,dt,root,camera,0,speed,0,true,false,f)
   }
   world.cloudMotion.advance(f)
   sky.setHour(hour,canvas.height)
   land(t,f.p,0,f.v,f)
   if(simulate)return
   if(refresh)for(let j=0;j<56;j++)flora.update(t,0,camera,q)
   flora.update(t,dt,camera,q)
   cranes.update(t,dt,camera)
   sky.update(t,dt,camera,q)
   render(sky,t,f.p,0,0,f)
   if(gl.isContextLost())throw Error('WebGL context lost')
 }

 function prime(shot,frame,preroll){
   const start=frame-preroll
   draw(shot.at(start),true)
   for(let n=start+1;n<frame;n++)draw(shot.at(n),false,n<frame-3)
 }

 window.preview=({index,frame,study})=>{
   if(study){
     for(let i=0;i<4;i++)draw(study,i===0)
   }else{
     const shot=shots[index]
     prime(shot,frame,shot.at(frame).riders.length?36:4)
     draw(shot.at(frame))
   }
   return canvas.toDataURL('image/jpeg',.975).split(',')[1]
 }

 window.expose=recorder(canvas,renderer,camera,(index,offset,samples)=>{
   const shot=shots[index]
   prime(shot,offset,60)
   return {
     draw(frame,j){
       const time=shot.start+frame/fps
       const sub=((j+.5)/samples-.5)*.57
       draw(shot.at(frame+sub))
       return ease(0,.54,time)*(1-ease(58.57,59.98,time))
     },
     stats:()=>({clearance,alignment:shot.at(offset).riders.length?alignment:null})
   }
 })
 window.ready=[canvas.width,canvas.height]
}
init().catch(e=>{console.error(e.stack||e.message);window.ready=[]})