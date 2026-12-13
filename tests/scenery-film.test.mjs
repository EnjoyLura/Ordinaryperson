import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3} from 'three'
import {shots,fps} from '../scripts/scenery-plan.js'

test('The 60p landscape cut is a gapless minute with 50.4 seconds of scenery alone',()=>{
 let total=0,empty=0
 assert.equal(fps,60)
 for(const shot of shots){
   assert.equal(Math.round(shot.start*fps),total)
   const cast=shot.at(0).riders.length
   if(!cast)empty+=shot.frames
   for(let i=0;i<shot.frames;i++){
     const {eye,yaw,pitch,roll,fov,t,hour,riders}=shot.at(i)
     assert.equal(riders.length,cast)
     assert([...eye,yaw,pitch,roll,fov,t,hour].every(Number.isFinite))
   }
   total+=shot.frames
 }
 assert.equal(total,3600)
 assert.equal(empty,3024)
})

test('Each solo and paired flight stays small, in frame and facing away across the shutter interval',()=>{
 const camera=new PerspectiveCamera(50,16/9,.12,24000)
 const direction=new Vector3(),toCamera=new Vector3(),head=new Vector3(),feet=new Vector3()
 const cast=new Set()
 for(const shot of shots){
   if(!shot.at(0).riders.length)continue
   for(let i=0;i<shot.frames;i++)for(const sub of [-.285,.285]){
     const {eye,yaw,pitch,roll,fov,riders}=shot.at(i+sub)
     camera.position.fromArray(eye)
     camera.rotation.set(pitch,-yaw,roll,'YXZ')
     camera.fov=fov
     camera.updateProjectionMatrix()
     camera.updateMatrixWorld(true)
     cast.add(riders.length)
     for(const rider of riders){
       direction.set(Math.sin(rider.yaw),0,-Math.cos(rider.yaw))
       feet.fromArray(rider.p)
       head.copy(feet)
       head.y+=2
       toCamera.subVectors(camera.position,head).normalize()
       assert(direction.dot(toCamera)<-.86,shot.name+' facing camera')
       feet.project(camera)
       head.project(camera)
       for(const point of [feet,head]){
         assert(Math.abs(point.x)<.8&&Math.abs(point.y)<.8&&point.z>0&&point.z<1,shot.name+' framing')
       }
       assert((head.y-feet.y)/2<.2,shot.name+' too close')
     }
   }
 }
 assert.deepEqual([...cast],[1,2])
})
