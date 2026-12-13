import {Vector3,Quaternion,Matrix4,Euler} from 'three'
import {clamp,ease} from './world.js'

const {cos,sin,PI,sqrt,min,max}=Math
const mix=(a,b,t)=>a+(b-a)*t
const vec=()=>new Vector3()
const quat=()=>new Quaternion()
const thighLength=.445,calfLength=.441,sole=.077
const reach=thighLength+calfLength-.002
// Everything below is in rider space. The gait supplies fixed world
// contacts, independent of camera motion, garment motion and body sway.
export function stridePose(root,pose,head,arms,legs,walking,drape){
 const frame=new Matrix4(),orientation=new Euler(),spine=quat(),local=quat()
 const thigh=quat(),knee=quat(),flat=quat(),roll=quat(),inverse=quat(),pivot=vec()
 const xAxis=vec(),up=vec(),normal=vec(),leg=vec(),pole=vec(),arm=vec(),temp=vec()
 const anchors=[0,1].map(()=>({hip:vec(),ankle:vec(),boot:quat(),offset:vec()}))
 let pelvis=.948
 function plant(a,foot,g,yaw){
   const dx=foot.x-g.x,dz=foot.z-g.z
   const x=dx*cos(yaw)+dz*sin(yaw),z=-dx*sin(yaw)+dz*cos(yaw)
   flat.setFromEuler(orientation.set(foot.pitch,yaw-foot.yaw,foot.roll,'YXZ'))
   roll.setFromAxisAngle(xAxis.set(1,0,0),foot.rollOff)
   a.boot.copy(flat).multiply(roll)
   // Rotate around the heel on contact, then the ball of the foot at
   // push-off. The supporting edge stays at its original world point.
   const pivot=foot.rollOff>0?.064:-.171
   a.ankle.set(x,foot.y-g.y,z)
     .add(temp.set(0,0,pivot).applyQuaternion(flat))
     .add(temp.set(0,sole,-pivot).applyQuaternion(a.boot))
 }
 function solve(a,b,weight,i){
   leg.subVectors(a.ankle,a.hip)
   const d=clamp(leg.length(),.174,thighLength+calfLength-.0001)
   leg.normalize()
   // A forward pole vector preserves the knee plane even while the heel
   // is tucked up behind the body. Never solve by scaling the shin.
   pole.set(.097*b.sign,0,-1)
   pole.addScaledVector(leg,-pole.dot(leg)).normalize()
   const l=(thighLength**2-calfLength**2+d*d)/(2*d)
   const height=sqrt(max(.00001,thighLength**2-l*l))
   arm.copy(leg).multiplyScalar(l).addScaledVector(pole,height)
   // Transmit the solved joints in coat space. A raised knee on a stair
   // can be much closer to the belt than a knee at the same stride phase
   // on a level path.
   drape.value[i].copy(arm).add(a.hip).sub(pivot).applyQuaternion(inverse).y+=1
   drape.value[i+2].copy(a.ankle).sub(pivot).applyQuaternion(inverse).y+=1
   up.copy(arm).normalize().negate()
   xAxis.crossVectors(leg,arm).normalize()
   normal.crossVectors(xAxis,up)
   frame.makeBasis(xAxis,up,normal)
   thigh.setFromRotationMatrix(frame)
   const bend=-Math.acos(clamp((d*d-thighLength**2-calfLength**2)/(2*thighLength*calfLength),-1,1))
   b.thigh.position.lerp(a.offset,weight)
   b.thigh.quaternion.slerp(local.copy(spine).invert().multiply(thigh),weight)
   b.knee.rotation.x=mix(b.knee.rotation.x,bend,weight)
   knee.setFromAxisAngle(xAxis.set(1,0,0),bend)
   b.foot.quaternion.slerp(local.copy(thigh).multiply(knee).invert().multiply(a.boot),weight)
 }
 return (g,t,dt)=>{
   const w=g?.weight||0
   walking.value.x=w
   if(!w){pelvis=.948;return}
   const z=g.walk,r=g.run*z,phase=PI*g.beat,beat=cos(phase),load=sin(phase)
   const yaw=-root.rotation.y
   const sway=-.028*z*sin(phase-.18)+.008*(1-z)*sin(t*1.26)
   const forward=-.014-.018*z-.109*r-.79*g.bow
   const twist=(.108*z+.033*r)*cos(phase-.23)-.082*g.turn
   const lean=(.038*z-.013*r)*sin(phase-.28)-.067*g.turn
   spine.setFromEuler(orientation.set(forward,twist,lean,'YXZ'))
   // Vertical travel comes from shifting the mass over the planted leg.
   // Limit the height against BOTH ankles to avoid extending a down-slope
   // leg through the ground or popping one knee straight at heel strike.
   const walkingHip=.917-.029*cos(phase*2-.24)
   const runningHip=.89-.044*cos(phase*2-1.38)
   // Transfer weight down before the leading heel reaches a lower
   // tread. Letting that heel pull the pelvis down on impact causes a jolt.
   const downhillHip=.85-.053*cos(phase*2+.86)
   const stride=mix(mix(walkingHip,runningHip,g.run),downhillHip,g.descent)
   let level=mix(.947+.0038*sin(t*1.81),stride,z)-g.bow
   let ceiling=1.1
   for(let i=0;i<2;i++){
     const a=anchors[i],sign=legs[i].sign
     plant(a,g.feet[i],g,yaw)
     a.offset.set(.081*sign,.977+.012*sign*z*load,sign*.055*z*beat)
     a.hip.copy(a.offset);a.hip.y-=1;a.hip.applyQuaternion(spine)
     a.hip.x+=sway;a.hip.y+=.023
     const dx=a.ankle.x-a.hip.x,dz=a.ankle.z-a.hip.z
     ceiling=min(ceiling,a.ankle.y-a.hip.y+sqrt(max(.29,reach*reach-dx*dx-dz*dz)))
   }
   level=min(level,ceiling)
   if(dt>0)pelvis+=clamp(level-pelvis,-2.5*dt,1.45*dt)*(1-Math.exp(-dt*59))
   pelvis=clamp(min(pelvis,ceiling+.002),.661,.975)
   pose.position.x=sway*w
   pose.position.y=mix(pose.position.y,pelvis+.023,w)
   pose.position.z*=1-w
   pose.quaternion.slerp(spine,w)
   head.rotation.x=mix(head.rotation.x,-.046-forward*.86+.009*z*cos(phase*2+.32)+.015*sin(t*1.43),w)
   head.rotation.y=mix(head.rotation.y,-twist*.81-.159*g.turn+.058*sin(t*.71)*(1-z),w)
   head.rotation.z=mix(head.rotation.z,-lean*.81,w)
   walking.value.set(w,z,r,phase)
   inverse.copy(spine).invert();pivot.set(sway,pelvis+.023,0)
   for(let i=0;i<2;i++){
     const a=arms[i],s=legs[i].sign
     const pendulum=s*cos(phase-.18)
     a.rotation.x=mix(a.rotation.x,-.207-.193*r+(.341*z+.253*r)*pendulum+.032*sin(2.01*t+s)*(1-z),w)
     a.rotation.y=mix(a.rotation.y,s*(.061+.087*z+.173*r),w)
     a.rotation.z=mix(a.rotation.z,s*(.185+.021*pendulum*z+.077*r+.021*sin(1.61*t+s)),w)
     anchors[i].hip.y+=pelvis
     solve(anchors[i],legs[i],w,i)
   }
 }
}
