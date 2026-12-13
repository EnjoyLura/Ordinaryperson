// Real-time camera route. Movement goes through the same input, gait,
// contact and takeoff code as play. The two bridge angles and the two
// snow angles share a continuous walk across each camera cut.
import {ease} from '../src/world.js'
import {site,bearing} from '../src/crossing.js'

export const edits=[0,5.5,9.7,13.9,18.4,21.8,26.6,32.2,37]
export const boosts=[28.7,34.32]
export const scales=[1,1]
export const stills={0:'MeadowWalk',1:'StoneSteps',2:'BridgeWalk',3:'RidgeWalk',4:'SnowPrints',5:'Lakeside',6:'SpringFlight',7:'CloudReturn'}

export function gameplay(f,keys,joy){
 let index=-1,changed=false
 return (frame,fps)=>{
   const t=frame/fps
   let k=0
   while(k<edits.length-2&&t>=edits[k+1])k++
   const time=t-edits[k],u=time/(edits[k+1]-edits[k]),cut=k!==index
   const e=ease(0,1,u)
   const orbit=(yaw,pitch,d)=>{
     f.orbitX=yaw;f.orbitY=pitch-f.pitch
     f.zoom=d
     if(cut)f.distanceZoom=d
   }
   keys.clear()
   const go=(fast=false)=>{
     keys.add('KeyW')
     if(fast)keys.add('ShiftLeft')
   }
   const change=at=>{
     if(!changed&&time>=at){
       if(!f.land())throw Error('Invalid landing in take '+k)
       changed=true
     }
   }
   if(cut){
     index=k;changed=false
     f.shake=true;f.timeFlow=false;f.gold=false;f.spirit=100
     if(k!==2&&k!==4){
       f.clock=4+t
       f.hour=[14.17,14.73,0,9.31,0,15.34,14.17,17.46][k]
       f.light=k===5||k===7
       f.paired=k===3||k===6
       if(k===0)f.jump(-2,['',-350,1020,-4.46,2.581,-.13])
       if(k===1){
         f.look=bearing+Math.PI*.5
         f.stroll(-1,['',...site(-10.3,0)])
       }
       if(k===3||k===7)f.stroll(4)
       if(k===5)f.stroll(2)
       if(k===6)f.stroll(1)
     }
   }
   f.watch=true
   switch(k){
     case 0:
       change(.36)
       if(time>2.08)go()
       orbit(1.36-1.25*e,-.045-.082*e,1.062+.126*e)
       break
     case 1:
       go()
       orbit(1.139+.373*e,-.103+.086*e,.854+.101*e)
       break
     case 2:
       go(time>.67)
       orbit(.35-.59*e,-.167+.085*e,1.095+.184*e)
       break
     case 3:
       go()
       orbit(1.75+.714*e,-.082+.051*e,.928+.207*e)
       break
     case 4:
       if(time<1.72)go()
       orbit(.522-.512*e,-.799+.615*e,1.37+.196*e)
       break
     case 5:
       if(time<3.9)go(time>.59)
       orbit(-1.81+.91*e,-.049-.084*e,.916+.138*e)
       break
     case 6:
       if(time<.65)go()
       change(.93)
       if(t>=boosts[0])keys.add('ShiftLeft')
       orbit(-.39+.39*ease(.6,2.58,time),-.121-.061*e,1.226+.173*e)
       break
     case 7:
       change(.31)
       if(t>=boosts[1])keys.add('ShiftLeft')
       orbit(.44-.537*e,-.038-.158*e,1.26+.29*e)
       break
   }
   const dt=frame===0?0:1/fps
   f.step(dt,keys,joy)
   return {dt,cut}
 }
}
