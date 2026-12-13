import {Vector3,Vector4} from 'three'
import {clamp,ease} from './world.js'
import {seed} from './flora-shapes.js'

// The water and flower impulses, spray, petals and plant deflection all
// sample the same trajectory. Sample by distance, not once per video frame.
export const pressureWave=/*glsl*/`
uniform vec4 surgeOrigin,escortOrigin;
vec3 pulseAt(vec3 point,vec4 source){
  float t=source.w;
  if(t<.0||t>1.27)return vec3(0.);
  vec3 offset=point-source.xyz;
  float range=length(offset.xz);
  float edge=range-(.78+30.*t-8.*t*t);
  float ripple=(exp(-edge*edge/(.886+4.*t))+.33*exp(-pow(abs(edge+2.)/(.67+t),2.)));
  float power=ripple*(1.-smoothstep(.016,1.21,t))*(1.-smoothstep(2.3,11.2,abs(offset.y)));
  return vec3(offset.xz/max(.117,range)*power,power);
}
vec3 surge(vec3 point){
  vec3 a=pulseAt(point,surgeOrigin);
  vec3 b=pulseAt(point,escortOrigin);
  return vec3((a.xy+b.xy)/max(1.,a.z+b.z),max(a.z,b.z));
}
`

// Use both swept centrelines. Stems between the two paths are pulled
// in opposing directions and stay low until the second gust has passed.
export const plantWind=/*glsl*/`
uniform vec4 uWake[7],escortWake[7];
uniform float escortGust;
uniform sampler2D meadowBend;
uniform vec4 meadowArea;
vec4 stemContact(vec2 root){
  if(meadowArea.w<=0.)return vec4(0.);
  vec2 gap=abs(root-meadowArea.xy);
  float edge=max(gap.x,gap.y);
  if(edge>=meadowArea.w)return vec4(0.);
  vec4 bend=textureLod(meadowBend,root*meadowArea.z,0.);
  return bend*(1.-smoothstep(meadowArea.w-1.2,meadowArea.w,edge));
}
vec3 gustPath(vec3 p,vec4 path[7],int steps){
  vec3 pull=vec3(0.);
  for(int i=0;i<6;i++){
    if(i>=steps)break;
    vec4 a=path[i],b=path[i+1];
    vec3 d=b.xyz-a.xyz;
    float u=clamp(dot(d,p-a.xyz)/max(.0001,dot(d,d)),.0,1.);
    vec4 anchor=mix(a,b,u);
    vec3 gap=p-anchor.xyz;
    float width=length(gap.xz);
    float g=(1.-smoothstep(.33,3.66+3.58*anchor.w,width))*anchor.w;
    g*=(1.-smoothstep(1.91,11.3,abs(gap.y)))*(1.-smoothstep(1.,float(steps),float(i)+u));
    if(g>pull.z)pull=vec3(gap.xz*g/max(.31,width),g);
  }
  return pull;
}
vec3 partGrass(vec3 p,int steps){
  vec3 a=gustPath(p,uWake,steps);
  if(escortGust>.0){
    vec3 b=gustPath(p,escortWake,steps);
    a=vec3((a.xy+b.xy)/max(1.,a.z+b.z),max(a.z,b.z));
  }
  return a;
}
`

export function proximity(world,x,y,z,speed,boost){
 const bed=world.height(x,z)
 const depth=Math.max(0,-bed)
 const density=world.flower(x,z)
 const above=y-Math.max(0,bed)
 const wind=ease(6,68,speed)*(.65+boost*.35)
 const force=wind*(1-ease(2.31+1.48*boost,7.16+6.12*boost,above))
 const wet=ease(.028,.81,depth)
 const petal=ease(.32,1.39,bed)*ease(.024,.43,density)
 return {bed,above,force,wet,petal}
}

export function passage(world,spawn,seedValue=920156){
 const history=Array.from({length:7},()=>new Vector4(0,-100,0,0))
 const impulse=new Vector4(0,-100,0,-1)
 const previous=new Vector3(),sample=new Vector3(),dir=new Vector3()
 const random=seed(seedValue)
 let latest=-1,record=-1,started=-10,launch=-1,transit=-1
 const fraction=[0,0]
 const cadence=1/16
 function place(q,speed,boost,t,length,radial=false){
   const {bed,force,wet,petal,above}=proximity(world,q.x,q.y,q.z,speed,boost)
   if(force<.003||above<-.1)return
   const water=wet>.025
   if(!water&&bed<.36)return
   const kind=+water
   const rate=water?wet*(22.73+25.61*boost):petal*(12.65+12.62*boost)+.867
   fraction[kind]+=length*force*rate
   const count=Math.floor(fraction[kind])
   fraction[kind]-=count
   const tone=world.flowerHue(q.x,q.z)
   const light=world.shade(q.x,q.z)
   for(let i=0;i<count;i++){
     const side=random()<.5?1:-1
     const offset=side*(.115+random()**1.36*(radial?5.48:water?1.67:2.44))
     let dx=dir.x,dz=dir.z
     if(radial){
       const az=random()*Math.PI*2
       dx=Math.cos(az);dz=Math.sin(az)
     }
     const base=radial?.63+random()*3.12:random()-.5
     const x=q.x+dx*base-dz*offset,z=q.z+dz*base+dx*offset
     const h=world.height(x,z)
     if(water?h>-.04:h<.19)continue
     const y=water?.047+random()*.14:h+.18+random()*.394
     const foliage=petal<.058||random()>.73+.263*petal
     const lift=clamp(q.y-y,.0,5.4)
     spawn(water,x,y,z,t,dx,dz,radial?29:speed,force,side,random(),radial?-1:lift,foliage?-1:tone,light)
   }
 }
 function advance(t,p,vel,boost,state){
   const dt=t-latest
   const distance=previous.distanceTo(p)
   const id=state?.transit??0
   const fresh=id!==transit||dt<0||dt>.195||!isFinite(distance)||distance>4.3+dt*367.
   const speed=state?.gait?.weight?0:Math.hypot(vel.x,vel.z)
   const w=ease(1.3,41,speed)*(.67+.33*boost)
   if(fresh){
     previous.copy(p);transit=id
     for(const v of history)v.set(p.x,p.y,p.z,0)
     impulse.set(0,-100,0,-1)
     started=-10;launch=state?.launches??0;record=t
     fraction.fill(0)
   }else if(dt>0){
     dir.set(p.x-previous.x,0,p.z-previous.z).normalize()
     if(dir.lengthSq()<.01)dir.set(1,0,0)
     if(state&&state.launches!==launch&&state.burst<.18){
       started=t-state.burst;launch=state.launches
       const center=state.launchPoint
       impulse.set(center.x,center.y,center.z,t-started)
       place(center,107,1,started,14.6,true)
     }
     const samples=Math.ceil(distance/.81)
     if(speed>6)for(let i=0;i<samples;i++){
       const f=(i+.5)/samples
       sample.lerpVectors(previous,p,f)
       place(sample,speed,boost,latest+f*dt,distance/samples)
     }
     while(t-record>=cadence){
       record+=cadence
       for(let i=history.length-1;i>=2;i--)history[i].copy(history[i-1])
       const a=clamp((record-latest)/dt)
       sample.lerpVectors(previous,p,a)
       history[1].set(sample.x,sample.y,sample.z,history[0].w+(w-history[0].w)*a)
     }
   }
   impulse.w=t-started
   history[0].set(p.x,p.y,p.z,w)
   latest=t
   previous.copy(p)
   return fresh
 }
 return {advance,path:history,surge:impulse}
}
