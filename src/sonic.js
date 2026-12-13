import * as T from 'three'
import {clamp,ease} from './world.js'

const axis=new T.Vector3(0,0,1)
const vertex=`
uniform vec4 plume;
uniform float flow, layer;
varying vec3 curve, viewP;
varying vec2 radial;
void main(){
 float u=uv.x*6.2831853;
 float s=uv.y;
 vec2 p=vec2(cos(u),sin(u));
 float d=sin(u*5.-3.*s+flow*8.)*.018+sin(u*3.-s*5.-flow*3.)*.029;
 float ripple=sin(u*19.+flow*9.-s*4.)*.012+sin(u*32.-flow*13.)*.009;
 float ridge=smoothstep(.06,.69,s);
 float r=(.045+.865*pow(s,.84)+.143*ridge-.092*smoothstep(.61,.92,s))*plume.z;
 float curl=sin(u*7.-flow*5.)*.24+sin(u*13.+flow*7.8)*.15;
 float z=plume.x+plume.y*s+plume.y*(.046*d+.076*curl)*s*s;
 vec3 p3=vec3(p*r*(1.+d+ripple*s*s),z);
 vec4 q=modelViewMatrix*vec4(p3,1.);
 radial=(modelViewMatrix*vec4(p,0.,0.)).xy;
 curve=vec3(p,s);
 viewP=q.xyz;
 gl_Position=projectionMatrix*q;
}`

const fragment=`
uniform vec4 plume;
uniform sampler2D sceneColor, turbulence;
uniform vec3 tint;
uniform float flow,layer;
varying vec3 curve,viewP;
varying vec2 radial;
float sq(float x){return x*x;}
float puff(vec2 p){return texture2D(turbulence,p*(1./256.)).r;}
void main(){
 float u=curve.z;
 vec2 axis=normalize(curve.xy);
 float advance=u-flow*2.75;
 float n=puff(axis*4.+advance*vec2(1.,-3.2))-.5;
 float w=puff(axis*13.+vec2(advance*6.,n*4.))-0.5;
 float t=puff(axis*35.+vec2(advance*11.,n*5.+w))-.5;
 float d=puff(axis*91.+vec2(advance*21.,n*6.+t))-.5;
 float roll=n*.168+w*.081+t*.046+d*.027;
 float lip=.679+roll;
 float cap=1.-smoothstep(.012,.256,u-lip);
 float wave=exp(-sq((u-lip)*29.))*.36+exp(-sq((u-lip)*9.))*.65;
 float dense=exp(-sq((u-lip+.192)*3.4))*smoothstep(.04,.51,u);
 float jet=smoothstep(.35,.87,puff(axis*36.+(n+w)*2.1+advance*.56));
 float filaments=exp(-sq((u-lip+.076)*2.9))*jet;
 float run=fract(u*1.71-flow*3.51+n*.063+w*.041);
 float sweep=exp(-sq((run-.52)*29.));
 float thin=exp(-sq((u-.329-n*.017)*75.));
 float rim=exp(-sq((u-.667-n*.021-w*.011)*97.));
 float visible=smoothstep(.21,.91,-viewP.z)*(1.-smoothstep(.88,1.,u));
 float low=smoothstep(.035,.27,u);
 float veil=(dense*(.398+n*.39+w*.48+t*.24+d*.14)+.254*wave+.31*filaments)*cap;
 veil*=smoothstep(.1,.47,u);
 vec3 N=normalize(cross(dFdx(viewP),dFdy(viewP)));
 float grazing=1.-abs(dot(N,normalize(viewP)));
 float crest=(.61*sweep+.71*thin+.34*wave)*(.51+.24*(n+w)+.59*jet)+rim*.71;
 float opacity=clamp((veil*(.94+.79*grazing)+.52*crest)*plume.w,0.,.85)*visible*low;
 if(opacity<.002)discard;
 vec2 dim=vec2(textureSize(sceneColor,0));
 vec2 st=gl_FragCoord.xy/dim;
 float optical=(.005+.027*wave+.021*thin+.011*sweep)*plume.w;
 vec2 dir=radial*dim.y/dim;
 vec3 back=texture2D(sceneColor,st-dir*optical).rgb;
 vec3 shade=mix(vec3(.008,.124,.527),vec3(.054,.673,1.481),.59+axis.y*.26+.416*n);
 // Refract the unlit slipstream separately from the luminous pressure ridges.
 vec3 color=mix(back,shade,clamp(.117+veil*.51+grazing*.179,.0,.74));
 color+=(vec3(.081,.676,1.96)+tint*.55)*crest*.968;
 color+=tint*.269*(jet+.4*sweep)*smoothstep(.09,.56,u);
 gl_FragColor=vec4(color,opacity);
}`

