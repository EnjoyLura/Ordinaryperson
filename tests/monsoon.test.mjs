import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,PerspectiveCamera,Scene,Vector3} from 'three'
import {createFlight,followPose} from '../src/flight.js'
import {cameraInput} from '../src/mouselook.js'
import {cloudTrack,cloudMotion,wakeLife,maxLinks} from '../src/cloudflow.js'
import {cloudSampler} from '../src/cloudprofile.js'
import {noiseVolume} from '../src/sky.js'
import {meadowWind} from '../src/flora-wind.js'

const joy={x:0,y:0},idle=new Set(),dash=new Set(['ShiftLeft'])
const avatar=()=>({root:new Group(),update(){}})
function simulation(world={}){
 const camera=new PerspectiveCamera(53,16/9,.12,24000)
 const f=createFlight({ground:()=>0,forest:()=>0,...world},avatar(),avatar(),camera)
 f.timeFlow=false
 f.step(0,idle,joy)
 const advance=(sec,keys=idle,hz=60)=>{
   for(let i=0;i<Math.round(sec*hz);i++)f.step(1/hz,keys,joy)
 }
 return {camera,f,advance,pan:cameraInput(f)}
}
const near=(a,b,eps=1e-6)=>assert(Math.abs(a-b)<eps,a+' differs from '+b)
test('Mode reversals preserve momentum and the same intermediate gesture across frame rates',()=>{
 const form=hz=>{
   const stages=[0,0,0]
   let t=0,rate=0,u=0,peak=0
   for(let i=0;i<hz*2;i++){
     const v=followPose(stages,+(t<1/3-1e-6),8.36,1/hz)
     assert(v>=0&&v<=1)
     peak=Math.max(v,peak)
     rate=Math.max(rate,Math.abs(v-u)*hz)
     u=v;t+=1/hz
   }
   assert(rate<3.65&&peak>.50&&peak<.86&&u===0)
   return peak
 }
 const best=form(144)
 for(const hz of [15,30,60])near(form(hz),best,.012)
 const {f,advance}=simulation()
 f.jump(2)
 advance(1,dash)
 near(f.speed,106.4,.01)
 f.light=true
 advance(.1,dash)
 assert(f.flight<.04&&f.speed<107.1)
 advance(.2,dash)
 assert(f.flight>.32&&f.flight<.56&&f.speed>107.1&&f.speed<122.5)
 advance(.7,dash)
 near(f.speed,137.9,.03)
 f.light=false
 advance(.13,dash)
 assert(f.dive>.91&&f.speed>136.5)
 advance(1,dash)
 near(f.speed,106.4,.03)
 assert.equal(f.launches,1)
})
test('Braking eases into an upright hover and a deliberate sun-facing stop clears the old lean',()=>{
 for(const hz of [15,60,144]){
   const {f,advance}=simulation()
   f.light=true;f.jump(2)
   advance(1,dash,hz)
   let prev=1
   for(let i=1;i<=2*hz;i++){
     f.step(1/hz,idle,joy)
     assert(f.dive<=prev+.00001)
     assert((prev-f.dive)*hz<2.27)
     if(i===Math.round(.5*hz))assert(f.dive>.47&&f.dive<.94)
     if(i===hz)assert(f.dive>.003&&f.dive<.18)
     near(f.hover+f.dive,1)
     prev=f.dive
   }
   assert.equal(f.hover,1)
   advance(1,dash,hz)
   f.v.setScalar(0);f.speed=0;f.restPose()
   advance(.2,idle,hz)
   assert.equal(f.dive,0)
 }
})
test('A pointer warp cannot turn a locked camera, continuous high-DPI input stays bounded',()=>{
 const {f,camera,pan}=simulation()
 const before=camera.quaternion.clone()
 pan.locked(1922,-880,1,3813,1850)
 pan.locked(NaN,10,2,1920,1080)
 pan.tick(1/60);f.step(1/60,idle,joy)
 assert(before.angleTo(camera.quaternion)<1e-6)
 let t=8
 const start=f.look
 for(let i=0;i<200;i++){
   const prev=camera.quaternion.clone()
   for(let j=0;j<3;j++)pan.locked(15,0,t+=3,1920,1080)
   pan.tick(1/60);f.step(1/60,idle,joy)
   assert(prev.angleTo(camera.quaternion)<.128)
 }
 for(let i=0;i<32;i++)pan.tick(1/60)
 near(f.look-start,200*45*.0026,.00001)
 pan.move(120,-25)
 for(let i=0;i<24;i++)pan.tick(1/60)
 const stop=f.look
 for(let i=0;i<20;i++)pan.tick(1/60)
 near(stop,f.look,.00001)
 pan.move(-.89,.79)
 pan.clear();pan.tick(.03)
 near(stop,f.look,.00001)
})
test('Releasing a rear orbit never snaps through pi, even when one pixel steers at rest',()=>{
 for(const direction of [-1,1])for(const moving of [false,true]){
   const {f,camera,pan,advance}=simulation()
   f.jump(5)
   const keys=moving?dash:idle
   advance(1,keys)
   f.watch=true
   for(let i=0;i<48;i++){
     pan.move(direction*.067,.018,true);pan.tick(1/60)
     f.step(1/60,keys,joy)
   }
   assert(Math.abs(f.orbitX)>2.94)
   const prior=camera.quaternion.clone()
   f.watch=false
   pan.locked(1,1,80,1920,1080)
   for(let i=0;i<90;i++){
     const prev=camera.quaternion.clone()
     pan.tick(1/60);f.step(1/60,keys,joy)
     assert(prev.angleTo(camera.quaternion)<.152)
   }
   if(!moving)assert(prior.angleTo(camera.quaternion)<.031)
   else assert(prior.angleTo(camera.quaternion)>2.7)
   assert.equal(f.orbitX,0)
 }
})
test('An idle orbit hands off the whole composition, including shoulder offset and bank',()=>{
 for(const height of [1.6,170])for(const zoom of [.59,1.32,2.7]){
   for(const light of [false,true])for(const [yaw,pitch] of [[3.12,0],[-1.74,1.16],[.55,-1.32]]){
     const {camera,f,pan,advance}=simulation()
     f.zoom=zoom;f.light=light;f.shake=false
     f.jump(-1,['',100,70,height,0,-.158])
     f.watch=true;f.swivel(yaw,pitch-f.pitch)
     advance(.4)
     // Use the same world point on the torso, not the bobbing clothing.
     const anchor=f.p.clone();anchor.y+=1
     const at=()=>anchor.clone().project(camera)
     const original=at(),rotation=camera.quaternion.clone()
     f.watch=false
     pan.locked(1,0,200,3813,1850)
     for(let i=0;i<70;i++){
       const last=f.heading
       pan.tick(1/60);f.step(1/60,idle,joy)
       assert(Math.abs(f.heading-last)<(i===0?.005:.097))
       const pos=at()
       const pixels=Math.hypot((pos.x-original.x)*960,(pos.y-original.y)*540)
       assert(pixels<.4,'Torso displaced '+pixels+' px at 1080p')
       assert(rotation.angleTo(camera.quaternion)<.003)
     }
     assert.equal(f.orbitX,0)
     assert.equal(f.orbitY,0)
     near(Math.cos(f.look-f.heading),1,.0001)
   }
 }
})
test('Rejoining a moving camera eases back to the shoulder even at a low refresh rate',()=>{
 const {f,advance,camera}=simulation()
 f.jump(5);f.shake=false
 f.watch=true;f.swivel(2.3,.12);advance(.3)
 f.watch=false;f.aim(.0026,0)
 const focusHeight=()=>camera.position.y-f.p.y+Math.sin(f.viewAngle)*f.viewDistance
 const initial=focusHeight()
 assert(initial<1.2)
 const move=new Set(['KeyW'])
 advance(1/60,move)
 near(focusHeight(),initial,.004)
 advance(.7,move)
 assert(focusHeight()>1.49)
 for(const hz of [16,24,30,60,120]){
   f.watch=true;f.swivel(3.13,.34);advance(.3,move,hz)
   f.watch=false
   for(let i=0;i<hz*2.3;i++){
     const last=camera.quaternion.clone()
     f.step(1/hz,move,joy)
     assert(camera.quaternion.angleTo(last)<Math.min(.22,8.5/hz))
   }
   assert.equal(f.orbitX,0)
   assert.equal(f.orbitY,0)
 }
})
test('The inspection distance extends aloft and eases toward the requested zoom',()=>{
 const {f,advance}=simulation()
 f.airway('skim')
 assert(f.zoomLimit()>14)
 f.zoom=13
 advance(1/60)
 assert(f.distanceZoom>1.4&&f.distanceZoom<3.4)
 advance(1);near(f.distanceZoom,13,.0001)
 f.p.y=122
 advance(1/60)
 assert(f.distanceZoom<13&&f.distanceZoom>6)
 advance(1);near(f.distanceZoom,2.7,.0001)
})

