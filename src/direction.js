import * as T from 'three'
import {clamp,ease} from './world.js'

// Edits within the supplied 08:04 – 09:04 passage, at source frame precision.
// Several moves (including the turn from face to profile) are unbroken takes.
export const cuts=[0,187,324,513,598,719,831,862,1082,1163,1412,1572,1625,1800].map(n=>n/30)
export const booms=[24.62,30.68]
const mix=(a,b,t)=>a+(b-a)*t
const V=()=>new T.Vector3()

function sequence(t){
 let n=0
 while(n<cuts.length-2&&cuts[n+1]<=t+.000001)n++
 return n
}

export function formation(f,other,side,front){
 const t=f.film,k=sequence(t),u=ease(cuts[k],cuts[k+1],t)
 let x=2.7+.36*Math.cos(t),y=.16+.34*Math.sin(t*1.13),z=-1.8-1.1*Math.cos(t*.74)
 switch(k){
   case 0:x=1.55+u*3.8;y=.12-.8*u;z=-.9-2.1*u;break
   case 1:x=4.23+.55*u;y=-.513-.36*u;z=-1.87-1.74*u;break
   case 2:x=2.78+2*u;y=-.8;z=-3-1.4*u;break
   case 3:x=2.32;y=-.135;z=-3.49;break
   case 4:x=1.8;y=-1.49;z=-5.44;break
   case 5:x=2.+1.7*u;y=.13-.63*u;z=-1.-.2*u;break
   case 6:x=3.48;y=-.26;z=-1.28;break
   case 7:x=2.3+7*u;y=-1.-3.8*u;z=-2.-7.3*u;break
   case 8:x=3.11;y=-2.8;z=-10.;break
   case 9:x=1.03;y=-.35-.53*u;z=-1.99-.66*u;break
   case 10:x=3.4+u*1.2;y=-.56-u;z=-3.6-u*6.3;break
   case 11:x=2.17-.08*u;y=-.19-u*.09;z=-1.22;break
   case 12:x=1.75+u*.17;y=-.61-.42*u;z=-2.49-1.84*u;break
 }
 other.copy(f.p).addScaledVector(side,x).addScaledVector(front,z*Math.cos(f.glide))
 other.y+=y+z*Math.sin(f.glide)
}