// Cone coordinates use the rider's frame. The transient sheet passes the
// shoulders and sheds into the wake. No standing cone remains at speed.
export function pressure(age,boost,layer){
 if(layer>1)return [0,0,0,0]
 const a=age-layer*.113
 const k=clamp(a/.36)
 const front=-1.26+layer*.48+1.51*k+Math.max(0,a-.197)**2*145
 const length=.71+ease(.02,.238,a)*(3.34-layer*.81)
 const radius=.22+ease(.012,.218,a)*1.92+ease(.19,.405,a)*3.65
 const force=ease(.0,.029,a)*(1-ease(.19,.415,a))*(layer?.613:.946)
 return [front,length,radius*(1.-.13*layer),force]
}
function turbulence(){
 const data=new Uint8Array(256*256)
 let r=9327181
 for(let i=0;i<data.length;i++){
   r=(Math.imul(r,1664525)+1013904223)>>>0
   data[i]=r>>>24
 }
 const tex=new T.DataTexture(data,256,256,T.RedFormat)
 tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.magFilter=T.LinearFilter
 tex.generateMipmaps=true;tex.minFilter=T.LinearMipmapLinearFilter;tex.needsUpdate=true
 return tex
}
// The boundary of a vapour cone rolls into filaments carried aft by
// the flow. These ribbons wind *along* the cone and survive separation.
function slipstream(uniforms){
 const mesh=new T.InstancedMesh(new T.PlaneGeometry(1,1,39,2),
 new T.ShaderMaterial({
   uniforms,side:T.DoubleSide,transparent:true,forceSinglePass:true,
   blending:T.AdditiveBlending,depthWrite:false,
   vertexShader:`
    uniform float flow,layer;
    uniform vec4 plume;
    varying vec3 w;
    void main(){
      float i=float(gl_InstanceID),arc=i*2.3999632,seed=fract(arc*.4187);
      float s=uv.x, width=uv.y*2.-1.;
      float h=fract(flow*(1.64+.81*seed)-i*.717);
      float twist=sin(arc+flow*4.9)*.146;
      float dx=(s-.47)*(.58+.36*seed);
      float k=h+dx;
      float a=arc+twist*cos(k*4.+flow*2.3)+k*(.55+.36*seed)*(seed>.5?1.:-1.);
      float wave=.04*sin(11.*k+arc-flow*9.5);
      float r=plume.z*(.25+.97*k+wave+sin(i*17.)*.055);
      float z=plume.x+plume.y*(.24+1.05*k+.19*k*k);
      vec3 p=vec3(cos(a)*r,sin(a)*r,z);
      float taper=sin(s*3.141593);
      float b=width*(.018+.059*seed)*taper*plume.z;
      p+=vec3(-sin(a),cos(a),.1)*b;
      vec4 q=modelViewMatrix*vec4(p,1.);
      gl_Position=projectionMatrix*q;
      float life=smoothstep(.045,.31,k)*(1.-smoothstep(.67,1.3,k))*sin(3.14159*h);
      w=vec3(width,taper*life*smoothstep(.36,1.38,-q.z),seed);
    }`,
   fragmentShader:`
    uniform vec3 tint;
    uniform vec4 plume;
    varying vec3 w;
    void main(){
      float e=exp(-w.x*w.x*4.)*.28+exp(-w.x*w.x*78.)*.84;
      gl_FragColor=vec4(mix(tint,vec3(.48,1.39,2.76),w.z*.78),plume.w*w.y*e*.73);
    }`
 }),24)
 mesh.frustumCulled=false
 mesh.renderOrder=-1
 return mesh
}
// Retain the two ice-blue ridges from the first flight prototype. A
// small longitudinal separation and rearward acceleration keep the rings
// readable from the side as the pressure sheet passes the shoulders.
function blueFront(){
 const mat=new T.ShaderMaterial({
   uniforms:{phase:{value:0}},transparent:true,depthWrite:false,side:T.DoubleSide,
   blending:T.AdditiveBlending,forceSinglePass:true,
   vertexShader:`
     uniform float phase;
     varying vec2 v;
     void main(){
       v=position.xy;
       float r=length(v);
       vec3 p=vec3(v,(r-.68)*.38);
       gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
     }`,
   fragmentShader:`
     varying vec2 v;
     uniform float phase;
     void main(){
       float r=length(v),a=atan(v.y,v.x);
       float k=.78+.013*sin(a*23.+phase*3.8)+.015*sin(a*16.-phase*2.76);
       float pulse=exp(-abs(r-k)*99.)*1.78+exp(-abs(r-k)*19.)*.501;
       pulse+=.81*exp(-abs(r-.58)*84.);
       float intensity=(1.-smoothstep(.37,.983,phase))*smoothstep(.0,.051,phase);
       gl_FragColor=vec4(.33,1.3,2.8,pulse*intensity*(.91-.43*phase));
     }`
 })
 const halo=new T.Mesh(new T.PlaneGeometry(2,2,29,29),mat)
 halo.frustumCulled=false
 halo.renderOrder=1
 return halo
}
export function createShock(scene){
 const g=new T.Group(),back=new T.Vector3(),geo=new T.PlaneGeometry(1,1,176,42)
 const sceneColor={value:null},noise={value:turbulence()},tint={value:new T.Vector3()}
 const halo=blueFront()
 g.add(halo)
 const sheets=Array.from({length:2},(_,i)=>{
   const mat=new T.ShaderMaterial({
     uniforms:{plume:{value:new T.Vector4()},flow:{value:0},layer:{value:i},sceneColor,turbulence:noise,tint},
     vertexShader:vertex,fragmentShader:fragment,transparent:true,depthWrite:false,
     side:T.DoubleSide,forceSinglePass:true
   })
   const m=new T.Mesh(geo,mat)
   m.frustumCulled=false;m.renderOrder=-5+i
   if(i!==1)m.add(slipstream(mat.uniforms))
   g.add(m);return m
 })
 scene.add(g)
 scene.userData.condensation={group:g,texture:sceneColor}
 return function update(p,rotation,age,state){
   const speed=state?.speed||0
   const throttle=(state?.boost||0)*ease(76,151,speed)
   g.visible=age>=0&&age<.529&&!state?.fp&&!state?.photo?.hide
   if(!g.visible)return
   tint.value.set(.055,.591,1.83)
   halo.visible=age<.412
   if(halo.visible){
     halo.material.uniforms.phase.value=age/.412
     halo.position.z=-.63+age*6.45+Math.max(0,age-.135)**2*128.
     halo.scale.setScalar(.831+age*22.4)
   }
   if(speed>1)back.copy(state.v).normalize().negate()
   else back.copy(axis).applyQuaternion(rotation)
   g.quaternion.setFromUnitVectors(axis,back)
   g.position.copy(p);g.position.y+=.9
   for(let i=0;i<sheets.length;i++){
     const mesh=sheets[i],u=mesh.material.uniforms
     const shape=pressure(age,throttle,i)
     mesh.visible=shape[3]>.001
     u.plume.value.set(...shape)
     u.flow.value=state.clock+i*.716
   }
 }
}