function crossing({hour=13,low=805,high=1110,sign=1,warp=false,hz=60}={}){
 const flow=cloudMotion((x,y)=>+(y>=low&&y<high))
 const f={hour,p:new Vector3(),v:new Vector3(0,sign*192,0),speed:192,boost:1,transit:1,film:null}
 let flash=0,dark=0,first=0
 for(let i=0;i<hz*6;i++){
   f.clock=i/hz
   f.p.y=(sign>0?692:1273)+f.v.y*f.clock+(warp&&f.clock>=1.4?580:0)
   flow.advance(f)
   if(flow.state.light>0&&!first)first=f.p.y
   flash=Math.max(flash,flow.state.edge)
   dark=Math.max(dark,flow.state.inside)
 }
 return {flow,flash,dark,first}
}
test('Only an upward daylight exit through a substantial layer produces an exposure pulse',()=>{
 for(const hz of [15,60,144]){
   const {flow,flash,dark,first}=crossing({hz})
   assert(flash>.8&&dark>.98)
   assert.equal(flow.state.crossings,1)
   assert(first>=1109&&first<1142)
   assert.equal(flow.state.light,0)
 }
 for(const opts of [{hour:0},{sign:-1},{high:821},{warp:true}]){
   const {flow,flash}=crossing(opts)
   assert.equal(flow.state.crossings,0)
   assert.equal(flash,0)
 }
})
test('Tracked cloud passages follow corners, stay put in photo mode, then close or clear on a teleport',()=>{
 const {uniforms,advance}=cloudTrack()
 const n=uniforms.vortexTotal,links=uniforms.vortexData.value
 const p=new Vector3(0,1200,0),v=new Vector3(180,0,0)
 let t=0
 for(let i=0;i<=240;i++){
   t=i/60
   if(i===121)v.set(0,0,-180)
   if(i)p.addScaledVector(v,1/60)
   advance(t,p,v,1,true,!i)
 }
 assert(n.value>=4&&n.value<=maxLinks)
 let corner=false
 for(let i=0;i<n.value*4;i+=4){
   // The right-angle turn lies between two 52 ms samples. The
   // polyline must pass the turn within 1/2 of a sample spacing.
   const a=links[i],b=links[i+1]
   const u=Math.min(1,Math.max(0,((360-a.x)*b.x-a.z*b.z)*links[i+2].x))
   if(Math.hypot(a.x+b.x*u-360,a.z+b.z*u)<4.68)corner=true
 }
 assert(corner)
 const prior=links.slice(0,n.value*4).map(v=>v.toArray())
 advance(t,p,v,1,true,false)
 assert.deepEqual(links.slice(0,n.value*4).map(v=>v.toArray()),prior)
 v.setScalar(0)
 for(let i=0;i<445;i++){
   advance(t+=1/60,p,v,0,false,false)
   if(i===70)assert(n.value>0)
   if(i>60*(wakeLife+.28))assert.equal(n.value,0)
 }
 v.set(0,193,0)
 for(let i=0;i<27;i++)advance(t+=1/60,p.addScaledVector(v,1/60),v,1,false,false)
 assert(n.value>0)
 p.set(900,800,700)
 advance(t,p,v.setScalar(0),0,false,true)
 assert.equal(n.value,0)
})

