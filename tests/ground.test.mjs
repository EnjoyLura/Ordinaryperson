import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,PerspectiveCamera,Quaternion,Vector3} from 'three'
import {createFlight} from '../src/flight.js'
import {createHero} from '../src/hero.js'
import {footSurface} from '../src/footing.js'
import {footMarks} from '../src/footprints.js'
import {flightLimit,launchPower} from '../src/spirit.js'
import {speeds} from '../src/walk.js'
import {across,along,site,platform,pavilion} from '../src/crossing.js'

const still=new Set(),forward=new Set(['KeyW']),run=new Set(['KeyW','ShiftLeft'])
const jet=new Set(['ShiftLeft']),joy={x:0,y:0}
const near=(a,b,tolerance=1e-6)=>assert(Math.abs(a-b)<=tolerance,a+' differs from '+b)
const avatar=()=>({root:new Group(),update(){}})
const simulate=(world={},model=avatar())=>{
 const ground={ground:()=>7,forest:()=>0,...world}
 const camera=new PerspectiveCamera(53,16/9,.12,24000)
 const f=createFlight(ground,model,avatar(),camera)
 const step=(count,keys=still,hz=60)=>{
   for(let i=0;i<count;i++)f.step(1/hz,keys,joy)
 }
 const place=(x=0,z=0,yaw=0)=>{
   f.look=yaw;assert(f.stroll(-1,['',x,z]))
   f.step(1/60,still,joy)
 }
 f.timeFlow=false
 return {f,camera,step,place,surface:footSurface(ground)}
}
test('Manual flight scales the full previous speed profile by 70% while retaining impulse timing',()=>{
 for(const form of [0,.12,.47,.81,1]){
   const old=152+45*form
   const cruise=36+24*form
   near(flightLimit(form,1,12,1),.49*old)
   near(flightLimit(form,0,12,0),.7*cruise)
   for(const age of [0,.054,.091,.137])for(const force of [.3,1]){
     const before=cruise+.93*(old-cruise)+(114+33*form)*launchPower(age)*force
     near(flightLimit(form,.93,age,force),.7*before)
   }
   let last=Infinity
   for(let j=0;j<90;j++){
     const speed=flightLimit(form,1,j/100,1)
     assert(speed<=last&&speed>=.49*old-1e-7)
     last=speed
   }
 }
 for(const rate of [15,30,60,144])for(const light of [false,true]){
   const {f,step}=simulate()
   f.light=light;f.jump(-2,['',0,0,540,0,-.158])
   let peak=0
   for(let i=0;i<rate*3;i++){
     step(1,jet,rate);peak=Math.max(peak,f.speed)
   }
   near(f.speed,light?96.53:74.48,.02)
   near(f.launches,1)
   assert(peak>.7*(light?305:240))
   near(f.spirit,79.6,.002)
   step(rate*3,still,rate);near(f.spirit,100)
 }
})
test('Cruise, automatic forward motion, vertical and diagonal flight share the reduced cap',()=>{
 for(const light of [false,true])for(const input of [['KeyW'],['KeyA'],['KeyD','Space'],['KeyC'],[],['touch']]){
   const {f}=simulate()
   f.light=light;f.jump(-2,['',0,0,900,0,-.158])
   f.auto=!input.length
   const keys=new Set(input),stick=input[0]==='touch'?{x:.6,y:.8}:joy
   for(let i=0;i<240;i++)f.step(1/60,keys,stick)
   near(f.speed,light?42:25.2,.0001)
   near(f.v.length(),f.speed)
   near(f.spirit,100)
 }
})
test('A short tap followed by forward input keeps the scaled glide after key release',()=>{
 for(const light of [false,true]){
   const {f,step}=simulate()
   f.light=light;f.jump(-2,['',0,0,360,0,-.158])
   step(12,run,120)
   const cruise=light?42:25.2,extra=.7*(light?137:116)
   let speed=f.speed,boost=f.boost
   for(let i=0;i<72;i++){
     boost*=Math.exp(-6.3/120)
     speed+=(cruise+extra*boost-speed)*(1-Math.exp(-6.3/120))
     step(1,forward,120)
     near(f.speed,speed,1e-5)
   }
 }
})
test('Landing preserves the selected form, includes a soft touch, cancels, and takes off again',()=>{
 for(const light of [false,true]){
   const {f,step}=simulate()
   f.light=light;f.jump(-2,['',0,0,143,.4,-.158])
   assert(f.land());step(21);assert.equal(f.gait.phase,'land')
   const mid=f.p.clone()
   assert(f.land());assert.equal(f.gait.phase,'air')
   near(f.p.distanceTo(mid),0)
   assert(f.land())
   let touch=false,bend=false,prev=0
   for(let i=0;i<280;i++){
     step(1)
     if(f.gait.phase==='touch'){
       assert(f.gait.weight>=prev&&f.gait.weight<=1)
       prev=f.gait.weight;touch=true
     }
     if(f.gait.phase==='walk'&&f.gait.bow>.068)bend=true
   }
   assert(touch&&bend)
   near(f.p.y,7);near(f.gait.weight,1);near(f.speed,0)
   assert.equal(f.light,light)
   step(1,new Set(['Space']));assert.equal(f.gait.phase,'rise')
   step(100);assert.equal(f.gait.phase,'air')
   near(f.gait.weight,0);assert(f.p.y>8.96)
   near(f.flight,+light)
   assert.equal(f.launches,0)
 }
})
test('Holding descent settles on land, but a low pass, still hover or a dive over water stays airborne',()=>{
 const down=new Set(['KeyC'])
 for(const water of [false,true]){
   const {f,step}=simulate({ground:()=>water?0:7})
   f.jump(-2,['',0,0,9,0,-.158]);step(100)
   assert.equal(f.gait.phase,'air')
   step(60,new Set(['KeyC','KeyW']))
   assert.equal(f.gait.phase,'air')
   step(155,down)
   assert.equal(f.gait.phase,water?'air':'walk')
   if(water)assert(!f.land())
 }
})
test('Walking uses the camera bearing, brakes into a relaxed stance and never spends spirit',()=>{
 for(const hz of [20,60,144]){
   const {f,place,step}=simulate()
   place(0,0,Math.PI/2)
   step(2*hz,forward,hz);near(f.speed,speeds.walk,.002)
   near(f.p.z,0);assert(f.p.x>6.1&&f.p.x<6.35)
   const old=f.gait.steps
   step(4*hz,run,hz);near(f.speed,speeds.run,.001)
   assert(f.gait.steps-old>=16&&f.gait.steps-old<=18)
   near(f.spirit,100);assert.equal(f.launches,0)
   const stop=f.p.clone()
   step(2*hz,jet,hz)
   // Braking from the new top speed takes less than half a metre.
   assert(f.p.distanceTo(stop)<.48);near(f.speed,0)
   assert(f.gait.feet.every(a=>!a.free&&!a.lift))
   const p=f.p.clone()
   const stance=f.gait.feet.map(a=>[a.x,a.z])
   f.aim(1.24,.14);step(hz)
   near(p.distanceTo(f.p),0)
   assert.deepEqual(stance,f.gait.feet.map(a=>[a.x,a.z]))
   f.photo={yaw:f.look,pitch:-.3,dist:6,fov:42}
   step(hz,run,hz);near(p.distanceTo(f.p),0)
   f.photo=null;step(hz,new Set(['KeyD']),hz)
   assert(f.p.distanceTo(p)>1.1)
 }
})
test('Ground pace toggles independently from sprint, camera and flight at different frame rates',()=>{
 assert.deepEqual(speeds,{slow:1.62,walk:1.62*2,run:3.86*2})
 for(const hz of [15,30,60,144]){
   const {f,place,step}=simulate()
   assert(!f.toggleSlow())
   place()
   const g=f.gait
   assert.equal(g.slow,false)
   assert(f.toggleSlow());assert(g.slow)
   step(2*hz,forward,hz);near(f.speed,1.62,.001)
   const count=g.steps
   step(4*hz,forward,hz)
   assert(g.steps-count>=8&&g.steps-count<=10)
   assert(g.run<.01)
   f.paired=true
   for(let i=0;i<6*hz;i++){
     step(1,run,hz)
     assert(f.escort.p.distanceTo(f.p)<2.5)
     assert.equal(f.escort.gait.weight,1)
     assert(g.slow&&g.hurry)
   }
   near(f.speed,7.72,.001);near(f.spirit,100)
   assert(g.run>.98)
   step(hz,forward,hz);near(f.speed,1.62,.001)
   assert(g.slow&&!g.hurry)
   step(hz,still,hz);near(f.speed,0)
   assert(g.slow)
   f.auto=true
   step(hz,still,hz);near(f.speed,1.62,.001)
   assert(f.toggleSlow());assert(!g.slow)
   step(hz,still,hz);near(f.speed,3.24,.001)
   assert(g.run>.16&&g.run<.4)
   assert(f.toggleSlow())
   f.photo={yaw:f.look,pitch:-.3,dist:6,fov:42}
   assert(!f.toggleSlow());assert(g.slow)
   f.photo=null
   assert(f.land());assert(!g.slow&&!f.toggleSlow())
   step(2*hz,still,hz);assert.equal(g.phase,'air')
   assert(f.land());step(3*hz,still,hz)
   assert.equal(g.phase,'walk');assert(!g.slow)
   step(hz,forward,hz);near(f.speed,3.24,.001)
   assert(f.toggleSlow());place()
   assert(!g.slow);assert.equal(f.launches,0)
 }
})
test('A hard start, Ctrl change and stop do not make the follow lens jump',()=>{
 const {f,place,step,camera}=simulate()
 place()
 const g=f.gait
 step(80,forward)
 const normal=camera.fov
 let sprint=0
 for(const [key,toggle] of [[run,false],[forward,true],[run,false],[still,false]]){
   if(toggle)assert(f.toggleSlow())
   for(let i=0;i<70;i++){
     const lastFov=camera.fov,lastArm=f.viewDistance
     step(1,key)
     assert(Math.abs(camera.fov-lastFov)<.27)
     assert(Math.abs(f.viewDistance-lastArm)<.046)
     assert(Number.isFinite(g.run))
   }
   if(key===run)sprint=camera.fov
 }
 assert(sprint>normal+1.4&&normal>camera.fov+.48)
 assert(g.slow&&!g.hurry)
})
test('Stone stairs keep the old slow step and double both other limits',()=>{
 for(const [mode,speed] of [['slow',1.334],['walk',2.668],['run',4.04]]){
   const {f,step}=simulate({ground:()=>0})
   assert(f.stroll(6))
   if(mode==='slow')assert(f.toggleSlow())
   step(95,mode==='run'?run:forward)
   near(f.speed,speed,.001)
   assert(f.gait.feet.every(a=>a.stone))
 }
})
test('A dry landing is selected over a lake. Collision, steep slopes and deep water constrain ground motion only',()=>{
 const world={height:(x,z)=>Math.min(7,z*.22),ground:(x,z)=>Math.max(0,Math.min(7,z*.22))}
 const {f,step,surface}=simulate(world)
 f.jump(-2,['',0,-19,12,0,-.132]);const start=f.p.clone()
 assert(f.land());near(f.p.distanceTo(start),0)
 step(265);assert.equal(f.gait.phase,'walk');assert(f.p.z>1)
 step(190,run)
 assert(surface.valid(f.p.x,f.p.z));assert(f.p.y>=.215)
 const before=f.p.clone()
 assert(!f.stroll(-1,['',0,-145]));near(f.p.distanceTo(before),0)
 const wall=footSurface({ground:(x,z)=>7+Math.max(0,-z)*1.4})
 assert(!wall.valid(0,-.5))
 const rock={ground:()=>7}
 const trail=footSurface(rock)
 assert(trail.valid(0,-1))
 rock.trunks=(_,__,add)=>add(0,-1,.31,.31,0,7,10)
 rock.stones=(_,__,add)=>add(2,-3,.87,.34,.54,6,9)
 rock.solidRevision=1
 assert(!trail.valid(0,-1));assert(!trail.valid(2,-3))
 const p=new Vector3(0,7,0)
 for(let i=0;i<90;i++){
   trail.stride(p,0,-.041)
   assert(trail.valid(p.x,p.z))
 }
 assert(p.z>-.43)
})
test('A held rear view survives landing and the follow camera can look up from the ground',()=>{
 const {f,step,camera}=simulate()
 f.jump(-1,['',0,0,11,0,-.18])
 const rear=new Set(['KeyX'])
 step(109,rear)
 const a=camera.quaternion.clone()
 assert(f.rear>.98&&f.land())
 step(1,rear)
 assert(a.angleTo(camera.quaternion)<.045&&f.rear>.98)
 step(125,rear);assert.equal(f.gait.phase,'walk')
 assert(f.rear>.98)
 step(113)
 const p=f.p.clone()
 f.aim(.62,.95);step(20)
 const dir=camera.getWorldDirection(new Vector3())
 near(Math.asin(dir.y),f.pitch,.005)
 near(f.p.distanceTo(p),0)
 assert(camera.position.y>=p.y+.64)
})
test('The bridged route handles the lower opening, stone stairs, rail, pavilion and rooftop clearance',()=>{
 const ground=(x,z)=>Math.max(0,5+.51*(across(x,z)-32))
 const {f,step,surface}=simulate({ground})
 const pos=site(0,0)
 f.jump(-2,['',...pos,2,0,-.14])
 assert.equal(f.land(),false)
 assert(f.stroll(6));f.paired=true
 assert(surface.valid(...site(1,0)))
 assert(!surface.valid(...site(1,2.45)))
 const coord=p=>across(p.x,p.z)
 for(let i=0;i<1250&&coord(f.p)<24.3;i++){
   step(1,run)
   near(along(f.p.x,f.p.z),0,.01)
   assert(f.p.y>=platform-.02)
   near(f.p.y,surface.ground(f.p.x,f.p.z))
   for(const foot of f.gait.feet)if(!foot.free){
     near(foot.y,surface.ground(foot.x,foot.z,true),.001)
     for(const offset of [-.064,.171]){
       near(foot.y,surface.ground(foot.x+Math.sin(foot.yaw)*offset,foot.z-Math.cos(foot.yaw)*offset,true),.011)
     }
   }
 }
 step(56)
 assert(Math.abs(coord(f.p)-pavilion)<2)
 near(f.p.y,platform-.0115)
 assert(f.gait.stone)
 assert(f.land())
 for(let i=0;i<111;i++){
   const last=f.escort.p.clone()
   step(1)
   for(const p of [f.p,f.escort.p]){
     if(Math.abs(coord(p)-pavilion)<5.46)assert(p.y<platform+2.06)
   }
   assert(last.distanceTo(f.escort.p)<.85)
 }
 assert.equal(f.gait.phase,'air')
 assert(coord(f.p)>pavilion+6.6)
})
test('Companions use independent contacts, leave an obstacle behind and settle back onto their route',()=>{
 const trunks=(x,z,add)=>add(1.31,-3,.65,.25,0,7,9.5)
 const {f,place,step}=simulate({trunks})
 f.paired=true
 place()
 let independent=false
 for(let i=0;i<375;i++){
   step(1,forward)
   const h=f.escort
   assert(h.active)
   assert(h.p.distanceTo(f.p)<6.97)
   if(h.gait.weight===1)assert(h.p.y>=6.99)
   if(h.gait.steps&&Math.abs(f.gait.beat-h.gait.beat)>.22)independent=true
 }
 assert(independent)
 assert(f.escort.gait.steps>=5)
 step(180)
 assert(f.escort.p.z<-8.3)
 near(f.escort.gait.weight,1);near(f.escort.p.y,7)
 const wing=f.escort.p.clone()
 f.aim(2.51,.04)
 step(67)
 near(wing.distanceTo(f.escort.p),0,.01)
 f.paired=false;step(1)
 assert(!f.escort.active);near(f.escort.gait.weight,0)
 f.jump(0)
 assert.equal(f.gait.phase,'air');near(f.gait.weight,0)
})
test('Real boots hold their supporting edge on slopes, release it at toe-off and pivot during a reversal',()=>{
 const actor=createHero()
 const legs=['L','R'].map(side=>actor.root.getObjectByName('ankle.'+side))
 const vec=()=>new Vector3()
 for(const grade of [0,.28,-.28,'bridge']){
   const bridge=grade==='bridge'
   const ground=bridge?()=>0:(x,z)=>21-z*grade
   const {f,place,step,surface}=simulate({ground},actor)
   if(bridge)assert(f.stroll(6))
   else place()
   const prior=[{},{}]
   let plants=0,transfers=0
   for(let i=0;i<313;i++){
     const keys=i<160?forward:i<256?run:bridge?still:new Set(['KeyS'])
     step(1,keys)
     actor.root.updateMatrixWorld()
     for(let j=0;j<2;j++){
       const boot=legs[j],foot=f.gait.feet[j],last=prior[j]
       const q=boot.getWorldQuaternion(new Quaternion())
       const pivot=foot.rollOff>0?.064:-.171
       const sole=boot.localToWorld(vec().set(0,-.077,pivot))
       if(last.q&&grade===0)assert(q.angleTo(last.q)<.4)
       if(!foot.free){
         const dist=sole.y-surface.ground(sole.x,sole.z,true)
         near(dist,0,.018)
         if(!last.free&&last.pivot===pivot&&i>50&&i<149){
           near(last.sole.distanceTo(sole),0,.0018);plants++
         }
       }else if(foot.lift>.046)transfers++
       prior[j]={free:foot.free,q,sole,pivot}
     }
   }
   assert(plants>50&&transfers>55)
 }
})
test('Light joystick pressure and resuming mid-step never leave a planted foot in the air',()=>{
 for(const hz of [20,60,120]){
   const {f,place,step,surface}=simulate()
   place()
   for(let i=0;i<6*hz;i++){
     f.step(1/hz,still,{x:0,y:.09})
     for(const foot of f.gait.feet)assert(Math.hypot(foot.x-f.p.x,foot.z-f.p.z)<.34)
   }
   step(hz)
   assert(f.p.z<-.78)
   for(let j=0;j<8;j++){
     step(Math.round(hz*(.23+.04*j)),j%2?run:forward,hz)
     step(Math.round(hz*.168),still,hz)
     for(let i=0;i<hz*.5;i++){
       f.step(1/hz,forward,joy)
       for(const foot of f.gait.feet)if(!foot.free){
         near(foot.y,surface.ground(foot.x,foot.z,true),.001)
       }
     }
   }
 }
})
test('Impressions stay in world space, age away and clear on fast travel',()=>{
 const {f,step,place}=simulate({ground:()=>1410})
 const uniforms={},stamp=footMarks(uniforms)
 place()
 for(let i=0;i<195;i++){step(1,forward);stamp(f.clock,f)}
 assert(uniforms.tracks.value>6)
 const old=uniforms.footprints.value[0].clone()
 step(6,forward);stamp(f.clock,f)
 near(uniforms.footprints.value[0].clone().sub(old).length(),0)
 f.land();step(90);stamp(f.clock,f)
 assert(uniforms.solePoints.value.every(p=>p.w===0))
 assert(uniforms.tracks.value>0)
 stamp(f.clock+14.5,f);near(uniforms.tracks.value,0)
 f.jump(5);stamp(f.clock,f);near(uniforms.tracks.value,0)
})
