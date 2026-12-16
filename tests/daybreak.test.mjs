import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createDaylight,hoursPerSecond,sunPath,skies,clockFace,nextHour,timeName,wrapHour} from '../src/daylight.js'
import {createFlight,places} from '../src/flight.js'
import {createRegions,reach} from '../src/region.js'
import {passage,proximity} from '../src/aerodynamics.js'
import {spiritRules} from '../src/spirit.js'
import {bentGrass} from '../src/meadow.js'
import {createShock} from '../src/sonic.js'
import {shortTurf} from '../src/sward.js'
import {lensSurface} from '../src/sunlens.js'

const vec=(...p)=>new T.Vector3(...p)
const dummy=()=>({root:new T.Group(),update(){}})
const water={height:()=>-2,flower:()=>0,forest:()=>0,flowerHue:()=>.75,shade:()=>1,ground:()=>0}
const joy={x:0,y:0}
const boost=new Set(['ShiftLeft'])
const empty=new Set()
function make(world=water){
 return createFlight(world,dummy(),dummy(),new T.PerspectiveCamera(57,16/9,.12,22000))
}

test('Clock wraps at midnight and light, clouds and the sky use the same diurnal orbit',()=>{
 assert.equal(clockFace(-.0167),'23:59')
 assert.equal(clockFace(23.9999),'00:00')
 assert.equal(wrapHour(24*3+.5),.5)
 assert.equal(timeName(23.3),'子时')
 assert.equal(timeName(11.1),'午时')
 assert.equal(nextHour(23.25),skies[0][0])
 for(const [hour]of skies){
   const displayed=Math.round(hour*60)
   assert.equal(nextHour((displayed-1)/60),hour)
   assert.equal(nextHour(displayed/60),nextHour(hour))
 }
 assert(Math.abs(24/hoursPerSecond-1800)<1e-9)
 for(let i=0;i<skies.length;i++)assert.equal(nextHour(skies[i][0]),skies[(i+1)%skies.length][0])
 const sky=createDaylight()
 const u=sky.uniforms
 const key=u.uSun.value
 let previous=null
 for(let i=0;i<1441;i++){
   const hour=i/60
   sky.update(hour)
   assert.equal(key,u.uSun.value)
   assert(key.y>.02)
   assert(Math.abs(key.length()-1)<1e-7)
   assert(u.moonward.value.dot(u.sunward.value)<-.9999)
   assert(u.sunward.value.distanceTo(sunPath(hour))<1e-6)
   assert(Object.values(u).every(v=>v.value.toArray().every(Number.isFinite)))
   if(previous)assert(previous.distanceTo(u.surfaceLight.value)<.056)
   previous=u.surfaceLight.value.clone()
 }
 assert(sunPath(6).x>.99&&sunPath(12).y>.77&&sunPath(18).x<-.99&&sunPath(0).y<-.77)
})

test('Free flight advances time at the chosen rate. A held frame, cinematic and photo preserve it',()=>{
 const f=make()
 f.timeRate=10;f.hour=23.97
 for(let i=0;i<90;i++)f.step(1/60,empty,joy)
 assert(Math.abs(f.hour-.17)<1e-8)
 const freeze=f.hour
 f.step(0,boost,joy)
 assert.equal(f.launches,0)
 f.timeFlow=false
 f.step(.17,empty,joy)
 f.photo={yaw:0,pitch:0,dist:4,fov:38}
 f.timeFlow=true;f.step(.09,empty,joy)
 f.begin();f.step(.05,empty,joy)
 assert.equal(f.hour,freeze)
})

test('Instant launch peaks, sustained limits and spirit expense agree from 15 to 144 Hz',()=>{
 for(const light of [false,true])for(const hz of [15,30,60,144]){
   const f=make()
   f.light=light;f.jump(2)
   assert(f.zoom>1.25)
   let best=0
   for(let i=0;i<hz*15;i++){
     f.step(1/hz,boost,joy)
     if(i<hz*.18)best=Math.max(best,f.speed)
     if(i>hz)assert(Math.abs(f.speed-.49*(light?197:152))<.12)
     assert(Math.abs(f.p.y-2.4)<.001)
   }
   assert(best>.7*(light?320:246))
   assert.equal(f.launches,1)
   assert(Math.abs(f.spirit-(100-spiritRules.launch-90))<1e-5)
   assert(f.burst>14.9)
   for(let i=0;i<hz*2;i++)f.step(1/hz,boost,joy)
   assert(f.spirit<5&&f.resting)
   for(let i=0;i<hz*2;i++)f.step(1/hz,boost,joy)
   assert(f.speed>.85*.49*(light?197:152)&&!f.resting)
   for(let i=0;i<hz;i++)f.step(1/hz,boost,joy)
   assert(Math.abs(f.speed-.49*(light?197:152))<.03)
   assert.equal(f.launches,1)
   for(let i=0;i<hz*11;i++)f.step(1/hz,empty,joy)
   assert.equal(f.spirit,100)
 }
})

test('A fresh press spends a partially restored reserve immediately, even below the full launch cost',()=>{
 const f=make()
 f.spirit=.21
 f.step(1/120,boost,joy)
 assert.equal(f.spirit,0)
 const count=f.launches
 for(let i=0;i<54;i++)f.step(1/120,empty,joy)
 assert(f.spirit>0&&f.spirit<spiritRules.launch)
 const left=f.spirit
 f.step(1/120,boost,joy)
 assert.equal(f.launches,count+1)
 assert.equal(f.spirit,0)
 assert(Math.abs(f.impulse-left/spiritRules.launch)<.00001)
})

