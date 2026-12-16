// 《一剑乘风》. The timeline runs at 80 BPM, with 45 output frames per beat.
// All movement uses the player's controller. Cameras are free to orbit while
// the player flies, so the tall edition can compose both riders in depth.
import {ease,clamp} from '../src/world.js'
import {site,bearing} from '../src/crossing.js'

const {sin,cos,atan2}=Math
const takes=[
 [0,  '拂花',{entry:1,hour:13.86,epoch:7,rate:.68,samples:10}],
 [3,  '逐浪',{entry:2,hour:13.63,paired:true,epoch:18,rate:.67,warm:1.24,samples:10}],
 [5.25,'双星',{entry:[25,597,124,-.47,-.158],paired:true,hour:14.32,epoch:13,rate:.88}],
 [9,  '过桥',{entry:[...site(0,36),2.47,bearing,-.158],hour:15.59,epoch:18,weather:2,rate:1,samples:8}],
 [12, '霁色',{entry:[93,406,4.7,1.792,-.139],hour:16.57,epoch:33,weather:2,rate:1,warm:1.94}],
 [16.5,'鹤行',{entry:['flock'],hour:16.26,epoch:8,rate:.8}],
 [19.5,'千里',{entry:[-90,2440,340,.10,-.42],light:true,hour:16.23,epoch:25,rate:1}],
 [24, '灯火',{entry:['bridge'],hour:19.98,epoch:13,rate:.72,gain:1.135}],
 [27, '霜林',{entry:[-357,1024,37,2.581,-.158],hour:9.42,epoch:31,weather:3,rate:.91}],
 [30, '飞瀑',{entry:[146,-1503,74,.563,-.12],hour:10.69,epoch:41,weather:3,rate:.98}],
 [34.5,'破晓',{entry:'rise',hour:8.27,epoch:32,light:true,paired:true,rate:1,warm:4.129}],
 [39, '分云',{entry:'skim',light:true,hour:15.7,epoch:38,rate:1,warm:.89}],
 [46.5,'万仞',{entry:[-3386,-2267,1694,-.526,-.202],hour:16.86,epoch:20,rate:1}],
 [51, '天涯',{entry:[1551,-2497,1712,-1.494,-.158],hour:17.29,epoch:19,paired:true,rate:1}]
]
export const shots=takes.map(([start,name,params],index)=>({
 start,name,index,frames:Math.round(((takes[index+1]?.[0]??60)-start)*60),
 samples:6,warm:.85,...params
}))

function flock(t){
 const a=1.17+t*15/212, yaw=atan2(-246*sin(a),-178*cos(a))
 return [-18+246*cos(a)-sin(yaw)*16+cos(yaw)*2.91,310+178*sin(a)+cos(yaw)*16+sin(yaw)*2.91,30.78,yaw,-.158]
}

export function place(shot,f){
 f.timeFlow=f.shake=f.gold=false
 f.light=!!shot.light;f.paired=!!shot.paired
 f.clock=shot.epoch-shot.warm*shot.rate;f.hour=shot.hour;f.spirit=100
 f.weather.restore(shot.weather||0)
 const entry=shot.entry
 if(typeof entry==='string')f.airway(entry)
 else if(Array.isArray(entry)){
   const point=entry[0]==='bridge'?[...site(0,73),2.47,bearing,-.158]:
      entry[0]==='flock'?flock(f.clock):entry
   f.jump(-2,['',...point])
 }else{
   f.jump(entry);f.pitch=-.158
 }
 if(shot.name==='霁色')f.weather.choose(0)
 f.watch=true
 return f.look
}

