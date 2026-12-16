import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {waterTrack} from '../src/water.js'
import {createFlight} from '../src/flight.js'
import {cuts,booms} from '../src/direction.js'
import {createHero} from '../src/hero.js'
import {createShock,pressure} from '../src/sonic.js'

const dummy=()=>({root:new T.Group(),update(){}})
const make=(avatar=dummy())=>{
 const camera=new T.PerspectiveCamera(56,16/9,.12,24000)
 const f=createFlight({ground:()=>0,forest:()=>0},avatar,dummy(),camera)
 const advance=(seconds,...keys)=>{
   const input=new Set(keys)
   for(let i=0;i<seconds*120;i++)f.step(1/120,input,{x:0,y:0})
 }
 return {f,camera,advance}
}
test('Light form hovers vertically at rest, leans into travel and rises on braking',()=>{
 const {f,advance}=make()
 f.light=true;advance(1.7)
 assert(f.hover>.999&&f.dive===0&&f.burst>1)
 advance(1,'Space')
 assert(f.hover>.999&&f.dive===0&&f.speed>40)
 advance(.6,'KeyW')
 assert(f.dive>.99&&f.hover<.01)
 advance(.6,'ShiftLeft')
 assert(f.dive>.997&&f.speed>91)
 advance(.42)
 assert(f.dive>.45)
 advance(1.5)
 assert(f.dive===0&&f.hover>.999)
 advance(.8,'KeyS')
 assert(f.hover>.999)
 f.light=false;advance(1.41)
 assert(f.flight<.001&&f.hover<.001&&f.dive===0)
})
test('Cinematic and teleport reset pose correctly, photo freezes both pose and elapsed pressure time',()=>{
 const {f,advance}=make()
 f.begin();advance(.9);assert.equal(f.dive,1)
 f.stop();f.jump(2)
 assert.equal(f.dive,0);assert.equal(f.hover,1)
 advance(.37,'ShiftLeft')
 const state=[f.clock,f.burst,f.dive,...f.p.toArray()]
 f.photo={yaw:1,pitch:.13,fov:44,dist:4,hide:false}
 advance(.7)
 assert.deepEqual([f.clock,f.burst,f.dive,...f.p.toArray()],state)
})
test('Portrait orbits the face in upright and prone poses and preserves the wider shot',()=>{
 const avatar=createHero(),{f,advance,camera}=make(avatar)
 f.light=true
 for(const keys of [[],['KeyW']]){
   advance(1.5,...keys)
   const wide=f.photo={yaw:1,pitch:0,dist:5,fov:27,hide:false}
   f.portrait();advance(.2)
   assert(f.photo.close)
   const center=avatar.portraitCenter(new T.Vector3())
   assert(Math.abs(center.distanceTo(camera.position)-f.photo.dist)<.001)
   f.aim(.71,.02);advance(.1)
   assert(Math.abs(center.project(camera).x)<.001)
   f.portrait()
   assert.equal(f.photo,wide)
   f.photo=null
 }
})
test('Blue pressure sheets shed on takeoff, then disappear even with boost held',()=>{
 const a=pressure(.1,1,0),b=pressure(.3,1,0),c=pressure(.47,1,0)
 assert(a[0]<0&&b[0]>a[0]&&c[0]>8)
 assert(b[2]>a[2]&&b[1]>a[1])
 assert.equal(pressure(.1,1,1)[3],0)
 assert(pressure(.347,1,1)[3]>.5)
 assert.equal(pressure(1,1,2)[3],0)
 assert.equal(pressure(1,0,2)[3],0)
 const scene=new T.Scene(),move=createShock(scene),{f,advance}=make()
 advance(.26,'KeyD','Space','ShiftLeft')
 move(f.p,new T.Quaternion(),f.burst,f)
 const g=scene.userData.condensation.group
 assert(g.visible)
 assert(new T.Vector3(0,0,-1).applyQuaternion(g.quaternion).dot(f.v.clone().normalize())>.9999)
 advance(.35,'ShiftLeft')
 assert(f.boost>.96)
 move(f.p,new T.Quaternion(),f.burst,f)
 assert(!g.visible)
})

test('Right-drag orbits without turning the course, then returns smoothly on flight',()=>{
 const {f,camera,advance}=make()
 f.light=true
 advance(1.5)
 const start=f.p.clone(),heading=f.heading,look=f.look
 const original=camera.position.clone()
 f.watch=true;f.swivel(-1.54,.031);advance(.1)
 f.watch=false;advance(.4)
 assert.equal(f.orbitX,-1.54)
 assert(camera.position.distanceTo(original)>5)
 f.watch=true
 advance(.64,'ShiftLeft')
 const distance=f.p.clone().sub(start)
 assert.equal(f.heading,heading)
 assert.equal(f.look,look)
 assert(Math.abs(distance.x*Math.cos(heading)+distance.z*Math.sin(heading))<.0001)
 assert(f.speed>89.6&&Math.abs(f.orbitX)>1.5)
 f.watch=false;advance(.1,'ShiftLeft')
 assert(f.orbitX<-.5&&f.orbitX>-.94)
 advance(1.5)
 assert.equal(f.orbitX,0)
 assert.equal(f.orbitY,0)
 assert(f.hover>.99&&f.speed<.1)
})

test('Film covers all 1800 frames with the intended cut points, focus and double acceleration',()=>{
 const {f,camera}=make(createHero())
 f.begin()
 const starts=[],pulses=[],keys=new Set(),joy={x:0,y:0}
 let previous=-1,burst=f.burst
 for(let i=0;i<1800;i++){
   f.step(i?1/30:0,keys,joy)
   if(previous!==f.shot){starts.push(i);previous=f.shot}
   if(f.burst<burst)pulses.push(i)
   burst=f.burst
   assert(f.focusDistance>.47&&Number.isFinite(f.focusDistance))
   assert(camera.matrixWorld.elements.every(Number.isFinite))
   assert(f.p.y>0&&f.dive>.999)
 }
 assert.deepEqual(starts,cuts.slice(0,-1).map(t=>Math.round(t*30)))
 assert.deepEqual(pulses,booms.map(t=>Math.ceil(t*30)))
 assert.equal(starts.length,13)
 f.stop()
 assert.equal(f.film,null)
})


test('Water keeps a curved wake, including the pause, and clears it after travel or teleportation',()=>{
 const path=waterTrack()
 const p=new T.Vector3(0,1,0),v=new T.Vector3(0,0,-30)
 let t=0
 for(;t<=1.01;t+=1/120){
   if(t>.5)v.set(30,0,0)
   p.addScaledVector(v,1/120);path.update(t,p,v)
 }
 assert(path.live.value>.999)
 const marks=path.line.value
 assert(marks.some(q=>q.x<.2&&q.y< -3&&q.y> -11&&q.z>.91))
 assert(marks.some(q=>q.x>3&&q.y< -14&&q.z> .91))
 const state=marks.map(q=>q.toArray())
 path.update(marks[0].w,p,v)
 assert.deepEqual(marks.map(q=>q.toArray()),state)
 v.set(0,0,0)
 for(let i=0;i<18;i++,t+=1/60)path.update(t,p,v)
 assert(path.live.value>.9)
 for(let i=0;i<90;i++,t+=1/60)path.update(t,p,v)
 assert.equal(path.live.value,0)
 v.x=35
 path.update(t,p,v)
 assert(path.live.value>.999)
 p.x+=300;v.x=0
 path.update(t+.013,p,v)
 assert.equal(path.live.value,0)
 assert(marks.every(q=>q.x===p.x))
})
