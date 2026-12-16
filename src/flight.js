import * as T from 'three'
import {site,bearing,nearby,crossingFloor,vault,openingHeight,blocksView} from './crossing.js'
import {booms,formation,makeLens} from './direction.js'
import {flightLimit,flightRate,launchPower,spiritRules,useSpirit} from './spirit.js'
import {startHour,sunPath} from './daylight.js'
import {createTimeShift} from './timeshift.js'
import {clamp,ease} from './world.js'
import {createWeather} from './weather.js'
import {footTravel,promenade} from './walk.js'
// name, x, z, altitude above sea (negative entries are relative to terrain), heading, camera pitch
export const places=[
 ['归云川',125,2600,170,-.343,-.092,'两水分流，河谷向北延伸'],
 ['照花原',-350,1020,-1.85,2.581,-.126,'掠过繁花，沿坡飞向溪湾'],
 ['明镜湖',138,390,2.4,-.38,-.038,'贴水而行，望见雪山倒影'],
 ['烟萝涧',113,-1457,138,.258,-.236,'三折飞瀑，松影入青潭'],
 ['万仞雪',-3050,-3000,1530,-.09,-.15,'沿着雪脊飞向北方'],
 ['天外天',1500,-2550,1825,-.575,-.107,'云海之上，群峰如岛'],
 ['桃溪渡',...site(0,73),2.3,bearing,-.151,'沿溪向前，穿过石拱与桃花'],
 ['青岚泽',2260,1900,74,.25,-.12,'群山环湖，一水碧于天']
]
const V=(...p)=>new T.Vector3(...p)
const damp=(a,b,k,dt)=>a+(b-a)*(1-Math.exp(-k*dt))
const delta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a))
// Three damped stages keep angular velocity continuous when the player
// changes their mind during a stop. Exact integration at a constant target
// keeps the timing of the shoulders and legs the same on slow frames.
export function followPose(stages,target,rate,dt){
 const k=rate*dt,r=Math.exp(-k),a=stages[0]-target,b=stages[1]-target,c=stages[2]-target
 stages[0]=target+a*r
 stages[1]=target+(b+k*a)*r
 stages[2]=target+(c+k*b+.5*k*k*a)*r
 return ease(.018,.98,stages[2])
}
const knots=[
 [95,133,2650],[-124,168,2260],[-188,221,1920],[-18,212,1540],[61,116,1030],
 [182,21,610],[161,21.5,235],[-102,116,-60],[-214,148,-376],[-166,185,-642],
 [-67,249,-926],[-72,315,-1210],[91,352,-1552],[327,467,-1830],[470,617,-2080],[700,849,-2360]
]
const rail=new T.CatmullRomCurve3(knots.map(k=>V(...k)),false,'catmullrom',.46)
export const route=t=>rail.getPoint(clamp(t/60))
export function createFlight(world,hero,friend,camera){
 const p=V(),v=V(),target=V(),right=V(),ahead=V(),temp=V(),eye=V()
 const lens=makeLens(hero,friend,camera,eye,target,right,ahead)
 const f={p,v,weather:createWeather(),timeShift:createTimeShift(),heading:0,pitch:0,look:0,roll:0,boost:0,flight:0,dive:0,hover:0,light:false,auto:false,paired:false,
   distanceZoom:1.32,runView:0,rear:0,speed:0,clock:0,hour:startHour,timeFlow:true,timeRate:1,film:null,burst:10,pulse:0,zoom:1.32,takeoff:0,fp:false,photo:null,shake:true,gold:false,
   spirit:spiritRules.capacity,resting:false,rest:0,pressing:false,launches:0,impulse:0,launchPoint:V(),
   skim:0,mark:-1,found:new Set(),spin:0,glide:0,orbitX:0,orbitY:0,watch:false,recenter:false}
 const prev=V(),inclination=[0,0,0],form=[0,0,0],lookBack=[0,0,0]
 const pivot=V(),heldPivot=V()
 let followBlend=1,alignTime=0
 const escort=f.escort={p:friend.root.position,v:V(),launchPoint:V(),active:false,transit:0,launches:0,burst:10}
 f.cloud=world.cloudMotion?.state
 const lastEscort=V()
 let travelling=false,bodySpeed=0,orbitAge=0,cloudFlight=0,poweredAge=10
 const safe=(x,z,y=p.y)=>{
   const bed=world.height?world.height(x,z):world.ground(x,z)
   const floor=Math.max(0,bed)
   const rock=(world.slope&&bed>-.47?ease(.14,.91,world.slope(x,z)):0)*(.66+11.04*ease(-.47,27,bed))
   return crossingFloor(x,z,y,floor+1.05+Math.max(rock,world.forest(x,z)*13.2))
 }
 const travel=footTravel(world,f,safe)
 // Keep held look-back and orbit offsets through a change of footing.
 const land=()=>travel.toggle()
 function stroll(i,custom){
   const destination=custom?[custom[1],custom[2],f.look]:promenade[i]
   if(!destination)return false
   const [x,z,yaw]=destination,spot=travel.surface.find(x,z,yaw,custom?88:645)
   if(!spot)return false
   jump(-2,['',spot.x,spot.z,spot.y,yaw,-.159])
   return travel.place(spot.x,spot.z,yaw)
 }
 function restPose(){
   inclination.fill(0);lookBack.fill(0);f.rear=0
   f.dive=0;f.hover=f.flight
   travelling=false;bodySpeed=0;orbitAge=cloudFlight=0
 }
 // A cloud channel can be hundreds of metres long. Allow a long lens
 // arm there, retract it over terrain and on the approach to a landing.
 const zoomLimit=()=>2.7+15.3*ease(510,910,p.y)*ease(50,275,p.y-world.ground(p.x,p.z))
 function jump(i,point=null){
   travel.reset()
   const [,x,z,h,yaw,pitch]=point||places[i]
   f.heading=f.look=yaw;f.pitch=pitch;f.auto=false;f.film=f.photo=null
   f.speed=f.boost=f.roll=f.spin=f.glide=f.takeoff=f.dive=f.pulse=f.runView=0
   f.flight=f.hover=+f.light
   form.fill(f.flight);restPose()
   escort.active=false
   poweredAge=f.burst=10;f.fp=false;f.skim=0;f.transit=(f.transit||0)+1
   f.impulse=0;f.resting=false;f.pressing=false
   f.orbitX=f.orbitY=0;f.watch=f.recenter=false
   followBlend=1;alignTime=0;pivot.setScalar(0)
   p.set(x,h<0?world.ground(x,z)-h:h,z);p.y=Math.max(p.y,safe(x,z))
   p.y=openingHeight(p)
   f.distanceZoom=f.zoom=Math.min(f.zoom,zoomLimit())
   v.set(0,0,0)
 }
 function begin(){
   jump(0);f.light=true;f.flight=f.dive=1;f.hover=0;f.film=0;f.burst=10
   form.fill(1);inclination.fill(1)
 }
 function airway(entrance){
   if(entrance==='rise'){
     const toward=sunPath(f.hour)
     if(toward.y<0)toward.negate()
     const bearing=Math.atan2(toward.x,-toward.z)-.086
     jump(-2,['云下起点',2000,-2425,618,bearing,Math.asin(toward.y)-.179])
   }else{
     jump(-2,['掠云起点',2450,-3250,1208,-.7854,-.158])
   }
 }
 function stop(){
   f.film=null;f.auto=false;f.takeoff=0;f.look=f.heading;f.pitch=-.155
   v.copy(ahead).multiplyScalar(26*flightRate)
 }
 function swivel(x,y){
   orbitAge=0
   f.orbitX=delta(0,f.orbitX+x)
   f.orbitY=clamp(f.orbitY+y,-1.41-f.pitch,1.26-f.pitch)
 }
 function aim(x,y){
   if(f.photo){
     f.photo.yaw+=x;f.photo.pitch=clamp(f.photo.pitch+y,-1.48,1.48)
   }else{
     // Taking over a stationary orbit must begin at its current bearing.
     // Otherwise one pixel after releasing the mouse can snap the camera
     // through half a turn back to the original heading.
     if((x||y)&&!f.watch&&!f.recenter&&(f.speed<1.2||f.gait.phase==='walk')&&(f.orbitX||f.orbitY)){
       // Keep the same framing, too. The shoulder and free-orbit pivots
       // differ by up to half a metre, visible even at identical yaw/pitch.
       heldPivot.copy(pivot);followBlend=0;alignTime=0
       f.look+=f.orbitX
       f.pitch=clamp(f.pitch+f.orbitY,-1.43,1.26)
       f.orbitX=f.orbitY=0
     }
     if(x||y)f.recenter=true
     f.look+=x;f.pitch=clamp(f.pitch+y,-1.43,1.26)
   }
 }
 function cinematic(dt){
   const t=f.film=Math.min(60,f.film+dt)
   const axis=rail.getTangent(t/60)
   p.copy(route(t));p.y=Math.max(p.y,safe(p.x,p.z))
   v.copy(axis).multiplyScalar(route(t+.05).distanceTo(route(t-.05))*10)
   f.heading=f.look=Math.atan2(axis.x,-axis.z)
   f.glide=Math.asin(axis.y)
   f.roll=.53*Math.sin(t*.74)*Math.cos(t*.24)
   f.speed=v.length()
   f.boost=.045+.91*ease(24.18,24.91,t)*(1-ease(26.7,27.7,t))+.95*ease(30.1,31,t)*(1-ease(34,36.06,t))
   for(const time of booms)if(t>=time&&t-dt<time+.0000001)f.burst=t-time
   f.pulse=Math.max(0,1-f.burst/.425)**1.85
 }
 function explore(dt,keys,joy,returnSpeed){
   const press=k=>+keys.has(k),turn=press('ArrowRight')-press('ArrowLeft')
   aim(turn*dt*1.68,(press('ArrowUp')-press('ArrowDown'))*dt*1.14)
   const vertical=press('Space')-Math.max(press('KeyC'),press('ControlLeft'),press('ControlRight'))
   const held=!!(press('ShiftLeft')||press('ShiftRight')||press('Boost'))
   const air=f.gait.phase==='air'
   const fast=useSpirit(f,held&&air,dt)
   const side=clamp(press('KeyD')-press('KeyA')+joy.x,-1,1)
   let drive=clamp(press('KeyW')-press('KeyS')+joy.y,-1,1)
   if(!drive&&(f.auto||(air&&held&&!vertical&&!side)))drive=1
   travelling=drive>.01||Math.abs(side)>.035
   if(!f.watch&&(f.speed>1.2||drive||side||vertical||f.recenter||f.fp)){
     f.recenter=true
     orbitAge+=dt
     const amount=Math.min(1-Math.exp(-dt*8.7),dt*returnSpeed/Math.max(.0001,Math.hypot(f.orbitX,f.orbitY)))
     const returnRate=amount*ease(0,.037,orbitAge)
     f.orbitX*=1-returnRate;f.orbitY*=1-returnRate
     if(Math.abs(f.orbitX)+Math.abs(f.orbitY)<.0007){
       f.orbitX=f.orbitY=0;f.recenter=false
     }
   }else orbitAge=0
   if(!air){
     travelling=false
     travel.step(dt,side,drive,held,vertical>0)
     return
   }
   const kick=fast?launchPower(f.burst)*f.impulse:0
   f.boost=damp(Math.max(f.boost,kick*.93),+fast,fast?13:6.3,dt)
   f.pulse=Math.max(0,1-f.burst/.411)**1.82
   const turnRate=delta(f.heading,f.look)
   const steer=turnRate*(1-Math.exp(-dt*10))
   if(followBlend===0&&!f.fp&&!drive&&!side&&!vertical&&f.speed<1.2){
     // A reverse orbit can leave the rider facing the camera. Let the
     // rider and escort turn in place without slowing actual steering.
     alignTime+=dt
     const limit=5.78*dt
     f.heading+=limit*Math.tanh(steer/Math.max(limit,1e-8))*ease(0,.146,alignTime)
   }else f.heading+=steer
   // Turning to match a stationary camera doesn't imply a banked turn.
   const bank=clamp(-turnRate*2.36-side*.56,-1,1)*ease(1.2,13,f.speed)
   f.roll=damp(f.roll,bank,7.9,dt)
   const th=f.heading
   const clearance=p.y-world.ground(p.x,p.z)
   // Near a surface, a shallow camera inclination should preserve a
   // grazing line. An explicit climb or a steep aim always overrides it.
   const tilt=Math.abs(f.pitch+.158)
   if(vertical||drive<=.01||tilt>.187||clearance>26)f.skim=0
   else if(!f.skim&&tilt<.149&&clearance<3.85)f.skim=clamp(clearance,1.59,3.81)
   const follow=(f.skim?1:1-ease(3.68,6.25,clearance))*(1-ease(.126,.187,tilt))
   const climb=clamp(f.pitch+.158,-1.31,1.26)*(1-follow)
   const lift=vertical||Math.sin(climb)*drive
   let dx=drive*Math.cos(climb)
   target.set(Math.sin(th)*dx+Math.cos(th)*side,lift,-Math.cos(th)*dx+Math.sin(th)*side)
   if(target.lengthSq()>1)target.normalize()
   // Freeze the held duration during coast. Tapping Shift and continuing
   // to fly normally must not apply a new brake after the release.
   if(fast)poweredAge=f.burst
   const top=flightLimit(f.flight,f.boost,poweredAge,fast?f.impulse:0)
   target.multiplyScalar(top*(.53+.47*Math.max(f.boost,ease(1,18,clearance),Math.abs(vertical))))
   v.lerp(target,1-Math.exp(-dt*(fast?13.8+51*kick:6.3)))
   prev.copy(p)
   p.addScaledVector(v,dt)
   let min=safe(p.x,p.z)
   // Anticipate the slope. Blend future samples to avoid sudden climbs on ridges.
   const probes=top>209?19:11
   for(let j=1;j<=probes;j++){
     const sec=j*.336/probes
     min=Math.max(min,safe(p.x+v.x*sec,p.z+v.z*sec)-sec*(6+sec*top*.59))
   }
   if(p.y<min){p.y=min;v.y=Math.max(v.y,0)}
   if(f.skim&&v.y<.31&&dt>0){
     // Reacquire a grazing height after clearing the crown of a hill.
     // Give the pilot a predictable way out with pitch or vertical input.
     const level=world.ground(p.x,p.z)+f.skim
     const step=(7+.38*Math.hypot(v.x,v.z))*dt
     p.y=Math.max(min,p.y+follow*clamp(damp(p.y,level,15.2,dt)-p.y,-step,step))
   }
   vault(p,v,prev)
   p.y=Math.min(3690,p.y)
   if(p.y===3690)v.y=Math.min(0,v.y)
   f.speed=v.length()
   f.glide=damp(f.glide,clamp(Math.atan2(v.y,Math.hypot(v.x,v.z)+7),-.8,.8),6,dt)
   travel.followDown(dt,vertical<0&&!held&&!drive&&!side)
 }
 function portrait(){
   const a=f.photo
   if(!a)return
   if(a.close){f.photo=a.wide;return}
   f.photo={wide:a,close:true,yaw:hero.faceAngle()+Math.PI+.33,pitch:-.055,dist:1.56,fov:25.5,hide:false}
 }
 function orbit(heading,pitch,dist,offset=0,vert=0){
   target.copy(p);target.y+=1+(f.photo?.footOffset||0)
   const v=V(Math.sin(heading)*Math.cos(pitch),Math.sin(pitch),-Math.cos(heading)*Math.cos(pitch))
   if(!f.photo){
     pivot.copy(right).multiplyScalar(offset);pivot.y=vert
     if(followBlend<1)pivot.lerp(heldPivot,1-ease(0,1,followBlend))
     target.add(pivot)
   }
   eye.copy(target).addScaledVector(v,-dist)
 }
 function pose(t,dt){
   const th=f.heading
   ahead.set(Math.sin(th),0,-Math.cos(th));right.set(Math.cos(th),0,Math.sin(th))
   const grounded=f.gait.weight,airborne=1-grounded
   // Ease the follow lens independently of the feet. Changing pace
   // or braking hard must not kick the view back and forth.
   f.runView=grounded?damp(f.runView,f.gait.run,6.3,dt):0
   const sp=clamp(f.speed/(96*(f.film!==null?1:flightRate)))**.65*airborne
   bodySpeed=f.film!==null?sp:damp(bodySpeed,sp,sp>bodySpeed?13:4.3,dt)
   hero.root.position.copy(p)
   const h=f.hover
   hero.root.position.y+=airborne*(.048*Math.sin(t*2.7)*(1-h)+h*(.105+.087*Math.sin(t*1.93)))
   const turn=ease(.14,1,h)
   hero.root.rotation.set(f.glide*(.45+.55*f.dive)*(1-.77*h)*airborne,
     -th+((1-bodySpeed)*.245*(1-f.flight)+turn*(.50+.037*Math.sin(t*1.1)))*airborne,
     (f.roll*.52-.047*turn)*airborne,'YXZ')
   hero.root.visible=!f.fp && !f.photo?.hide
   hero.update(t,dt,f.flight,bodySpeed,f.roll,f.dive,f.gait)
   const duo=f.paired||f.film!==null
   friend.root.visible=duo&&!f.photo?.hide
   if(!duo)travel.partner(null,dt,false)
   if(duo){
     const h=friend.root.position
     lastEscort.copy(h)
     if(f.film!==null)formation(f,h,right,ahead)
     else{
       const lead=4+.82*Math.sin(t*.78)+.74*bodySpeed
       const spread=(4.1+.54*Math.sin(t*.46)+1.48*bodySpeed)*(.74+.26*ease(.49,1.2,camera.aspect))
       h.copy(p).addScaledVector(right,spread).addScaledVector(ahead,lead)
       h.y+=.45+.64*Math.sin(t*1.17)+lead*Math.sin(f.glide)
       // Anticipate a rise on the offset flight line and ease back down.
       // Sampling just the current tree cell can put a kink in the trail.
       if(escort.active&&dt<=0)h.y=lastEscort.y
       else if(escort.active&&f.speed>2){
         for(let i=1;i<=9;i++){
           const u=i*.029
           h.y=Math.max(h.y,safe(h.x+v.x*u,h.z+v.z*u,h.y)-u*(5+u*f.speed*.76))
         }
         h.y=Math.max(h.y,lastEscort.y-(4+.18*f.speed)*dt)
       }
     }
     h.y=Math.max(safe(h.x,h.z,h.y),h.y)
     h.y=openingHeight(h)
     const mate=travel.partner(h,dt,true)
     // The second rider can skirt a bank or climb while the leader is
     // already over water. Use its actual swept path, including turns.
     if(!escort.active){
       escort.transit++
       escort.launches=f.launches
       escort.launchPoint.copy(h)
       escort.v.copy(v)
     }else if(dt>0){
       escort.v.subVectors(h,lastEscort).multiplyScalar(1/dt).clampLength(0,360)
       if(escort.launches!==f.launches){
         escort.launches=f.launches
         escort.launchPoint.copy(lastEscort)
       }
     }
     escort.burst=f.burst
     friend.root.rotation.copy(hero.root.rotation)
     friend.root.rotation.y-=grounded*delta(th,mate)
     friend.update(t+.4,dt,f.flight,bodySpeed,f.roll*.86,f.dive,escort.gait)
   }
   escort.active=duo
   const highWind=f.cloud?f.cloud.near*ease(67,161,Math.hypot(v.x,v.z))*(1-ease(.33,.81,Math.abs(f.glide))):0
   cloudFlight=damp(cloudFlight,highWind,highWind>.22?3.61:2.31,dt)
   const recoil=f.shake?Math.sin(Math.PI*ease(.08,.47,f.burst)):0
   let fov=53+4*sp+11*f.boost+8*f.pulse+7*recoil,bank=f.roll*.084
   let skew=null
   f.impact=1;f.aperture=0;f.shot=-1
   if(f.photo){
     orbit(f.photo.yaw,f.photo.pitch,f.photo.dist)
     if(f.photo.close){
       // Bind the orbit to the animated upper body, including prone flight.
       eye.sub(target)
       hero.portraitCenter(target)
       eye.add(target)
       f.focusDistance=f.photo.dist;f.aperture=.91
     }
     fov=f.photo.fov;bank=0
   }else if(f.film!==null){
     ;[fov,bank,skew]=lens(f)
   }else if(f.fp){
     eye.copy(p);eye.y+=1.14+.505*grounded
     const ph=f.pitch+.125,view=th+delta(th,f.look)*grounded
     target.copy(eye).add(V(Math.sin(view)*Math.cos(ph),Math.sin(ph),-Math.cos(view)*Math.cos(ph)))
     fov+=12
   }else{
     // Hold the chosen composition until the player flies or orbits again.
     // Blend the relative pivot, never the absolute camera position:
     // a burst can cover many metres during a single frame.
     if(followBlend<1&&(followBlend>0||f.speed>1.2||f.watch||f.rear>0)){
       followBlend=Math.min(1,followBlend+dt/.48)
     }
     if(f.zoom>2.7)f.zoom=Math.min(f.zoom,zoomLimit())
     f.distanceZoom=Math.exp(damp(Math.log(f.distanceZoom),Math.log(f.zoom),14,dt))
     const airDist=6.34-.88*f.dive-.39*h+.47*sp+1.02*f.boost+.64*recoil+3.66*cloudFlight
     const distance=f.distanceZoom*(airDist*airborne+(3.57+.33*f.runView)*grounded)
     fov+=grounded*(1.5+2.6*f.runView)
     const follow=(1-ease(.027,1.,Math.abs(f.orbitX)+Math.abs(f.orbitY)*.78))*(1-f.rear)
     // Hold X for a continuous over-the-shoulder orbit. Yaw, pitch,
     // steering, right-button orbit and wheel distance remain untouched.
     // Lengthen the arm only once the camera is high above the terrain.
     const wide=f.rear?ease(2.7,18,zoomLimit())*(1-ease(.32,.754,Math.abs(f.glide))):0
     const yaw=f.look+f.orbitX+f.rear*(2.38+.283*wide)
     const normal=clamp(f.pitch+f.orbitY-.088*f.dive*follow,-1.49,1.39)
     const tilt=normal+(-.297-.481*wide-normal)*f.rear
     const arm=distance+f.rear*Math.max(0,(14.7+134*wide-distance)*airborne+grounded*1.05)
     const up=(.50+.05*sp+.018*h+.17*f.dive)*(.29+.71*follow)
     orbit(yaw,tilt,arm,(.075+.66*f.dive)*follow*airborne,up*airborne+.202*grounded)
     if(f.rear>0){
       target.addScaledVector(ahead,-f.rear*(1.68+21*wide)*airborne)
       bank*=1-.87*f.rear
     }
     f.viewYaw=yaw;f.viewAngle=tilt;f.viewDistance=arm
   }
   // Keep the camera over the paving as well as the actual ground.
   // When looking up, raise the sight line by the lost camera travel so
   // that the player can still aim at the sky with their feet planted.
   const freeHeight=eye.y
   const road=grounded>0&&nearby(p.x,p.z)&&!f.fp&&!f.photo?.close
   const floor=road?travel.surface.ground:world.ground
   eye.y=Math.max(eye.y,Math.max(0,floor(eye.x,eye.z))+.67)
   if(!f.photo&&!f.fp&&f.film===null){
     for(let a=.1;a<1;a+=.1){
       temp.lerpVectors(target,eye,a)
       eye.y+=Math.max(0,(Math.max(0,floor(temp.x,temp.z))+.47-temp.y)/a)
     }
   }
   if(grounded>0&&!f.fp&&!f.photo?.close){
     const lift=ease(.124,.49,f.photo?.pitch??f.viewAngle)
     target.y+=(eye.y-freeHeight)*lift*grounded
   }
   if(nearby(p.x,p.z)&&f.film===null&&!f.fp){
     for(let a=.045;a<=1;a+=.035){
       temp.lerpVectors(target,eye,a)
       if(blocksView(temp.x,temp.y,temp.z,grounded)){
         eye.lerpVectors(target,eye,Math.max(.03,a-.046))
         break
       }
     }
   }
   if(f.shake&&!f.photo&&f.impact>0){
     const shake=.026*f.pulse+.006*f.boost+.048*recoil*recoil
     eye.y+=shake*Math.sin(t*87);eye.x+=shake*Math.sin(t*77)
     if(f.cloud&&f.film===null)fov+=5.3*f.cloud.edge+2.7*f.cloud.light
   }
   camera.position.copy(eye);camera.lookAt(target);camera.rotateZ(bank)
   if(skew)camera.quaternion.multiply(skew)
   camera.fov=fov+(!skew&&camera.aspect<1?12:0);camera.updateProjectionMatrix();camera.updateMatrixWorld()
 }
 function step(dt,keys,joy){
   f.timeShift.advance(f,dt,!f.photo&&f.film===null)
   if(!f.photo){
     f.clock+=dt
     f.flight=followPose(form,+f.light,8.36,dt)
     f.rear=followPose(lookBack,+(!f.fp&&f.film===null&&keys.has('KeyX')),6.71,dt)
     if(f.film!==null){
       f.burst+=dt;cinematic(dt)
     }else{
       // Substep quick launches as well as bridge crossings. This keeps
       // consumption, impulse and the low-pass camera independent of FPS.
       const swift=keys.has('ShiftLeft')||keys.has('ShiftRight')||keys.has('Boost')||f.speed>125*flightRate
       const steps=Math.max(1,Math.ceil(dt*(swift?120:60)-.0000001))
       for(let i=0;i<steps;i++){
         f.burst+=dt/steps
         explore(dt/steps,keys,joy,Math.min(7.59,.181/Math.max(.001,dt)))
       }
     }
     // The mode controls the sword. Horizontal travel controls the body.
     // Vertical ascents and slow drifting leave the rider free to stand.
     const planar=Math.hypot(v.x,v.z)
     const forward=Math.sin(f.heading)*v.x-Math.cos(f.heading)*v.z
     const extended=f.film!==null?1:ease(2,16,planar)*ease(-.83,.07,forward/Math.max(.01,planar))
     // Start easing out while there is still forward momentum. The
     // speed drops first, the chest follows, then the tucked knee settles.
     const lean=f.gait.phase!=='air'?0:(travelling||f.film!==null)?extended:extended*ease(7*flightRate,126*flightRate,planar)
     f.dive=f.flight*followPose(inclination,lean,lean>inclination[0]?14.45:4.53,dt)
     f.hover=clamp(f.flight-f.dive)
   }
   f.weather.advance(f.photo?0:dt,p.y)
   world.cloudMotion?.advance(f)
   pose(f.clock,f.photo?0:dt)
 }
 jump(0)
 return Object.assign(f,{step,jump,begin,stop,aim,swivel,safe,portrait,airway,restPose,zoomLimit,land,stroll,toggleSlow:travel.toggleSlow})
}
