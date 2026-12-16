import * as T from 'three'
import {seed} from './flora-shapes.js'
import {shelter,lakeSpray} from './rain.js'
import {pressureWave} from './aerodynamics.js'

// Wrap a fixed population of drops about the eye in world space. Looking
// around reveals a different part of the shower. Depth testing lets the
// terrain, trees and either rider pass in front of the same particles.
const vertexShader=/*glsl*/`
${shelter}
${pressureWave}
attribute vec4 scatter;
uniform float intensity,flakes,tick,viewportHeight;
uniform vec3 velocity,escortSpeed,leader,wing;
varying vec2 stroke;
varying float alpha,kind;
// Curl falling particles around each rider's slipstream. The field
// opens at the shoulder, reaches full width behind the sword, then fades.
vec3 eddy(vec3 p,vec3 rider,vec3 v){
  float speed=length(v);
  if(speed<8.)return vec3(0.);
  vec3 axis=v/speed;
  vec3 gap=p-rider;
  float aft=-dot(axis,gap);
  vec3 radial=gap+aft*axis;
  float r=length(radial);
  float force=smoothstep(8.,76.,speed)*smoothstep(-2.4,1.91,aft);
  force*=(1.-smoothstep(5.75,17.,aft))*(1.-smoothstep(1.,4.8,r));
  float roll=.64*sin(aft*.51+tick*4.73);
  return (radial+cross(axis,radial)*roll)*force*(.95+flakes*.78)/max(.34,r);
}
void main(){
  float id=scatter.w,phase=id*876.16;
  vec3 volume=vec3(48.);
  vec3 wind=mix(vec3(2.45+.91*id,-14.-9.4*id,.81),vec3(.74+.42*id,-.81-1.55*id,.31),flakes);
  vec3 p=scatter.xyz*volume+tick*wind;
  float drift=sin(tick*(.93+.74*id)+phase);
  p.xz+=vec2(drift,cos(tick*1.39+phase))*(.093+.53*flakes);
  float wave=.83*tick+.44*p.y;
  vec2 lean=vec2(.84,.39)*(.11+.89*flakes);
  p.xz+=lean*sin(wave);
  wind.xz+=lean*cos(wave)*(.83+.44*wind.y);
  vec3 offset=mod(p-cameraPosition+volume*.5,volume)-volume*.5;
  vec3 site=offset+cameraPosition;
  vec3 air=eddy(site,leader,velocity)+eddy(site,wing,escortSpeed);
  if(surgeOrigin.w<1.27||escortOrigin.w<1.27){
    vec3 pulse=surge(site);
    air+=vec3(pulse.x,.38*pulse.z,pulse.y)*1.86;
  }
  float dist=length(offset);
  air*=1.-smoothstep(18.,22.8,dist);
  offset+=air;
  vec3 eye=mat3(viewMatrix)*offset;
  if(eye.z>=-.15||dist>22.9||intensity<.00001){
    gl_Position=vec4(2.,2.,2.,1.);return;
  }
  float openSky=exposedToSky(site+air);
  float widthPx=2.*(-eye.z)/(viewportHeight*projectionMatrix[1][1]);
  float bead=.65+.35*sin(phase*1.87);
  vec3 rel=mat3(viewMatrix)*(wind-velocity+air*4.23);
  vec2 sweep=rel.xy+eye.xy*rel.z/(-eye.z);
  float motion=length(sweep);
  vec2 axis=motion>.001?sweep/motion:vec2(0.,1.);
  float full=mix(.0043+.0041*bead,.012+.031*bead,flakes);
  float radius=max(full,widthPx*mix(.97,1.04,flakes));
  float stretch=min(mix(.64,.31,flakes),motion*mix(.0077,.0029,flakes));
  float extent=radius+stretch;
  stroke=position.xy;
  eye.xy+=axis*stroke.y*extent+vec2(axis.y,-axis.x)*stroke.x*radius;
  gl_Position=projectionMatrix*vec4(eye,1.);
  float fade=smoothstep(.62,2.,dist)*(1.-smoothstep(13.8,22.9,dist));
  kind=flakes;
  float light=mix(.339+.197*bead,.69+.31*bead,flakes);
  alpha=fade*openSky*intensity*light*(.68+.32*min(1.,full/radius))*(1.+.25*flakes*drift);
}
`
const fragmentShader=/*glsl*/`
varying vec2 stroke;
varying float alpha,kind;
uniform vec3 tint;
void main(){
  float r=dot(stroke,stroke);
  float soft=1.-smoothstep(.047,1.,r);
  float gleam=mix(.72+.28*stroke.y,.94,kind);
  gl_FragColor=vec4(tint,clamp(alpha*soft*gleam,0.,1.));
}`
export function precipitation(fx){
 const random=seed(320781),max=31552,scatters=new Float32Array(max*4)
 for(let i=0;i<scatters.length;i++)scatters[i]=random()
 const quad=new T.PlaneGeometry(2,2)
 const velocity=new T.Vector3(),escortSpeed=new T.Vector3(),leader=new T.Vector3(),wing=new T.Vector3()
 const surgeOrigin=new T.Vector4(0,0,0,10),escortOrigin=surgeOrigin.clone()
 function layer(flakes){
   const geometry=new T.InstancedBufferGeometry()
   geometry.setAttribute('position',quad.attributes.position)
   geometry.setAttribute('scatter',new T.InstancedBufferAttribute(scatters,4))
   geometry.setIndex(quad.index);geometry.instanceCount=1
   const uniforms={intensity:{value:0},flakes:{value:flakes},tick:{value:0},velocity:{value:velocity},
     leader:{value:leader},wing:{value:wing},escortSpeed:{value:escortSpeed},
     surgeOrigin:{value:surgeOrigin},escortOrigin:{value:escortOrigin},
     viewportHeight:{value:1},tint:{value:new T.Vector3()}}
   const mesh=new T.Mesh(geometry,new T.ShaderMaterial({
     vertexShader,fragmentShader,uniforms,depthWrite:false,transparent:true
   }))
   mesh.name=flakes?'飞雪':'山雨'
   mesh.visible=false;mesh.frustumCulled=false;mesh.renderOrder=260+flakes
   fx.add(mesh)
   return (amount,q,clock,h,day)=>{
     mesh.visible=amount>.0001
     if(!mesh.visible)return
     geometry.instanceCount=flakes?[10752,16128,19200][q]:[17664,27008,max][q]
     uniforms.intensity.value=amount
     uniforms.tick.value=clock
     uniforms.viewportHeight.value=h
     const c=uniforms.tint.value
     if(flakes)c.set(1.18,1.34,1.51)
     else c.set(.73,.929,1.155)
     c.multiply(day.skyFill.value).addScaledVector(day.keyLight.value,.21)
   }
 }
 const rain=layer(0),snow=layer(1),splash=lakeSpray(fx)
 return (state,q,height,day,camera,{wind,relief})=>{
   const w=state?.weather
   if(w&&(w.rain>0||w.snow>0)){
     const escort=state.escort
     leader.copy(state.p);leader.y+=.94
     if(state.photo)velocity.setScalar(0)
     else velocity.copy(state.v).clampLength(0,155)
     if(escort?.active&&!state.photo){
       wing.copy(escort.p);wing.y+=.94
       escortSpeed.copy(escort.v).clampLength(0,155)
     }else escortSpeed.setScalar(0)
     if(wind?.plants){
       surgeOrigin.copy(wind.plants.surgeOrigin.value)
       escortOrigin.copy(wind.plants.escortOrigin.value)
     }
   }
   splash(w,camera.position.y,height,day,relief)
   rain(w?.rain||0,q,w?.time,height,day)
   snow(w?.snow||0,q,w?.time,height,day)
 }
}
