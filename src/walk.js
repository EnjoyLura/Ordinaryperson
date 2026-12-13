import {Vector3} from 'three'
import {clamp,ease} from './world.js'
import {site,bearing,nearby,across,along,pavilion,soffit} from './crossing.js'
import {footSurface} from './footing.js'
import {createGait} from './gait.js'

const {sin,cos,hypot,abs,min,max,PI}=Math
const damp=(k,dt)=>1-Math.exp(-k*dt)
const arc=(a,b)=>Math.atan2(sin(b-a),cos(b-a))
const vec=()=>new Vector3()
export const speeds={slow:1.62,walk:3.24,run:7.72}
const stairSpeeds={slow:1.334,walk:2.668,run:4.04}
export const promenade=[
  [-50,2420,-.535],[-350,1020,2.581],[348,450,.095],
  [106,-1449,.334],[-3466,-2408,2.2],null,
  [...site(-12,0),PI*.5+bearing],[2420,1840,-.535]
]

// Ground and flight share the same position, velocity, heading and clock.
// Keep the landing plan in world space; changing the camera never changes
// the target, and the map/film transitions can discard the whole plan.
export function footTravel(world,f,safe){
 const surface=footSurface(world),g=createGait(surface),other=createGait(surface,true)
 const {p,v}=f
 const start=vec(),goal=vec(),drift=vec(),prev=vec(),course=vec(),wing=vec(),hop=vec()
 let covered=false,hopAge=0,hopTime=0,lag=0,settling=false
 let span=0,age=0,apex=0,autoTime=0,lockout=0,blocked=0,attempt=0,hold=0
 let mateYaw=0,mateSpeed=0,attended=false,liftFrom=0
 let phase='air'
 f.gait=g;f.escort.gait=other
 const tell=(s)=>f.message?.(s)
 function set(name){
   g.phase=other.phase=phase=name
   if(name!=='walk')g.slow=g.hurry=false
   age=0;autoTime=0
 }
 function reset(){
   set('air');attended=false;hold=blocked=0;lockout=0
   g.weight=other.weight=g.impact=other.impact=g.bow=other.bow=0
   g.walk=other.walk=g.run=other.run=0
 }
 function clearBoost(){
   f.auto=false;f.skim=0;f.pressing=false;f.burst=10;f.takeoff=f.pulse=0
   f.roll=f.spin=0
 }
 function standby(){
   g.reset(p,f.heading)
   g.weight=1
   v.setScalar(0);f.speed=f.glide=f.boost=0
   set('walk')
 }
 function place(x,z,yaw,limit=580){
   const dest=surface.find(x,z,yaw,limit)
   if(!dest)return false
   clearBoost()
   f.heading=f.look=yaw;f.pitch=-.159
   f.orbitX=f.orbitY=0;f.recenter=false
   p.set(dest.x,dest.y,dest.z)
   attended=false
   standby()
   g.impact=0;g.bow=0
   return true
 }
 function touchdown(){
   set('touch')
   start.copy(p)
   v.setScalar(0);f.speed=f.glide=0
   g.reset(goal,f.heading)
 }
 function plan(dest){
   clearBoost()
   start.copy(p);drift.copy(v)
   goal.set(dest.x,dest.y,dest.z)
   const distance=hypot(goal.x-p.x,goal.z-p.z)
   const h=goal.y+1.68-p.y
   if(distance<.011&&h>-.702&&f.speed<3){
     touchdown();return
   }
   set('land')
   // Smoothly brake a fast approach. Clear ridges on a glide to shore
   // without teleporting sideways from the middle of a lake.
   span=.41+min(1.1,Math.sqrt(abs(h)*.008))+
      max(abs(h)/115,distance/44,min(.61,distance*.061))
   apex=0
   const count=clamp(Math.ceil(distance/3),3,120)
   for(let i=1;i<count;i++){
     const u=i/count
     const x=p.x+(goal.x-p.x)*u,z=p.z+(goal.z-p.z)*u
     const ground=surface.ground(x,z)
     apex=max(apex,(ground+1.12-p.y-h*u)/sin(PI*u))
   }
   apex=clamp(apex,0,46+.42*distance)
 }
 function descend(automatic=false){
   if(f.film!==null||f.photo||phase!=='air')return false
   if(nearby(p.x,p.z)&&abs(along(p.x,p.z))<5.5&&p.y<soffit(across(p.x,p.z))){
     if(!automatic)tell('桥下水深　飞出桥洞后可落地')
     return false
   }
   const glide=automatic?0:.126
   const dest=surface.find(p.x+v.x*glide,p.z+v.z*glide,f.look,automatic?1.35:640)
   if(!dest){
     if(!automatic)tell('附近没有落脚处　可在山河图选择步行起点')
     return false
   }
   if(hypot(dest.x-p.x,dest.z-p.z)>7||p.y-dest.y>23)
     tell('正在寻找落脚处　再次按 Z 可取消')
   attempt=0
   plan(dest)
   return true
 }
 function up(){
   if(phase==='rise'||phase==='air')return
   if(phase==='land'){
     set('air');v.multiplyScalar(.17)
     f.speed=v.length();f.skim=0;lockout=.53
     return
   }
   start.copy(p)
   liftFrom=g.weight
   // The pavilion has a solid roof. First glide out of the nearest
   // open end, then climb. Elsewhere carry a little of the last stride.
   covered=nearby(p.x,p.z)&&abs(across(p.x,p.z)-pavilion)<6.51&&abs(along(p.x,p.z))<5.2
   goal.copy(p)
   if(covered){
     const diff=across(p.x,p.z)-pavilion
     const forward=sin(f.heading-bearing)
     const end=abs(forward)>.45?forward:diff
     const [x,z]=site(pavilion+(end>0?8.2:-8.2),clamp(along(p.x,p.z),-1.34,1.34))
     goal.set(x,p.y,z)
   }else if(phase==='walk'&&surface.valid(p.x+.157*v.x,p.z+.157*v.z,.31)){
     goal.x+=.157*v.x;goal.z+=.157*v.z
   }
   const room=max(2.17,safe(goal.x,goal.z,p.y+2)-p.y+.91)
   span=covered?1.59:.71+.042*min(18,room)
   goal.y=p.y+room
   clearBoost();set('rise')
 }
 function toggle(){
   if(phase==='air')return descend()
   up();return true
 }
 function toggleSlow(){
   if(phase!=='walk'||f.photo||f.film!==null)return false
   g.slow=!g.slow
   return true
 }
 function followDown(dt,active){
   lockout=max(0,lockout-dt)
   if(!active||lockout>0||f.speed>3||p.y>safe(p.x,p.z)+.31){
     autoTime=0;return
   }
   if(surface.ground(p.x,p.z)<.28)return
   autoTime+=dt
   if(autoTime>=.18){
     autoTime=0
     if(!descend(true))lockout=1.5
   }
 }
 function move(dt,side,drive,run){
   // Use camera-relative input. Turn before a reversal and keep the
   // remaining momentum during the short weight transfer to the other foot.
   const amount=min(1,hypot(side,drive))
   const diff=amount>.018?arc(f.heading,f.look+Math.atan2(side,drive)):0
   const turn=clamp(diff*damp(14,dt),-dt*8.65,dt*8.65)
   f.heading+=turn
   const s=sin(f.heading),c=cos(f.heading)
   const slope=(surface.ground(p.x+s*.4,p.z-c*.4)-surface.ground(p.x-s*.4,p.z+c*.4))/.8
   const steps=surface.stairs(p.x,p.z)||run&&surface.stairs(p.x+s*1.05,p.z-c*1.05)
   const grade=abs(slope)
   const mode=run?'run':g.slow?'slow':'walk'
   const pace=speeds[mode]*(1-.36*ease(.105,.683,grade))
   const limit=steps?stairSpeeds[mode]:pace
   g.hurry=run&&amount>.12
   const speed=min(pace,limit)*amount*(.16+.84*ease(-.35,.93,cos(diff)))
   const response=damp(amount?(speed>f.speed?10.8:14.8):16.5,dt)
   v.x+=(speed*s-v.x)*response;v.z+=(-speed*c-v.z)*response
   if(!amount&&hypot(v.x,v.z)<.046){v.x=0;v.z=0}
   prev.copy(p)
   surface.stride(p,v.x*dt,v.z*dt)
   const distance=hypot(p.x-prev.x,p.z-prev.z)
   f.speed=dt>0?distance/dt:0
   v.subVectors(p,prev).multiplyScalar(1/Math.max(.00001,dt))
   // Catch a blocked route once. A stopped walker never slides into water.
   blocked=amount>.2&&f.speed<.075?blocked+dt:0
   if(blocked>.48&&hold<=0){
     f.auto=false;hold=5
     tell('前方难以通行　按空格起飞')
   }
   g.tick(p,f.heading,dt,turn/(dt*6.1))
 }
 function step(dt,side,drive,run,upHeld){
   if(dt<=0)return
   if(upHeld&&phase!=='rise')up()
   if(phase==='air')return
   age+=dt;hold=max(0,hold-dt)
   f.boost*=Math.exp(-dt*7.8);f.roll*=Math.exp(-dt*12)
   f.glide*=Math.exp(-dt*7.1)
   g.impact=max(0,g.impact-dt)
   if(phase==='walk'){
     if(!surface.valid(p.x,p.z,.21,.9)&&age<.31){
       // Distant map tiles can arrive after a quick travel. Correct an
       // occupied spawn once, before walking starts.
       const fix=surface.find(p.x,p.z,f.heading,9)
       if(fix&&f.speed<.06){p.set(fix.x,fix.y,fix.z);g.reset(p,f.heading)}
     }
     move(dt,side,drive,run)
     g.bow=.093*Math.sin(PI*ease(.39,.63,g.impact))+.014*ease(0,.48,g.impact)
     return
   }
   prev.copy(p)
   if(phase==='land'){
     const u=clamp(age/span),k=ease(0,1,u)
     p.lerpVectors(start,goal,k)
     p.y+=k*1.68+apex*sin(PI*k)
     const carry=age*Math.exp(-age*9.4)*(1-k)
     p.addScaledVector(drift,carry)
     p.y=max(p.y,surface.ground(p.x,p.z)+1.03)
     if(u===1){
       if(!surface.room(p.x,p.z,.315)&&attempt++<3){
         const alt=surface.find(p.x,p.z,f.look,41,.38)
         if(alt){plan(alt);return}
       }
       if(!surface.valid(p.x,p.z,.23,.79)){
         set('air');tell('这里难以落脚　请换个位置');return
       }
       touchdown();return
     }
   }else if(phase==='touch'){
     const u=clamp(age/.778)
     g.weight=ease(.025,.86,u)
     p.lerpVectors(start,goal,ease(0,1,u*u*.53+u*.47))
     g.bow=.033*sin(PI*ease(.42,1,u))+.023*ease(.78,1,u)
     if(u===1){
       standby();g.impact=.63;g.bow=.023
       g.steps++;g.stone=g.feet.some(a=>a.stone)
       return
     }
   }else if(phase==='rise'){
     const u=clamp(age/span)
     const release=ease(.081,covered?.39:.787,u)
     g.weight=liftFrom*(1-release)
     g.bow=.106*sin(PI*ease(0,covered?.276:.438,u))
     p.lerpVectors(start,goal,covered?ease(.149,.815,u):1-(1-u)**4)
     if(covered){
       const low=surface.ground(p.x,p.z)+1.21*ease(.085,.433,u)
       p.y=low+(goal.y-low)*ease(.704,1,u)
     }else{
       p.y=start.y+(goal.y-start.y)*ease(.135,1,u)
       if(liftFrom>.998&&u<.257)g.tick(p,f.heading,dt)
     }
     if(u===1){
       set('air');g.weight=g.bow=0
       lockout=.54;v.setScalar(0);f.speed=0;f.skim=0
       return
     }
   }
   v.subVectors(p,prev).multiplyScalar(1/dt)
   f.speed=v.length()
 }
 // Prefer walking shoulder to shoulder. Keep the target on the same bank
 // and choose a narrower formation at a railing or a tree.
 function rendezvous(base,a,s,c){
   function choose(w,lead){
     const x=base.x+c*w+s*lead,z=base.z+s*w-c*lead
     if(!surface.valid(x,z,.281))return false
     const y=surface.ground(x,z)
     if(abs(y-base.y)>.96)return false
     course.set(x,y,z)
     return true
   }
   if(choose(1.31,.76)||choose(.91,.96)||choose(.21,1.24)||
      choose(.12,-1.21)||choose(-.91,.58))return
   const next=surface.find(base.x,base.z,a,3,.28)
   if(next)course.set(next.x,next.y,next.z)
   else course.copy(wing)
 }
 // If a rock or a bend in the shore separates the pair, make a short
 // flight above the obstruction. Retain the existing departure pose and
 // find the new landing contacts before blending back to a walk.
 function reunite(dt){
   const u=clamp((hopAge+=dt)/hopTime)
   const lift=ease(.012,.285,u)*(1-ease(.689,1,u))
   other.weight=1-lift
   wing.lerpVectors(hop,course,ease(.096,.986,u))
   const y=surface.ground(wing.x,wing.z)
   wing.y=max(wing.y,y)+sin(PI*u)**2*min(2.7,1.06+hopTime)
   if(u>.52&&!settling){
     other.reset(course,mateYaw);settling=true
   }
   if(u===1){
     hopTime=lag=mateSpeed=0
     wing.copy(course);other.reset(wing,mateYaw)
   }
 }
 function accompany(dt,a){
   const tx=course.x-wing.x,tz=course.z-wing.z
   const d=hypot(tx,tz),b=arc(mateYaw,d>.20?Math.atan2(tx,-tz):a)
   mateYaw+=clamp(b*damp(9,dt),-dt*6.74,dt*6.74)
   if(!hopTime&&(d>5.36||lag>.64&&d>1.45)){
     hop.copy(wing);hopTime=clamp(.65+d*.106,.77,1.56)
     hopAge=0;settling=false
   }
   if(hopTime){reunite(dt);return}
   // Shorten the following distance as the leader accelerates so a
   // sustained run doesn't leave the escort behind or trigger a hop.
   const pursuit=3.48+2.96*ease(speeds.slow,speeds.run,f.speed)
   const speed=min(d*pursuit,speeds.run*1.18)*ease(.07,.39,d)*(.19+.81*ease(-.62,.92,cos(b)))
   mateSpeed+=(speed-mateSpeed)*damp(12,dt)
   const u=min(.95,mateSpeed*dt/max(.0001,d))
   // Maintain a small personal space when the player turns across the path.
   const dx=wing.x-p.x,dz=wing.z-p.z,r=hypot(dx,dz)
   const push=clamp((.828-r)*11,0,4.12)*dt/max(.01,r)
   const x0=wing.x,z0=wing.z
   surface.stride(wing,tx*u+dx*push,tz*u+dz*push)
   const advanced=hypot(wing.x-x0,wing.z-z0)
   lag=d>1.41&&advanced<dt*.36?lag+dt:max(0,lag-dt*3)
   other.tick(wing,mateYaw,dt,b*.58)
 }
 function partner(h,dt,paired){
   other.weight=paired?g.weight:0
   const underEaves=phase==='rise'&&covered&&attended
   if(!paired||!g.weight&&!underEaves){attended=false;return f.heading}
   const a=f.heading
   if(phase!=='rise'||!attended)rendezvous(phase==='touch'?goal:p,a,sin(a),cos(a))
   if(!attended){
     wing.copy(course);mateYaw=a;mateSpeed=lag=hopTime=0
     other.reset(wing,mateYaw);attended=true
   }
   if(dt>0&&phase==='walk')accompany(dt,a)
   else if(hopTime)other.weight=1-ease(.012,.285,hopAge/hopTime)*(1-ease(.689,1,hopAge/hopTime))
   if(phase==='rise')other.weight=min(other.weight,g.weight)
   if(underEaves){
     // Keep both riders below the eaves until the leader reaches open sky.
     prev.copy(p).add(wing).sub(start)
     prev.y=max(prev.y,surface.ground(prev.x,prev.z)+.73*(1-g.weight))
     h.lerp(prev,1-ease(.713,1,age/span))
   }else h.lerp(wing,g.weight)
   other.impact=g.impact;other.bow=g.bow
   return mateYaw
 }
 return {reset,toggle,toggleSlow,place,step,partner,followDown,surface}
}