test('Grazing follows a rising and falling bank. A deliberate ascent is never pulled down',()=>{
 const height=(_x,z)=>Math.max(0,12-((z+110)/27)**2)
 const f=make({...water,height,ground:height})
 f.light=true;f.jump(-2,['',0,0,2,0,-.1])
 let highest=0
 for(let i=0;i<114;i++){
   f.step(1/60,boost,joy)
   highest=Math.max(f.p.y,highest)
   assert(f.p.y>=height(f.p.x,f.p.z)+1)
 }
 assert(highest>13&&f.p.y<2.5&&f.skim>0)
 const rising=new Set(['KeyW','Space'])
 for(let i=0;i<48;i++)f.step(1/60,rising,joy)
 assert(f.skim===0&&f.p.y>14)
})

test('The banner responds to revisits, fast travel and altitude, without oscillating at the boundary',()=>{
 const update=createRegions(),p=vec(125,170,2600)
 assert(!update(p,.01,1).arrival)
 for(let i=1;i<=places.length;i++){
   const id=i%places.length,[name,x,z,y]=places[id]
   const r=update(p.set(x,Math.max(3,y),z),.01,1+i)
   assert(r.arrival)
   assert.equal(reach[r.id][0],name)
   assert(!update(p,.1,i+1).arrival)
 }
 p.y=900
 assert(!update(p,.05,9).arrival)
 assert.equal(update(p,.13,9).id,8)
 for(const height of [833,843,821,851,832,840])assert(!update(p.setY(height),.22,9).arrival)
 assert.equal(update(p.setY(1550),.24,9).id,5)
 assert.equal(update(p.setY(732),.23,9).id,0)
 assert.equal(update(p.set(4855,400,310),.26,9).id,9)
})

test('A surge samples the ground along the travelled path, independent of draw calls and frame rate',()=>{
 const meadow={...water,height:()=>1.2,ground:()=>1.2,flower:()=>.65}
 assert.equal(proximity(water,0,16,0,186,1).force,0)
 assert.equal(proximity(meadow,0,2.1,0,0,1).force,0)
 for(const world of [water,meadow]){
   const counts=[]
   for(const rate of [24,60,120]){
     const emitted=[],motion=passage(world,(...v)=>emitted.push(v))
     const p=vec(0,2.38,0),v=vec(0,0,-116),state={transit:1,launches:0,launchPoint:p.clone()}
     motion.advance(0,p,v,1,state)
     state.launches++
     for(let i=1;i<=rate;i++){
       state.burst=i/rate
       p.z=-116*i/rate
       motion.advance(i/rate,p,v,1,state)
     }
     assert(emitted.length>(world===water?4250:1330))
     assert(emitted.every(([wet])=>wet===(world===water)))
     assert(emitted.some(a=>a[12]===-1))
     assert(emitted.some(a=>a[9]<0)&&emitted.some(a=>a[9]>0))
     assert(motion.surge.w>.99)
     counts.push(emitted.length)
     motion.advance(1,p,v,1,state)
     assert.equal(emitted.length,counts.at(-1))
     state.transit++
     motion.advance(1.01,p.set(221,26,-17),v,1,state)
     assert(motion.path.every(h=>h.w===0||h.z===-17))
     assert(motion.surge.w>1.3)
     motion.advance(1.06,p.setZ(-21),v,1,state)
     assert.equal(emitted.length,counts.at(-1))
   }
   assert(Math.max(...counts)-Math.min(...counts)<=1)
 }
})

test('Lens dust has sparse clusters. Short turf covers overhead pixels with filtered highlights on every tile',()=>{
 const lens=lensSurface(),turf=shortTurf()
 for(const t of [lens,turf]){
   assert(t.generateMipmaps)
   assert.equal(t.minFilter,T.LinearMipmapLinearFilter)
   assert.equal(t.wrapS,T.RepeatWrapping)
   assert.equal(t.wrapT,T.RepeatWrapping)
 }
 const dust=lens.image.data.reduce((n,h)=>n+(h>19),0)/lens.image.data.length
 assert(dust>.01&&dust<.23)
 const {data,width}=turf.image
 let covered=0
 for(let y=0;y<width;y++)for(let x=0;x<width;x++)covered+=data[4*(x+width*y)]>0
 assert(covered/(width*width)>.78)
 assert(turf.anisotropy>=4)
 turf.dispose();lens.dispose()
})

test('Mid-distance blades have width even when projected directly onto the ground',()=>{
 const g=bentGrass()
 const {position,tint}=g.attributes
 assert.equal(tint.count,position.count)
 assert(position.count>=150&&position.array.every(Number.isFinite))
 const index=g.getIndex()
 const a=vec(),b=vec(),c=vec()
 let area=0
 for(let i=0;i<index.count;i+=3){
   a.fromBufferAttribute(position,index.getX(i))
   b.fromBufferAttribute(position,index.getX(i+1))
   c.fromBufferAttribute(position,index.getX(i+2))
   const topArea=Math.abs(b.sub(a).cross(c.sub(a)).y)/2
   assert(topArea>1e-6)
   area+=topArea
 }
 assert(area>.28)
 g.dispose()
})

test('The blue double front travels backwards once per launch and vanishes during sustained flight',()=>{
 const f=make(),fx=new T.Scene()
 const shock=createShock(fx)
 const {group}=fx.userData.condensation
 const [front]=group.children
 f.light=true;f.jump(2)
 let z=-Infinity
 for(let i=0;i<60*22;i++){
   f.step(1/60,boost,joy)
   shock(f.p,null,f.burst,f)
   if(i<23){
     assert(group.visible&&front.visible)
     assert(front.position.z>z)
     z=front.position.z
   }
   if(i>32)assert(!group.visible)
 }
 f.step(.1,empty,joy);f.step(.016,boost,joy)
 shock(f.p,null,f.burst,f)
 assert(group.visible)
})
