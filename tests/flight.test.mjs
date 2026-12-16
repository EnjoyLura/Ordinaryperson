import test from 'node:test'
import assert from 'node:assert/strict'
import {inflateSync} from 'node:zlib'
import {readFileSync} from 'node:fs'
import * as T from 'three'
import {createFlight,route,places} from '../src/flight.js'
import {decode,N,river} from '../src/world.js'
import {allowed} from '../scripts/release-check.mjs'
const raw=inflateSync(readFileSync('assets/relief.bin')),heights=decode(raw)
const height=(x,z)=>heights[(Math.round(z*.25)+N/2)*N+Math.round(x*.25)+N/2]
const world={ground:(x,z)=>Math.max(0,height(x,z)),forest:()=>0}
const avatar=()=>({root:new T.Group(),update(){}})
const camera=new T.PerspectiveCamera(56,16/9,.12,24000)
const setup=()=>createFlight(world,avatar(),avatar(),camera)
const tick=(f,n,...keys)=>{for(let i=0;i<n;i++)f.step(1/60,new Set(keys),{x:0,y:0})}
test('Elevation map and connected central river',()=>{
 assert.equal(raw.length,N*N*2)
 for(let z=-3570;z<3600;z+=10)assert(height(river(z),z)<0)
})
test('All eight destinations and custom landing point clear the surface',()=>{
 const f=setup()
 for(let i=0;i<places.length;i++){
   f.jump(i);tick(f,2)
   assert(f.p.y>world.ground(f.p.x,f.p.z))
   assert(Math.abs(f.p.x-places[i][1])<.01)
   assert(Number.isFinite(camera.position.y))
 }
 f.jump(-2,['',-310,1200,-58,.5,-.19]);tick(f,1)
 assert.equal(f.p.y,world.ground(-310,1200)+58)
})
test('Full cinematic at 60Hz, then immediate movement',()=>{
 const f=setup()
 f.begin()
 for(let i=0;i<3600;i++){
   tick(f,1)
   const p=route(f.film)
   assert(f.p.y>=world.ground(p.x,p.z))
   assert(camera.position.y>world.ground(camera.position.x,camera.position.z))
 }
 assert(Math.abs(f.film-60)<.001)
 f.stop();const last=f.p.clone();tick(f,120,'Space')
 assert(f.p.y>last.y+75&&f.p.y<last.y+81)
 assert(Math.abs(f.speed-42)<.01)
})
test('Boost clears hills in both modes and permits braking',()=>{
 for(const light of [false,true]){
   const f=setup(); f.light=light
   f.aim(-.83,-.26)
   for(let j=0;j<720;j++){
     tick(f,1,'KeyW','ShiftLeft')
     assert(f.p.y>world.ground(f.p.x,f.p.z))
   }
   const maxSpeed=.49*(light?197:152)
   // Blocking descent at ground level leaves the horizontal component intact.
   assert(Math.abs(Math.hypot(f.v.x,f.v.z)-maxSpeed*Math.cos(f.pitch+.158))<.01)
   f.pitch=-.158
   tick(f,120,"KeyW","ShiftLeft")
   assert(Math.abs(f.speed-maxSpeed)<.01)
   tick(f,120)
   assert(f.speed<.01)
 }
})
test('Runtime allowlist excludes source, credentials, logs and caches',()=>{
 for(const path of ['.env','package.json','src/ui.js','logs/play.log','work/sky.webp','cache','A.woff2','12345678121212-key.txt'])assert(!allowed(path))
})