test('The real seeded cloud volume covers both entrances, including the default morning and evening',()=>{
 const atlas=noiseVolume()
 const sample=cloudSampler(atlas),up=new Set(['ShiftLeft','Space'])
 for(const light of [true,false]){
   const flow=cloudMotion(sample)
   const {f,advance}=simulation({cloudMotion:flow})
   f.light=light
   for(const hour of [8,14.17,17,23]){
     f.hour=hour;f.spirit=100
     f.airway('rise')
     const before=f.cloud.crossings
     advance(.3)
     const target=f.look
     let peak=0,inside=0
     for(let i=0;i<420;i++){
       f.step(1/60,up,joy)
       peak=Math.max(peak,f.cloud.edge)
       inside=Math.max(inside,f.cloud.inside)
     }
     assert(inside>.98)
     assert.equal(f.look,target)
     assert.equal(f.cloud.crossings,before+(hour<20?1:0))
     assert(hour<20?peak>.66:peak===0)
     assert(f.p.y>1360)
   }
   f.airway('skim')
   f.spirit=100
   advance(.5)
   assert.equal(flow.uniforms.vortexTotal.value,0)
   let active=0
   for(let i=0;i<288;i++){
     f.step(1/60,dash,joy)
     if(f.cloud.wind>.28&&flow.uniforms.vortexTotal.value>1)active++
   }
   assert(active>200)
   near(f.p.y,1208,.01)
   f.jump(2);f.step(0,idle,joy)
   assert.equal(flow.uniforms.vortexTotal.value,0)
   assert.equal(f.cloud.light,0)
 }
 atlas.dispose()
})
test('A flying companion disturbs its own shoreline, can disengage and leaves no stale surge',()=>{
 const scene=new Scene(),terrain={}
 const world={height:x=>x>3?-3:1.28,ground:x=>x>3?0:1.28,flower:()=>.94,
   forest:()=>0,flowerHue:()=>.31,shade:()=>.91}
 const wind=meadowWind(scene,world,terrain)
 const {f}=simulation(world)
 f.paired=true
 f.jump(-2,['',0,420,3.2,0,-.158])
 const run=(n,keys)=>{
   for(let i=0;i<n;i++){
     f.step(1/60,keys,joy)
     wind.update(f.clock,f.p,f.v,f.boost,f)
   }
 }
 run(3,idle);run(24,dash)
 const [petals,drops,front,wing]=wind.effects
 assert(f.escort.p.x>3&&f.p.x===0)
 assert(!front.visible&&wing.visible)
 assert(petals.visible&&petals.geometry.instanceCount>1400)
 assert(drops.visible&&drops.geometry.instanceCount>1200)
 assert(terrain.surgeOrigin.value.x===0&&terrain.escortOrigin.value.x>3)
 assert(wind.plants.escortWake.value[0].w>.92)
 near(wind.plants.escortWake.value[0].x,f.escort.p.x)
 assert(f.escort.v.distanceTo(f.v)>0)
 const before=f.escort.p.clone()
 f.step(0,idle,joy)
 near(before.distanceTo(f.escort.p),0)
 f.paired=false
 run(1,idle)
 assert(!wing.visible&&drops.visible)
 run(136,idle)
 assert.equal(wind.plants.escortGust.value,0)
 assert(terrain.escortOrigin.value.w>=1.3&&!drops.visible)
 f.paired=true
 f.jump(-2,['',11,950,2.4,0,-.158])
 run(1,idle)
 assert(!petals.visible&&!drops.visible)
 assert(wind.plants.escortWake.value.every(h=>h.w===0))
 run(20,dash)
 assert(wing.visible&&front.visible&&drops.visible&&!petals.visible)
 wind.dispose()
 assert.equal(scene.children.length,0)
})

