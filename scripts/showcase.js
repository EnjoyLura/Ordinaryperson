// Input-driven takes for the optional flight reel, separate from the
// original sixty-second route in src/direction.js. Clock changes use
// the same hour, sun path and lighting system as the in-game controls.
import {ease,clamp} from '../src/world.js'
export const edits=[0,3.9,7.35,10.75,13.45,17.45,20.35,24.95,29.3,32.56,36.55,41.25,44.64,48]
export const boosts=[14.16,17.85,20.78,25.51,33.75]
export const scales=[1,.244,.351,.412,1]
const takes=[
 [5,false,7.45], [0,false,9.85], [1,false,12.31], [1,true,13.57],
 [0,true,14.17], [0,true,14.17], [1,true,14.17], [2,true,14.17],
 [3,false,14.17], [5,true,15.6], [5,false,16.9], [6,false,19.52], [5,true,22.5]
]
export function gameplay(f,keys,joy){
 let shot=-1
 return function step(frame,fps){
   const t=frame/fps
   let k=0
   while(k<edits.length-2&&t>=edits[k+1])k++
   const time=t-edits[k],u=clamp(time/(edits[k+1]-edits[k]))
   const e=ease(0,1,u),cut=shot!==k
   keys.clear()
   if(cut){
     const [site,light,hour]=takes[k]
     f.photo=null;f.light=light;f.paired=false;f.gold=false
     f.timeFlow=false;f.hour=hour;f.zoom=1.32
     f.jump(site)
     if(k===0)f.look=f.heading=1.26
     if(k===1)f.jump(-1,['',-315,1901,-1.47,1.,-.158])
     if(k===2)f.p.y+=.57
     if(k===4)f.pitch=-.197
     if(k===5)f.pitch=-.164
     if(k===6)f.pitch=-.064
     if(k===7)f.pitch=-.158
     if(k===8)f.pitch=-.274
     if(k===10)f.look=f.heading=-1.588
     if(k===11)f.pitch=-.153
     f.clock+=.2
     f.step(0,keys,joy)
     shot=k
   }
   f.watch=true
   let rate=1
   const orbit=(x,y,zoom)=>{f.orbitX=x;f.orbitY=y-f.pitch;f.zoom=zoom}
   switch(k){
     case 0:
       orbit(.27-.36*e,-.176+.327*e,1.56-.55*e)
       break
     case 1:
       rate=.43
       if(time>.7)keys.add('KeyW')
       orbit(-.27+.46*e,-1.43+1.146*ease(.15,1,u),1.12+.2*e)
       break
     case 2:
       f.light=time>=.52
       orbit(1.23+1.64*e,.018+.034*e,.76-.213*e)
       break
     case 3:
       if(cut){
         f.photo={yaw:f.look,pitch:0,dist:5,fov:44,hide:false}
         f.portrait()
       }
       f.photo.yaw=f.photo.wide.yaw+Math.PI-.849+.751*e
       f.photo.pitch=-.051+.068*e
       f.photo.fov=27.9-5.12*e
       break
     case 4:
       if(time>.09)keys.add('KeyW')
       if(t>=boosts[0])keys.add('ShiftLeft')
       orbit(.31*(1.-ease(.04,1.,time))-.21*ease(1.6,4.1,time),-.157-.092*e,1.01+.344*e)
       break
     case 5:
       rate=scales[1]
       if(t>=boosts[1])keys.add('ShiftLeft')
       orbit(-1.39+.43*e,-.112-.045*e,.904+.296*e)
       break
     case 6:
       rate=scales[2]
       if(t>=boosts[2])keys.add('ShiftLeft')
       orbit(-.042-.337*e,-.058+.02*e,1.054+.218*e)
       break
     case 7:
       rate=scales[3]
       if(t>=boosts[3])keys.add('ShiftLeft')
       orbit(-.22-1.63*ease(.12,1.,u),-.195-.163*e,1.301-.281*e)
       break
     case 8:
       keys.add('KeyW')
       orbit(-.183+.375*e,-.249+.07*e,.91+.27*e)
       break
     case 9:
       orbit(-.613+.75*e,-.141-.105*e,.818+.45*e)
       if(time>.41)keys.add('KeyW')
       if(t>=boosts[4])keys.add('ShiftLeft')
       break
     case 10:
       f.hour=16.9+2.62*(.48*u+.52*e)
       orbit(.19-.31*e,-.033-.131*e,1.319-.171*e)
       break
     case 11:
       keys.add('KeyW')
       orbit(.29-.387*e,-.072-.054*e,1.298-.307*e)
       break
     case 12:
       orbit(.22-.331*e,-.093+.382*e,.911+.58*e)
       break
   }
   const dt=cut?0:rate/fps
   f.step(dt,keys,joy)
   return {dt,cut}
 }
}
