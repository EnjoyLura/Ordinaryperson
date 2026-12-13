// Browser half of the offline renderer. It uses the same geometry, materials,
// sky, water, wind and flight effects as the game, without mounting its UI.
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

// Each exposure uses fresh sub-frame simulations with the game's projection
// jitter. Combine on the GPU in linear light, prior to the only readback.
function shutter(samples){
 const uniforms={gain:{value:1}}
 const frames=Array.from({length:samples},(_,i)=>{
   const tex=new T.FramebufferTexture(canvas.width,canvas.height)
   uniforms['frame'+i]={value:tex}
   return tex
 })
 const quad=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
   depthTest:false,depthWrite:false,uniforms,
   vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
   fragmentShader:`
     uniform float gain;
     ${frames.map((_,i)=>'uniform sampler2D frame'+i+';').join('\n')}
     void main(){
       ivec2 p=ivec2(gl_FragCoord.xy);
       vec3 sum=vec3(0.);
       ${frames.map((_,i)=>'sum+=pow(texelFetch(frame'+i+',p,0).rgb,vec3(2.2));').join('\n')}
       gl_FragColor=vec4(gain*pow(sum/${samples}.,vec3(1./2.2)),1.);
     }`
 }))
 quad.frustumCulled=false
 return (index,gain)=>{
   renderer.copyFramebufferToTexture(frames[index])
   if(index===samples-1){
     uniforms.gain.value=gain
     renderer.render(quad,camera)
   }
 }
}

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
 const passes=new Map()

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

 window.expose=async({url,index,count,offset,samples})=>{
   const shot=shots[index]
   if(!passes.has(samples))passes.set(samples,shutter(samples))
   const collect=passes.get(samples)
   const pixels=new Uint8Array(canvas.width*canvas.height*4)
   let pending=Promise.resolve()
   prime(shot,offset,60)
   for(let i=0;i<count;i++){
     const frame=offset+i,time=shot.start+frame/fps
     const gain=ease(0,.54,time)*(1-ease(58.57,59.98,time))
     for(let j=0;j<samples;j++){
       const sub=((j+.5)/samples-.5)*.57
       draw(shot.at(frame+sub))
       collect(j,gain)
     }
     gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
     const err=gl.getError()
     if(err!==gl.NO_ERROR)throw Error('GL error '+err+' on frame '+frame)
     await pending
     // A Blob keeps the raw image out of the browser automation event log.
     if(i%4===3)window.gc?.()
     pending=fetch(url+i,{method:'POST',body:new Blob([pixels])}).then(res=>{
       if(!res.ok)throw Error('Frame rejected '+frame)
     })
   }
   await pending
   return {clearance,alignment:shot.at(offset).riders.length?alignment:null}
 }
 window.ready=[canvas.width,canvas.height]
}
init().catch(e=>{console.error(e.stack||e.message);window.ready=[]})