// Distances and camera heights are in world metres. A view is always
// relative to the actual position and heading at the end of the physics step.
export function direct(shot,s,initial,f,keys,joy,tall){
 keys.clear();joy.x=joy.y=0
 const u=clamp(s/shot.rate*60/shot.frames),e=ease(0,1,u)
 const forward=()=>keys.add('KeyW'),dash=()=>keys.add('ShiftLeft')
 const view=(orbit,pitch,distance,fov=49,height=1.53,side=0,roll=0)=>
   ({orbit,pitch,distance,fov:tall?fov+9:fov,height,side,roll})
 switch(shot.name){
   case '拂花':{
     forward()
     if(s>=.095)dash()
     f.look=initial+.075*ease(.38,1.72,s)
     const pan=ease(-.71,1.62,s),kick=ease(.04,.53,s)
     return view(.14-.313*pan,-.125+.057*kick,5.06+3.365*kick,47+12*kick,
       1.37,.09-.188*pan,-.014+.027*pan)
   }
   case '逐浪':{
     forward()
     dash()
     return view(.13-.42*e,-.094-.142*e,(tall?11.27:7.7)+1.35*e,56,1.74,tall?1.92:1.37,.018-.057*e)
   }
   case '双星':{
     dash()
     f.look=initial+.54*ease(-.28,2.77,s)
     f.pitch=-.17+.31*ease(.34,2.95,s)
     return view(-.4+.73*e,-.573+.565*e,14.9-(tall?4.82:5.98)*e,53+4*u,2.04,tall?1.99:1.42,.075-.115*e)
   }
   case '过桥':{
     forward()
     return view(.046-.09*e,.089-.174*e,7.33+1.62*e,53+8*e,1.32)
   }
   case '霁色':{
     forward()
     f.pitch=-.144+.082*e
     return view(.36-.408*ease(0,.84,u),-.062+.244*e,6.86+4.84*e,50+14*e,1.58+.72*e,0,.018-.039*e)
   }
   case '鹤行':{
     joy.y=.68
     f.look=flock(f.clock)[3]
     return view(-.237+.303*e,-.352+.32*e,8.75-3.22*e,47,1.54,-.49)
   }
   case '千里':{
     dash()
     f.hour=16.23+2.51*ease(.012,1.035,u)
     f.pitch=-.67+.58*ease(.01,4.37,s)
     f.look=initial-.41*ease(-.34,3.73,s)
     return view(.38-.69*e,-1.25+1.114*e,20.42-11.7*e,58,1.95,0,.123-.192*e)
   }
   case '灯火':{
     forward()
     f.look=initial-.038
     return view(.093+.163*e,.168-.037*e,7.33+1.15*e,46,1.38)
   }
   case '霜林':{
     forward()
     f.look=initial+.324*e
     f.pitch=-.2+.213*e
     return view(.433-.65*e,-.497+.481*e,10.62-3.14*e,51,1.53,.14,.042-.062*e)
   }
   case '飞瀑':{
     forward()
     f.pitch=-.114+.889*ease(.77,4.04,s)
     f.look=initial+.131*ease(-.28,3.2,s)
     return view(.289-.319*e,-.273+.992*e,10.28-3.58*e,50+7*e,1.57)
   }
   case '破晓':{
     keys.add('Space');dash()
     const reveal=ease(1.86,4.65,s)
     return view(.09-.323*reveal,f.pitch+.118-.663*reveal,(tall?13.1:9.2)+2.25*reveal,54,1.6,tall?2.22:1.27)
   }
   case '分云':{
     // One held glide. Rise with the vortex, then pull the lens back far
     // enough to see the wake open behind the rider and slowly settle.
     forward();dash()
     f.look=initial-.137*ease(.32,2.26,s)+.264*ease(2.38,4.37,s)+.481*ease(4.53,7.85,s)
     const up=ease(4.79,6.79,s)
     f.pitch=-.158+.894*up
     const wide=ease(1.69,4.78,s),lift=ease(5.07,7.94,s)
     f.hour=15.7+.897*ease(4.08,7.61,s)
     return view(.11-.598*wide+.631*lift,-.102-.935*wide+.846*lift,
       8.72+(tall?76:92)*wide-(tall?59:75)*lift,59-5*wide,1.65,0,.028-.064*wide+.057*lift)
   }
   case '万仞':{
     forward()
     f.look=initial+.49*e
     f.pitch=-.208+.351*e
     return view(-.39+.601*e,-.417+.363*e,17.87-9.33*e,51,1.83,.075,.058-.092*e)
   }
   case '天涯':{
     forward()
     // The flight continues through the cadence. Distance and dusk do
     // the work of the ending while both swords keep their forward speed.
     const broad=ease(.23,1.045,u)
     f.hour=17.297+.904*ease(-.02,1.051,u)
     f.look=initial-.21*ease(.09,.952,u)
     const orbit=.284-(tall ? .464 : .57)*ease(-.151,.695,u)+.199*broad
     const arm=(tall?12.76:9.2)-1.78*ease(0,.29,u)+(tall?23.12:28.4)*broad
     return view(orbit,-.132+.165*e-.037*broad,arm,46+6*broad,1.76+1.53*broad,tall?1.849:1.72,.015-.026*e)
   }
 }
}

// Let the music resolve over a moving image before the short fade to black.
export function exposure(shot,frame){
 const time=shot.start+frame/60
 return (shot.gain??1)*(1-ease(58.07,59.982,time))
}