// Place the lens in the local flight frame. The focal reference may belong to
// either flyer. This also keeps a very tight shot steady during a bank.
export function makeLens(hero,friend,camera,eye,target,side,front){
 const up=V(),axis=V(),a=V(),b=V(),tmp=V(),aim=V(),zero=V().set(0,0,-1)
 const skew=new T.Quaternion()
 function faceOf(avatar,out){
   if(avatar.portraitCenter)return avatar.portraitCenter(out)
   return avatar.root.localToWorld(out.set(0,1.1,-.72))
 }
 return function lens(f){
   const t=f.film,p=f.p,k=sequence(t),s=t-cuts[k],v=clamp(s/(cuts[k+1]-cuts[k])),u=v*v*(3-2*v)
   axis.copy(front).multiplyScalar(Math.cos(f.glide));axis.y=Math.sin(f.glide)
   up.crossVectors(side,axis)
   faceOf(hero,a);faceOf(friend,b)
   let x=0,y=0,roll=0,angle=42,soft=0,impact=0
   const orbit=(center,h,z,d,dx=0,dy=0)=>{
     eye.copy(center).addScaledVector(side,h).addScaledVector(up,z).addScaledVector(axis,d)
     target.copy(center)
     x=dx;y=dy
   }
   const glide=(h,z,d,dx=0,dy=0)=>{
     tmp.copy(p);tmp.y+=1
     orbit(tmp,h,z,d,dx,dy)
   }
   switch(k){
     case 0:{
       // Start on the river. Fly in from below frame, then recede in tandem.
       const enter=ease(.04,1.956,s),pull=ease(1.3,6.62,s)
       glide(1.41+2.8*pull,1.16+5.3*(1-enter)+7.1*pull,-2.57-33*pull,
          -.24+.39*pull,-2.8*(1-enter)+.26*enter-.32*pull)
       angle=51+5*enter-12*pull;roll=.029-.111*pull
       break
     }
     case 1:
       orbit(b,1.01+.08*u,-.049-.04*u,.027-.396*ease(2.545,4.63,s),-.28-.076*u,-.09+.034*u)
       roll=-.034+.062*u;angle=25.8;soft=.51;break
     case 2:
       glide(.74-5.9*u,2.319+7.92*u,-5.964-54*u,-.24+.13*u,.43-.42*u)
       angle=47-6*u;roll=-.381+.221*u;break
     case 3:{
       const pass=ease(.22,1.2,s),second=ease(1.47,2.77,s)
       tmp.lerpVectors(a,b,pass)
       // The first rider passes the lens as focus settles on the second.
       orbit(tmp,-.195+.125*pass,.09-.11*pass-.24*second,1.12+1.98*pass-2.36*second,
          .46-.59*pass-.26*second,-.04+.18*pass+1.24*second)
       angle=28+6*pass;roll=.134-.26*u;soft=.78-.3*pass;break
     }
     case 4:{
       // Boat-height lateral tracking across the mirror lake.
       eye.set(232-v*1,1.27+.14*u,542-228*v)
       target.copy(p);x=-.565+1.736*v;y=.416+.076*u
       angle=23.1;break
     }
     case 5:{
       const enter=ease(.05,1.55,s)
       glide(.52+u*2.26,1.41+.44*enter+1.7*u,-2.21-2.11*enter-5.88*u,
         -.32+.113*u,-.88*(1-enter)+.21*enter+.59*Math.sin(enter*3.14))
       angle=54+3.4*Math.sin(u*Math.PI);roll=-.12+.22*u;impact=.72;break
     }
     case 6:
       orbit(b,-.975,-.058,.27+.07*u,.213,-.21+.1*u)
       angle=26;roll=-.038;soft=.72;break
     case 7:{
       const pull=ease(1.25,7.79,s),rise=ease(.6,3.9,s)
       glide(3.4-15*pull,6.45-5.33*rise+19*pull,-9.-101*pull,
         -.23+.21*rise,-.024+.23*rise-.2*pull)
       angle=52-12*pull;roll=.29-.38*u;impact=.86;break
     }
     case 8:
       glide(113+31*u,49+18*u,-39+24*u,-.89+1.78*v,-.74+1.21*v)
       angle=31;roll=.096;break
     case 9:{
       const track=ease(0,2.17,s),swing=ease(.17,2.71,s),pull=ease(.3,4.67,s)
       const yaw=-.42+2.22*swing+.17*Math.sin(u*6.28)
       const r=.91+2.55*track+2.52*pull
       orbit(a,Math.sin(yaw)*r,.017+.21*track-.31*u,Math.cos(yaw)*r,
         -.06+.49*track-.21*u,.064+.25*track+.076*u)
       angle=27.5+11.6*track;roll=.17-.27*track+.095*u;soft=.77-.57*track-.2*pull;break
     }
     case 10:
       glide(6.51-3.29*u,-1.43+.62*u,-2.04+2.28*u,.35-.2*u,.24-.18*u)
       angle=36-4.4*u;roll=.166-.11*u;break
     case 11:
       orbit(a,-.336+.033*u,-.026-.017*u,.692-.041*u,.307+.07*u,.053-.121*u)
       angle=27.3;roll=-.134+.079*u;soft=.8;break
     case 12:
       glide(-.61+15.4*u,-2.08+7.31*ease(.47,5.59,s),4.7+8.7*u-9.51*ease(1.64,6.1,s),.20-.194*u,.106+.11*u)
       angle=45+4*u;roll=.015-.152*u;break
   }
   const aspect=camera.aspect
   const tan=Math.tan(angle*Math.PI/360)
   const half=Math.min(1.14,tan*Math.max(1,2.238/aspect))
   // Layout in the same 2.238:1 safe area as the in-game letterbox.
   aim.set(x*Math.min(2.238*tan,half*aspect),y*tan,-1).normalize()
   skew.setFromUnitVectors(aim,zero)
   f.focusDistance=eye.distanceTo(target)
   f.aperture=soft
   f.impact=impact
   f.shot=k
   return [Math.atan(half)*360/Math.PI,roll,skew]
 }
}
