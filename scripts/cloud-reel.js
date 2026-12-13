// Deterministic recording for the cloud and formation-flight reel. All
// movement, particles, cloth, vortices and exposure use the gameplay step.
// Only the orbit controls, time of day and recording rate are scripted.
import {clamp,ease} from '../src/world.js'
export const edits=[0,4.2,7.5,12.2,16.15,19.55,23.8,28.1,36.7,44.1,48]
export const boosts=[7.98,12.63,16.38,24.31,37.14]
export const scales=[.35,.429,.49,.798,1]
const takes=[
 [2,false,9.83],[1,true,14.17],[1,false,14.17],[2,false,14.17],[2,true,13.4],
 [0,false,15.86],['skim',true,14.17],['skim',true,13.25],['rise',true,9.78],[5,true,17.52]
]
export function gameplay(f,keys,joy){
 let index=-1
 return (frame,fps)=>{
   const t=frame/fps
   let k=0
   while(k<edits.length-2&&t>=edits[k+1])k++
   const cut=k!==index,time=t-edits[k],u=clamp(time/(edits[k+1]-edits[k])),e=ease(0,1,u)
   const orbit=(yaw,tilt,zoom)=>{
     f.orbitX=yaw;f.orbitY=tilt-f.pitch;f.zoom=zoom
     if(cut)f.distanceZoom=zoom
   }
   keys.clear()
   if(cut)index=k
   if(cut&&k!==7){
     const [entry,light,hour]=takes[k]
     f.timeFlow=false;f.hour=hour;f.light=light;f.gold=false
     f.paired=k!==5&&k!==6
     f.spirit=100;f.zoom=1.32
     if(typeof entry==='string')f.airway(entry)
     else f.jump(entry)
     f.clock=4+edits[k]
     if(k===3||k===4)f.pitch=-.158
     if(k===5)f.jump(-2,['',-75,503,118,.27,-.158])
     if(k===9)f.look=f.heading=-1.57
   }
   f.watch=true
   let rate=1
   const boost=i=>{rate=scales[i];if(t>=boosts[i])keys.add('ShiftLeft')}
   switch(k){
     case 0:
       f.light=time>=.81
       rate=.41
       orbit(1.23+.824*e,-.114+.168*e,.94-.317*e)
       break
     case 1:
       f.light=time<.69
       rate=.42
       orbit(2.53-.96*e,.039-.081*e,.623+.23*e)
       break
     case 2:
       boost(0)
       f.light=time>2.17
       orbit(-.079-.171*e,-.131+.048*e,1.28-.09*e)
       break
     case 3:
       boost(1)
       orbit(.085-.288*e,-.124-.041*e,1.39-.16*e)
       break
     case 4:
       boost(2)
       orbit(-.54-1.68*e,-.21-.107*e,1.31+.21*e)
       break
     case 5:
       rate=.81
       if(time<2.08)keys.add('KeyW')
       f.light=time>.73
       orbit(1.19+1.12*e,.014-.056*e,.82-.188*e)
       break
     case 6:
       boost(3)
       f.look=-.7854-.146*ease(.5,2.36,time)+.257*ease(2.37,4.3,time)
       orbit(.076-.107*e,-.104-.085*e,1.21+.65*e)
       break
     case 7:{
       // Continue the same path from the previous shot, climbing just
       // enough to look down the wake and watch its older end close.
       f.look=-.6744+.347*ease(0,1.93,time)
       if(time<2.51)keys.add('ShiftLeft')
       if(time>=1.99&&time<2.51)keys.add('Space')
       const roll=ease(.02,.62,u)
       orbit(2.69+.243*e,-.914+.347*roll,17.75-1.03*e)
       break
     }
     case 8:{
       const at=t-boosts[4]
       if(at>=0&&at<5.79){keys.add('Space');keys.add('ShiftLeft')}
       const tilt=ease(4.31,6.88,at)
       orbit(.046-.49*tilt,f.pitch-.76*tilt,1.385+.51*tilt)
       break
     }
     case 9:
       f.light=time<1.3
       rate=.64
       orbit(-.30+.304*e,-.102+.088*e,1.61-.551*e)
   }
   const dt=cut?0:rate/fps
   f.step(dt,keys,joy)
   return {dt,cut}
 }
}