test('Looking back is reversible, preserves the route and shows a long view only at altitude',()=>{
 for(const hz of [15,60,144])for(const sky of [false,true]){
   const {f,camera}=simulation(),other=simulation().f
   for(const flyer of [f,other]){
     flyer.light=true
     if(sky)flyer.airway('skim')
     else flyer.jump(2)
   }
   const wide=new Set(['ShiftLeft','KeyX'])
   let maxAngle=0
   for(let i=0;i<hz*4;i++){
     const prior=camera.quaternion.clone()
     const watch=i>hz*.33&&i<hz*1.96
     f.step(1/hz,watch?wide:dash,joy)
     other.step(1/hz,dash,joy)
     near(f.p.distanceTo(other.p),0)
     near(f.look,other.look)
     near(f.spirit,other.spirit)
     if(i===Math.floor(hz*1.7)){
       assert(f.rear>.99&&f.viewYaw-f.look>2.3)
       assert(sky?f.viewDistance>131:f.viewDistance<18)
     }
     if(i>2)maxAngle=Math.max(maxAngle,prior.angleTo(camera.quaternion)*hz)
   }
   assert(maxAngle<9.3,'excess orbit velocity '+maxAngle)
   near(f.rear,0)
   near(f.viewYaw,other.viewYaw)
   near(f.viewDistance,other.viewDistance)
 }
})
test('Cloud history retains the full flight window even through repeated fast turns',()=>{
 for(const rate of [.38,.8,1.93,3.25,6.4]){
   const tr=cloudTrack(),data=tr.uniforms.vortexData.value
   const p=new Vector3(0,1208,-3800),v=new Vector3()
   for(let i=0;i<=420;i++){
     const t=i/60
     v.set(197*Math.sin(rate*t),0,197*Math.cos(rate*t))
     p.addScaledVector(v,1/60)
     tr.advance(t,p,v,1,true,!i)
   }
   const count=tr.uniforms.vortexTotal.value
   assert(count<=maxLinks&&count>5)
   const j=(count-1)*4
   assert(data[j].w+data[j+1].w>=wakeLife)
   for(let i=0;i<j;i+=4)near(data[i].w+data[i+1].w,data[i+4].w)
 }
})
