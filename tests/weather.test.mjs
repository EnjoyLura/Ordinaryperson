import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createWeather,transitionSeconds,weathers} from '../src/weather.js'
import {timePanel} from '../src/timepanel.js'
import {createTimeShift} from '../src/timeshift.js'
import {createDaylight,skies,hoursPerSecond,wrapHour,sunPath} from '../src/daylight.js'
import {cloudSampler} from '../src/cloudprofile.js'
import {footMarks} from '../src/footprints.js'

const close=(a,b,tol=1e-8)=>assert(Math.abs(a-b)<tol,a+' vs '+b)
const delta=(a,b)=>wrapHour(b-a+12)-12

test('G advances all eight presets, including midnight, without a discontinuity',()=>{
 const f={hour:22.5,timeFlow:false},shift=createTimeShift()
 for(const [target]of skies){
   const start=f.hour
   close(shift.next(f),target)
   assert.equal(f.hour,start)
   let time=0
   while(shift.target!==null&&time<11){
     const from=f.hour
     shift.advance(f,.02,true)
     const step=delta(from,f.hour)
     assert(step>=-1e-8&&step<.05)
     time+=.02
   }
   close(f.hour,target)
   assert(time>=2&&time<10)
 }
})

test('Time can be redirected or scrubbed in flight or preview without changing clock preferences',()=>{
 const shift=createTimeShift()
 const f={hour:14+10/60,timeFlow:true,timeRate:10}
 shift.next(f)
 shift.advance(f,1.22,true)
 const a=f.hour
 shift.advance(f,.0001,true)
 const b=f.hour
 shift.next(f);shift.next(f)
 assert.equal(shift.target,22.5)
 assert.equal(f.hour,b)
 shift.advance(f,.0001,true)
 close(f.hour-b,b-a,1e-7)
 shift.advance(f,11,false)
 close(f.hour,22.5)
 shift.advance(f,1,true)
 close(f.hour,22.5+10*hoursPerSecond)
 shift.choose(f,17.63)
 shift.advance(f,.6,false)
 assert(f.hour<22.5+10*hoursPerSecond&&f.hour>17.63)
 shift.scrub(f,49)
 shift.advance(f,12,false)
 assert.equal(f.hour,1)
 assert.equal(shift.target,null)
 assert.equal(shift.progress,1)
 assert.equal(f.timeFlow,true)
 assert.equal(f.timeRate,10)
})

test('Turning to the sun or a rainbow blends over the shorter arc and yields to player input',t=>{
 const panelElements={moments:{children:[]},scrub:{},rainbow:{}}
 globalThis.document={getElementById:id=>panelElements[id]}
 t.after(()=>{delete globalThis.document})
 const f={timeShift:createTimeShift(),hour:16.55,film:null,photo:null,gait:{phase:'air'},
   look:-4.86,pitch:-.042,orbitX:0,orbitY:0,v:{set(){}},restPose(){}}
 const hours=timePanel(f,{},()=>{})
 const sun=sunPath(f.hour),bearing=Math.atan2(-sun.x,sun.z)-Math.PI*2
 const start=f.look
 hours.look(true)
 close(f.look,start)
 hours.focus(.17)
 assert(f.look>start&&f.look<bearing)
 hours.focus(.95)
 close(f.look,bearing)
 close(f.heading,bearing)
 hours.look()
 hours.focus(.11)
 f.look+=.073
 const hand=f.look
 hours.focus(.44);hours.focus(1.6)
 close(f.look,hand)
 hours.look()
 hours.focus(2)
 close(Math.cos(f.look),Math.cos(Math.atan2(sun.x,-sun.z)-.087))
})

test('Time and weather transitions are stable at different frame rates',()=>{
 const sample=hz=>{
   const shift=createTimeShift(),f={hour:17.63,timeFlow:true,timeRate:3},w=createWeather()
   shift.next(f);w.choose(2)
   for(let i=0;i<4*hz;i++){
     shift.advance(f,1/hz,true)
     w.advance(1/hz,121)
   }
   return [f.hour,w.cover,w.rain,w.progress,w.time]
 }
 const a=sample(24),b=sample(144)
 a.forEach((x,i)=>close(x,b[i]))
})

