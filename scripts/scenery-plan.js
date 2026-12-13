// 《一日山河》 — the clock runs from first light to the star field.
// Position tuples are world XYZ. A shot has its own simulation epoch so a
// retake can start from cold without needing to play the preceding shots.
import {site,bearing} from '../src/crossing.js'

export const fps=60
const {sin,cos}=Math
const creek=(u,v,h)=>{
 const [x,z]=site(u,v)
 return [x,h,z]
}
const lens=(eye,yaw,pitch,fov,roll=0)=>({eye,yaw,pitch,fov,roll})
function towards(eye,point,fov,roll){
 const [x,y,z]=point.map((v,i)=>v-eye[i])
 return lens(eye,Math.atan2(x,-z),Math.atan2(y,Math.hypot(x,z)),fov,roll)
}
function onCourse(origin,yaw,ahead,right,above){
 return [origin[0]+sin(yaw)*ahead+cos(yaw)*right,origin[1]+above,
         origin[2]-cos(yaw)*ahead+sin(yaw)*right]
}

// Cut on the 75 BPM score. The last cadence has extra space for its decay.
const takes=[
 [0,'晓光',6.14,14,({m})=>({
   ...lens([1470+376*m,1770+186*m,-2600-93*m],1.245+.153*m,-.175+.153*m,51-4*m),
   hour:6.02+.738*m
 })],
 [6.4,'照花原',7.41,27,({m})=>
   lens([-350+1.87*m,19.44+3.13*m*m,1020+5.82*m],-2.651+.296*m,.079-.119*m,47)],
 [9.6,'桃溪晓渡',9.23,48,({m})=>
   towards(creek(1+12*m,71-26*m,1.24+6.83*m),creek(4.5+3*m,0,6.7),40.5+3*m)],
 [14.4,'鹤影',10.22,8,({t,m})=>{
   const a=1.17+t*15/212
   const lead=[-18+246*cos(a),29,310+178*sin(a)]
   const yaw=Math.atan2(-246*sin(a),-178*cos(a))
   return towards(onCourse(lead,yaw,-51.3+.6*m,1+5*m,11.4-7.86*m),onCourse(lead,yaw,-10.8,1.25+.8*m,.05),42.8,-.018)
 }],
 [19.2,'烟萝涧',13.56,28,({m})=>
   towards([109+57*m,40+99*m,-1540-63*m],[265,54+42*m,-1655],46)],
 [24,'归云川',13.18,23,({m})=>
   lens([-148+258*m,505-197*m,2430-451*m],.326-.44*m,-.899+.514*m,55,.029-.066*m)],
 [28.8,'一剑掠水',14.16,12,({s,m})=>{
   const yaw=-.384,speed=63
   const p=onCourse([158,1.55,452],yaw,s*speed,0,.137*sin(s*1.43)+3.8*m**4)
   const eye=onCourse(p,yaw,-12.6-14*m,-3.3+7.9*m,2.5+4.25*m*m)
   return {...towards(eye,onCourse(p,yaw,3+m*7,1.5-m*2.4,2.32+m*1.76),48,-.021+.031*m),
     riders:[{p,yaw,speed,bank:.057-.098*m}]}
 }],
 [33.6,'千林',14.84,66,({m})=>
   lens([-280+90*m,84-20*m,-912-180*m],.853-.305*m,-.347+.183*m,50,.027-.046*m)],
 [38.4,'万仞雪',15.86,12,({m})=>
   lens([-3405-115*m,1682+64*m,-2332-133*m],-.62+.464*m,-.37+.311*m,53,-.026+.037*m)],
 [41.6,'天外天',16.96,18,({s,m})=>{
   const yaw=-1.358,speed=69
   const p=onCourse([1512,1715,-2561],yaw,s*speed,0,s*2.22)
   const mate=onCourse(p,yaw,6+2.1*m,7.2+1.9*m,1.59+.5*sin(s))
   const eye=onCourse(p,yaw,-16.5-11*m,4.5-7.1*m,3.8+3.5*m)
   return {hour:16.96+.313*m,...towards(eye,onCourse(p,yaw,5,3.45,3.16+.54*m),50,.015-.024*m),
     riders:[{p,yaw,speed,bank:-.055},{p:mate,yaw,speed,bank:.04}]}
 }],
 [46.4,'晚霞',17.29,42,({m})=>({
   ...lens([160-69*m,5.1+8.6*m,388-47*m],-1.813+.214*m,.079-.052*m,48),
   hour:17.26+1.36*m
 })],
 [51.2,'桃溪灯火',19.94,52,({m})=>
   lens(creek(11.4-9.4*m,21.1+26*m,8.4-6.3*m),bearing+.351-.166*m,.197-.057*m,43.7)],
 [55.2,'星汉',22.5,18.02,({m})=>
   lens([1473-156*m,1845+83*m,-2551-125*m],-.694+.219*m,.026+.347*m,62)]
]

export const shots=takes.map(([start,name,hour,epoch,compose],index)=>{
 const duration=(takes[index+1]?.[0]??60)-start,frames=Math.round(duration*fps)
 return {index,name,start,frames,at(frame){
   const s=frame/fps,u=s/duration,t=epoch+s
   // Preserve travel through a cut, with a soft ease at either side.
   const m=u+.32*u*(1-u)*(2*u-1)
   return {hour,t,riders:[],...compose({m,u,t,s})}
 }}
})
