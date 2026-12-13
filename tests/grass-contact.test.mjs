import test from 'node:test'
import assert from 'node:assert/strict'
import {DataUtils,Group,PerspectiveCamera} from 'three'
import {createFlight} from '../src/flight.js'
import {meadowContact} from '../src/grass-contact.js'
import {passage} from '../src/aerodynamics.js'
import {speeds} from '../src/walk.js'

const idle=new Set(),forward=new Set(['KeyW']),run=new Set(['KeyW','ShiftLeft'])
const joy={x:0,y:0}
function meadow(hz=60){
 const model=()=>({root:new Group(),update(){}})
 const f=createFlight({ground:()=>7,forest:()=>0},model(),model(),new PerspectiveCamera(53,16/9,.12,24000))
 f.look=0;assert(f.stroll(-1,['',0,0]))
 const contact=meadowContact()
 const {meadowBend:{value:tex},meadowArea:{value:area}}=contact.uniforms
 const {width:n,data}=tex.image
 const sample=(x,z)=>{
   const cell=p=>((Math.floor(p*area.z*n)%n)+n)%n
   const i=(cell(x)+n*cell(z))*4
   return Array.from(data.subarray(i,i+4),DataUtils.fromHalfFloat)
 }
 const step=(count,keys=idle)=>{
   for(let i=0;i<count;i++){
     f.step(1/hz,keys,joy)
     contact.update(f.clock,f)
   }
 }
 contact.update(f.clock,f)
 return {f,step,sample,area,contact,tex}
}

test('Stems take a load progressively and the tips lag behind through a gentle release',()=>{
 const {f,step,sample,area,contact,tex}=meadow()
 const center=()=>sample(.19,.03)
 step(1)
 assert(center()[2]>0&&center()[2]<.035)
 step(5)
 const early=center()
 assert(early[2]>.19&&early[2]<.45&&early[3]<early[2])
 step(56)
 const pressed=center()
 assert(pressed[2]>.96&&pressed[3]>.94)
 assert(sample(-.22,0)[0]<0&&pressed[0]>0)
 assert.deepEqual(sample(1.2,.24),[0,0,0,0])
 const version=tex.version
 for(let i=0;i<30;i++)contact.update(f.clock,f)
 assert.equal(tex.version,version)
 assert.deepEqual(center(),pressed)
 assert(f.land())
 step(33)
 const released=center()
 assert(released[2]>.44&&released[2]<.85&&released[3]>released[2])
 step(40)
 assert(center()[2]>.025&&center()[2]<.17)
 step(160)
 assert.equal(area.w,0)
 assert.deepEqual(center(),[0,0,0,0])
 const retired=tex.version
 step(40)
 assert.equal(tex.version,retired)
 contact.dispose()
})

test('A passing walker leaves a soft, stationary track at all three speeds across frame rates',()=>{
 for(const pace of ['slow','walk','run']){
   const peaks=[]
   for(const hz of [20,60,144]){
     const {f,step,sample,contact}=meadow(hz)
     if(pace==='slow')assert(f.toggleSlow())
     const keys=pace==='run'?run:forward
     const z=-1.5*speeds[pace]
     let max=0,first=0,time=0,last=0
     for(let i=1;i<=hz*3;i++){
       step(1,keys)
       const [x,,load]=sample(.19,z)
       if(load>.02&&!first)first=i/hz
       if(load>max){max=load;time=i/hz}
       if(i===2*hz)assert(load>.20&&x>.07&&f.p.z<z-.6)
       if(i>hz*2.15)assert(load<=last+.001)
       if(i===3*hz)assert(load<.05)
       last=load
     }
     assert(max>.51&&max<=1.02)
     assert(time-first>.17&&time-first<.78)
     peaks.push(max)
     contact.dispose()
   }
   assert(Math.max(...peaks)-Math.min(...peaks)<.056)
 }
})

test('The companion bends a separate swath, old stems recover in place and map jumps clear the field',()=>{
 const {f,step,sample,area,contact}=meadow()
 f.paired=true;step(60)
 const {x,z}=f.escort.p
 assert(sample(x,z)[2]>.84)
 f.paired=false
 step(23)
 assert(sample(x,z)[2]>.29&&sample(x,z)[2]<.72)
 assert(sample(0,0)[2]>.91)
 step(130)
 assert(sample(x,z)[2]<.01)
 f.jump(2);step(1)
 assert.equal(area.w,0);assert.equal(sample(0,0)[2],0)
 assert(f.stroll(6));step(82,forward)
 assert(f.gait.feet.every(b=>b.stone))
 assert.equal(area.w,0)
 contact.dispose()
})

test('Crossing the texture seam bends the same plants on either side without a second trail',()=>{
 const {f,step,sample,area,contact,tex}=meadow()
 const width=1/area.z
 assert(f.stroll(-1,['',-3*width,width]))
 step(120)
 const l=sample(f.p.x-.19,f.p.z),r=sample(f.p.x+.19,f.p.z)
 assert(l[0]<-.25&&r[0]>.25&&l[2]>.82&&r[2]>.82)
 step(95)
 const settled=tex.version
 step(24)
 assert.equal(tex.version,settled)
 step(190,run)
 assert(f.p.z<=.5)
 assert(sample(f.p.x,f.p.z+6)[2]>0)
 assert.equal(sample(f.p.x,f.p.z-6)[2],0)
 assert(area.w<width*.5)
 contact.dispose()
})

test('Running through flowers never activates the airborne wake, even after a turn',()=>{
 const {f,step,contact}=meadow()
 let emitted=0
 const wind=passage({height:()=>7,flower:()=>1,shade:()=>1,flowerHue:()=>1},()=>emitted++)
 for(let i=0;i<160;i++){
   if(i===82)f.aim(1.7,0)
   step(1,run)
   wind.advance(f.clock,f.p,f.v,0,f)
   assert(wind.path.every(x=>x.w===0))
 }
 assert.equal(emitted,0)
 assert(f.speed>7)
 contact.dispose()
})