test('A weather front thickens before rain, fades out overhead and returns on descent',()=>{
 const w=createWeather()
 assert(!w.choose(0))
 assert(!w.choose(-1))
 w.choose(2)
 w.advance(transitionSeconds*.21,0)
 assert(w.cover>0&&w.rain===0)
 let rain=0
 for(let i=0;i<80;i++){
   w.advance(transitionSeconds*.01,231)
   assert(w.rain>=rain-1e-8)
   rain=w.rain
 }
 close(w.rain,1);close(w.cover,1);close(w.snow,0)
 assert(w.wet>.75)
 const time=w.time
 w.advance(0,1500)
 assert(w.rain>0&&w.rain<1&&w.shade<1)
 w.advance(0,2060)
 close(w.rain,0);close(w.shade,0);close(w.cover,1)
 assert(w.wet>.75)
 w.advance(0,120)
 close(w.rain,1)
 w.choose()
 w.advance(transitionSeconds,50,false)
 close(w.time,time)
 close(w.snow,1);close(w.rain,0)
 assert.equal(w.index,3)
 w.choose()
 w.advance(transitionSeconds,50)
 assert.equal(w.index,0)
 close(w.snow,0)
})

test('Retargeting during rain and a rapid cycle preserve the instantaneous mix and rate of change',()=>{
 const w=createWeather()
 w.choose(2);w.advance(2.82,45)
 const a=w.rain
 w.advance(.0001,45)
 const b=w.rain
 w.choose();w.choose();w.choose()
 close(b,w.rain)
 w.advance(.0001,45)
 close(b-a,w.rain-b,1e-7)
 for(let i=0;i<710;i++){
   const before=[...w.weights]
   if(i%2===0)w.choose()
   w.advance(.023,45)
   close(w.weights.reduce((x,y)=>x+y),1)
   w.weights.forEach((x,j)=>{
     assert(x>=-1e-8&&x<1+1e-8)
     assert(Math.abs(x-before[j])<.009)
   })
 }
 w.advance(10,45)
 close(w.progress,1);close(w.weights[w.index],1)
 close(w.cover,weathers[w.index].cover)
 w.restore(83);close(w.cover,0);close(w.frost,0);close(w.time,0)
})

test('Ground snow settles, melts gradually and does not vanish on a climb',()=>{
 const w=createWeather(),d=createDaylight(),u=d.uniforms
 const noon=u.keyLight.value.length()
 w.choose(3);w.advance(2.7,10)
 assert(w.frost>0&&w.frost<w.snow)
 d.update(12,w)
 assert(u.keyLight.value.length()<noon)
 w.advance(20,10);close(w.frost,1,.001)
 w.advance(0,2130);d.update(12,w)
 close(u.weatherFront.value.w,0);close(u.weatherSurface.value.y,1,.001)
 close(u.keyLight.value.length(),noon)
 w.choose(0)
 for(let i=0;i<60;i++)w.advance(.1,10)
 assert(w.snow===0&&w.frost>0&&w.wet>0)
 w.advance(50,10);w.advance(50,10)
 close(w.frost,0);close(w.wet,0)
})

test('A clearing shower leaves sunlit droplets below the cloud deck and a still photograph freezes them',()=>{
 const w=createWeather()
 w.restore(2);close(w.bow,0)
 w.choose(0)
 for(let i=0;i<60;i++)w.advance(.1,45)
 assert(w.bow>.7)
 const before=[w.bow,w.frost,w.wet,w.time]
 w.advance(15,45,false)
 assert.deepEqual([w.bow,w.frost,w.wet,w.time],before)
 w.advance(0,1320);close(w.bow,0)
 w.advance(0,45);close(w.bow,before[0])
 w.advance(60,45);close(w.bow,0)
 w.restore(3);w.choose(0)
 for(let i=0;i<80;i++)w.advance(.1,45,false)
 assert.equal(w.bow,0)
 assert(w.frost>0&&w.wet>0)
 const snow=w.frost
 w.advance(8,45,false);close(w.frost,snow)
})

test('A thicker weather deck is detectable by the flight wake inside the actual cloud layer',()=>{
 const sample=cloudSampler({image:{width:4,data:new Uint8Array(4*4**3).fill(126)}})
 const at=(h,cover)=>sample(1300,h,300,0,2,cover)
 assert(at(1050,1)>.9)
 assert(at(1050,0)<.01)
 close(at(98,1),0);close(at(3320,1),0)
})
test('Fresh lowland snow accepts planted boot prints and clears them after takeoff',()=>{
 const uniforms={},contact=footMarks(uniforms)
 const f={weather:{frost:0},transit:0,gait:{phase:'walk',weight:1,steps:0,stepSide:1,
   feet:[{x:0,y:22,z:1,yaw:.1,sign:1},{x:1,y:22,z:1,yaw:.1,sign:-1}]}}
 contact(0,f);assert.equal(uniforms.tracks.value,0)
 f.weather.frost=.83;f.gait.steps++
 contact(.2,f);assert.equal(uniforms.tracks.value,1)
 f.gait.weight=0
 contact(15,f);assert.equal(uniforms.tracks.value,0)
})
