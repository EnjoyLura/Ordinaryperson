// The game scene, inputs, fixed-interval exposures and rear-view checks.
import * as T from 'three'
import {createPipeline} from '../src/pipeline.js'
import {landscape} from '../src/landscape.js'
import {createSky} from '../src/sky.js'
import {loadWorld} from '../src/load.js'
import {createHero} from '../src/hero.js'
import {createCranes} from '../src/cranes.js'
import {createFlight} from '../src/flight.js'
import {createTrail,createShock} from '../src/trail.js'
import {flightRate} from '../src/spirit.js'
import {createFlora} from '../src/flora.js'
import {shots,place,direct,exposure} from './soar-plan.js'
import {recorder} from './shutter.js'

const canvas=document.querySelector('canvas')
const {scene,fx,camera,resize,render,renderer}=createPipeline(canvas)
const q=2
resize(q)
const tall=camera.aspect<1,gl=renderer.getContext()
const info=gl.getExtension('WEBGL_debug_renderer_info')
console.log('WebGL',info&&gl.getParameter(info.UNMASKED_RENDERER_WEBGL),canvas.width,canvas.height)

async function init(){
 const world=await loadWorld(()=>{})
 const sky=createSky(scene,world),land=landscape(scene,world)
 const cast=[createHero(),createHero(true)]
 scene.add(...cast.map(h=>h.root))
 const flora=createFlora(scene,world),cranes=createCranes(scene,world)
 const f=createFlight(world,...cast,camera)
 const trails=[createTrail(fx),createTrail(fx,true)],shock=createShock(fx)
 const head=new T.Vector3(),target=new T.Vector3()
 const keys=new Set(),joy={x:0,y:0}
 const {sin,cos}=Math

 function take(shot,check){
   const initial=place(shot,f)
   const state={alignment:-1,clearance:1e6,minSpeed:Infinity}
   for(let j=0;j<2;j++)trails[j](0,0,cast[j].root,camera,0,0,0,false)
   let previous=-shot.warm*shot.rate,planted=false,first=true
   function step(s,draw){
     const dt=Math.max(0,s-previous)
     previous=s
     const {orbit,pitch,distance,fov,height,side,roll}=direct(shot,s,initial,f,keys,joy,tall)
     f.step(dt,keys,joy)
     const yaw=f.heading+orbit
     target.copy(f.p)
     target.x+=cos(f.heading)*side
     target.z+=sin(f.heading)*side
     target.y+=height
     const eye=camera.position
     eye.set(-sin(yaw)*cos(pitch),-sin(pitch),cos(yaw)*cos(pitch)).multiplyScalar(distance).add(target)
     const floor=world.ground(eye.x,eye.z)
     eye.y=Math.max(eye.y,floor+.67)
     camera.lookAt(target)
     camera.rotateZ(roll+.04*f.roll)
     camera.fov=fov+7*f.pulse+3*f.cloud.edge
     camera.updateProjectionMatrix();camera.updateMatrixWorld(true)
     const t=f.clock,speed=Math.min(1,f.speed/(96*flightRate))
     land(t,f.p,f.boost,f.v,f)
     for(let i=0;i<2;i++){
       const actor=cast[i],root=actor.root
       trails[i](t,dt,root,camera,f.flight,speed,f.boost,root.visible,false,f)
       if(!root.visible||!draw)continue
       actor.portraitCenter(head)
       const face=actor.faceAngle(),x=eye.x-head.x,z=eye.z-head.z
       const dot=(sin(face)*x-cos(face)*z)/Math.hypot(x,z)
       state.alignment=Math.max(state.alignment,dot)
       if(check&&!(dot<-.75))throw Error('Rear angle '+dot+' at '+s+' actor '+i)
     }
     shock(f.p,cast[0].root.quaternion,f.burst,f,camera)
     if(!draw)return
     state.minSpeed=Math.min(state.minSpeed,f.speed)
     if(check){
       if(f.gait.phase!=='air'||f.flight!==Number(!!shot.light))throw Error('Lost flight pose in '+shot.name)
       if(shot.index!==0&&f.burst<.53)throw Error('Second acceleration in '+shot.name)
       if(shot===shots.at(-1)&&f.speed<22)throw Error('Final approach stopped')
     }
     state.clearance=Math.min(state.clearance,eye.y-floor)
     if(!planted){
       for(let j=0;j<56;j++)flora.update(t,0,camera,q)
       planted=true
     }
     flora.update(t,dt,camera,q)
     cranes.update(t,dt,camera)
     sky.update(t,dt,camera,q)
     render(sky,t,f.p,f.boost,f.pulse,f)
     if(gl.isContextLost())throw Error('WebGL context lost')
   }
   step(previous,false)
   function go(frame,shutter=0,paint=true){
     const end=(frame+shutter)/60*shot.rate
     const warm=first?7:2
     const dt=shot.rate/120
     while(previous<end-dt-.0000001)step(previous+dt,paint&&previous>end-(warm+1)*dt)
     step(end,paint)
     if(paint)first=false
   }
   return {go,stats:()=>state}
 }

 let active,prior,preview
 window.preview=({index,frame})=>{
   const shot=shots[index]
   if(active!==index||frame<=prior){
     active=index
     preview=take(shot,false)
   }
   prior=frame
   preview.go(frame)
   const places=f.p.toArray().map(n=>Math.round(n*10)/10)
   console.log(shot.name,frame,JSON.stringify(places),f.gait.phase,
     'v',f.speed.toFixed(0),'dot',preview.stats().alignment.toFixed(2),
     'cloud',f.cloud.age.toFixed(2),f.cloud.inside.toFixed(2))
   return canvas.toDataURL('image/jpeg',.967).split(',')[1]
 }
 window.expose=recorder(canvas,renderer,camera,(index,offset,samples)=>{
   const shot=shots[index],{go,stats}=take(shot,true)
   const sample=j=>((j+.5)/samples-.5)*(shot.shutter??.51)
   for(let n=0;n<offset;n++)for(let j=0;j<samples;j++)go(n,sample(j),n>=offset-2)
   return {
     draw(frame,j){
       go(frame,sample(j))
       return exposure(shot,frame)
     },stats
   }
 })
 window.ready=[canvas.width,canvas.height]
}
init().catch(e=>{console.error(e.stack||e.message);window.ready=[]})
