import {Vector4} from 'three'
import {ease} from './world.js'

// Compact the snow or damp sand under the same planted boots that
// drive the gait. Store local directions alongside each impression so
// the tracks stay on the ground when either walker turns or takes off.
const capacity=20
export function footMarks(uniforms){
 const marks=Array.from({length:capacity},()=>new Vector4())
 const soles=Array.from({length:4},()=>new Vector4())
 const born=new Float64Array(capacity).fill(-100)
 const last=[0,0]
 uniforms.solePoints={value:soles}
 uniforms.footprints={value:marks}
 uniforms.tracks={value:0}
 let next=0,journey=-1
 function contact(g,id,t,frost){
   const arrived=g?.weight>.94&&soles[id*2].w<=.94
   for(let i=0;i<2;i++){
     const p=soles[id*2+i]
     if(!g?.weight){p.w=0;continue}
     const foot=g.feet[i],s=Math.sin(foot.yaw),c=Math.cos(foot.yaw)
     p.set(foot.x+.045*s,foot.y,foot.z-.045*c,g.weight)
     if(foot.stone||foot.free||foot.y>4&&foot.y<698&&!(frost>.13)||g.phase!=='walk')continue
     if(!arrived&&(g.steps===last[id]||g.stepSide!==foot.sign))continue
     marks[next].set(foot.x,foot.z,c,s)
     born[next]=t
     next=(next+1)%capacity
   }
   last[id]=g?.steps||0
 }
 return (t,state)=>{
   if(journey!==state?.transit){
     journey=state?.transit;born.fill(-100);next=0
     for(const p of soles)p.w=0
   }
   contact(state?.gait,0,t,state?.weather?.frost)
   contact(state?.escort?.active?state.escort.gait:null,1,t,state?.weather?.frost)
   let count=0
   for(let i=0;i<capacity;i++){
     const w=1-ease(8,14,t-born[i])
     if(!w){marks[i].z=marks[i].w=0;continue}
     count=i+1
     const p=marks[i],scale=w/Math.max(.00001,Math.hypot(p.z,p.w))
     p.z*=scale;p.w*=scale
   }
   uniforms.tracks.value=count
 }
}

export const trailsInSnow=/*glsl*/`
uniform vec4 footprints[${capacity}];
uniform int tracks;
float impression(vec2 p){
  float strength=0.;
  for(int i=0;i<${capacity};i++){
    if(i>=tracks)break;
    vec4 stamp=footprints[i];
    vec2 q=p-stamp.xy;
    if(dot(q,q)>.055)continue;
    float w=length(stamp.zw);
    if(w<.001)continue;
    vec2 dir=stamp.zw/w;
    vec2 uv=vec2(dot(q,dir),dot(q,vec2(dir.y,-dir.x)));
    vec2 heel=(uv+vec2(.0,.027))/vec2(.047,.052);
    vec2 toe=(uv-vec2(.0,.093))/vec2(.057,.092);
    float d=min(dot(toe,toe),dot(heel,heel));
    float sole=1.-smoothstep(.59,1.37,d);
    float border=smoothstep(.68,1.14,d)*(1.-smoothstep(1.19,2.26,d));
    float printDepth=(.76-.14*cos(uv.y*186.))*sole-.21*border;
    if(abs(printDepth*w)>abs(strength))strength=printDepth*w;
  }
  return strength;
}
`
