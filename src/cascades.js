import * as T from 'three'
import {aerial} from './air.js'
import {seed} from './flora-shapes.js'
import {ease} from './world.js'
import falls from './cascades.json' with {type:'json'}

const {sin,cos}=Math
const cross=(o,s)=>o.z+o.width*(.27*sin(s*.088+o.origin)+.14*sin(s*.168+o.origin))
const breadth=(o,s)=>o.width*(.902+.119*cos(s*.203-o.origin)+.077*sin(s*.42))

export function spillway(x,z,margin=1){
 for(const site of falls){
    if(Math.abs(z-site.z)>40+margin)continue
    const s=(x-site.x)*site.inward
    if(s<-9-margin||s>site.steps.at(-1)[1]+36+margin)continue
    if(Math.abs(z-cross(site,s))<breadth(site,s)+margin)return true
 }
 return false
}

function turbulence(){
 const size=256,map=new Uint8Array(size*size)
 const rand=seed(32881)
 const scales=[4,8,16,32,64,128].map(n=>{
   const a=Float32Array.from({length:n*n},()=>rand()-.5)
   const at=(x,y)=>a[(x%n)+n*(y%n)]
   return (i,j)=>{
      const p=i*n/size,q=j*n/size,x=Math.floor(p),y=Math.floor(q)
      const u=ease(0,1,p-x),v=ease(0,1,q-y)
      return (at(x,y)*(1-u)+at(x+1,y)*u)*(1-v)+(at(x,y+1)*(1-u)+at(x+1,y+1)*u)*v
   }
 })
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
   let value=.5
   for(let b=0;b<6;b++)value+=scales[b](x,y)*.723*.793**b
   map[x+y*size]=Math.min(255,Math.max(0,value*255))
 }
 const tex=new T.DataTexture(map,size,size,T.RedFormat)
 tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.generateMipmaps=true
 tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;tex.needsUpdate=true
 return tex
}

// Pools follow the rock shelves. A fall uses elapsed ballistic time as its
// longitudinal coordinate, so details accelerate as the water descends.
const lipWarp=(u,phase)=>.68*sin(u*8+phase)+.43*cos(u*18.6-phase)+1.05*sin(phase*.4+3.4*u)
function sheets(o){
 const points=[],channels=[],flow=[],tri=[]
 const tile=(w,h,sample)=>{
   const start=points.length/3
   for(let j=0;j<=h;j++)for(let i=0;i<=w;i++){
     const u=i/w*2-1,t=j/h
     const [s,y,z,mode,length,weight,phase,noise]=sample(u,t)
     points.push(o.x+s*o.inward,y,z)
     channels.push(u,t,mode,length)
     flow.push(weight,phase,noise,o.inward)
     if(i<w&&j<h){
       const a=start+i+(w+1)*j,b=a+w+1
       tri.push(a,b,a+1,a+1,b,b+1)
     }
   }
 }
 for(let k=0;k<o.steps.length;k++){
   const [foot,lip,high]=o.steps[k]
   const low=k?o.steps[k-1][2]+.94:0
   const upper=k===o.steps.length-1
   const next=upper?lip+38:o.steps[k+1][0]
   const drop=high-low
   const phase=k*.43+o.origin*.86
   tile(60,30,(u,t)=>{
     const s=next+(lip-next-.47)*t+lipWarp(u,phase)*t
     const z=cross(o,s)+u*breadth(o,s)*1.16
     const y=high+(upper?o.rise:1.)*(1-t)+.272*sin(7*u+t*11)+.197*cos(u*13.4-t*8)
     return [s,y,z,1,(next-lip)*.23,upper?0:1,phase,0]
   })
   for(let layer=0;layer<3;layer++){
     tile(95,53,(u,t)=>{
       const key=u*11.+phase+.35*layer
       const depth=.44*sin(key*2.15)+.55*cos(key*1.454)+.33*sin(key*4.419)
       const spread=(1.+.021*layer)*(1.+.03*t+.124*t*t)
       const s=lip+lipWarp(u,phase)*(1.-.43*t)-t*(lip-foot+1.53+layer*1.67+depth*1.083)
       const z=cross(o,lip)+(cross(o,foot)-cross(o,lip))*t+
         breadth(o,lip)*u*spread+.53*sin(t*6.8+key)*t
       const y=high-(drop+1.2)*t*t+.278*sin(7*u+(1.-t)*11)+.192*cos(u*13.4-8.)
       return [s,y,z,layer===0?0:2,Math.sqrt(2*drop/9.81),1.-layer*.224,phase+layer*.193,depth]
     })
   }
   if(k===0){
     tile(69,33,(u,t)=>{
       const s=foot+4.-t*36.
       return [s,.021,cross(o,foot)+u*o.width*1.86,3,1,1,phase,0]
     })
   }
 }
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
 geo.setAttribute('channel',new T.Float32BufferAttribute(channels,4))
 geo.setAttribute('flow',new T.Float32BufferAttribute(flow,4))
 geo.setIndex(tri);geo.computeBoundingSphere()
 return geo
}
const vertex=/*glsl*/`
attribute vec4 channel,flow;
uniform float tm;
varying vec3 local;
varying vec4 st,cap;
void main(){
  vec3 p=position;
  if(channel.z<.5||channel.z==2.){
     float sway=.143*sin(channel.y*28.-3.61*tm+flow.y+channel.x*7.)+.082*cos(channel.y*49.-5.36*tm+flow.z*1.68);
     p.x+=sway*channel.y;
     p.z+=channel.y*.14*sin(tm*3.1+channel.y*6.87+flow.z);
  }
  st=channel;cap=flow;local=p;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}
`
const fragment=/*glsl*/`
${aerial}
uniform float tm;
uniform sampler2D foamMap,weather;
varying vec3 local;
varying vec4 st,cap;
float eddy(vec2 p){return texture2D(foamMap,p).r;}
void main(){
  float u=st.x,t=st.y,d=length(cameraPosition-local);
  float time=tm*.81,phase=cap.y;
  vec2 q=vec2(u+.067*sin(t*4.1+phase)+phase,t*st.w);
  float under=eddy(vec2(q.x*.57,q.y*.104-time*.088));
  vec2 uv=q*vec2(1.67,.513);
  uv.x+=.059*(under-.5);
  float curl=eddy(uv-vec2(.0,time*.554));
  float spout=eddy(uv*vec2(2.95,1.18)-vec2(0.,time*.736));
  float lane=eddy(vec2(q.x*.946,.34+phase));
  float density=.36*under+.39*curl+.25*spout;
  vec2 env=texture2D(weather,(local.xz+4610.)/9216.).rg;
  float light=clamp(1.15*env.r*env.g,.0,1.);
  vec3 sky=mix(vec3(.074,.165,.207),vec3(.29,.426,.465),light);
  vec3 white=mix(vec3(.21,.324,.418),vec3(1.02,1.087,1.096),light);
  float edge=1.-smoothstep(.56,.987,abs(u)+.36*(lane-.46)+.092*(spout-.39));
  float visible=1.;
  vec3 c;
  if(st.z<.5||st.z==2.){
    float gap=eddy(vec2(q.x*.67+phase,.172+.016*sin(tm+t*4.1)));
    float holes=smoothstep(.173,.704,lane*.37+density*.38+.119*cap.z+.24*gap);
    float split=.49+.51*smoothstep(.19,.49,gap);
    float spray=eddy(vec2(uv.x*.392+phase,uv.y*.49-tm*.141));
    holes*=split*(.74+.42*spray+.26*t);
    float slope=1.-smoothstep(.0,.16,t);
    float bubbles=smoothstep(.11,.82,.42*t+density*.736+spout*.166);
    float cut=smoothstep(.24,.42,density);
    if(st.z>1.5)visible=cap.x*.48*sqrt(t)*cut;
    else visible=.91-.31*t*t+.076*slope;
    visible*=smoothstep(.0,.65,edge)*mix(holes,.884,.43*slope);
    c=mix(sky,white,.162+.751*bubbles+.121*spout);
    c*=.732+.251*curl+.061*cap.z+.156*spray;
    c+=vec3(.134,.158,.174)*smoothstep(.72,.97,t);
  }else{
    float f=length(vec2(u*.72,t*1.31));
    float fizz=1.-smoothstep(.23,.94,f+.38*(under-.52));
    float fast=eddy(vec2(q.x*.747,q.y*.51-tm*.19));
    if(st.z>2.5){
       float ring=sin(f*42.-tm*5.4+fast*4.1)*.5+.5;
       visible=edge*((.49+.51*fast)*fizz+.14*ring*(1.-smoothstep(.52,1.12,f)));
       c=mix(vec3(.051,.285,.361),white,smoothstep(.25,.81,density+.26*fizz));
    }else{
       float froth=smoothstep(.23,.79,density+.53*fizz*cap.x);
       c=mix(vec3(.032,.219,.246),white,.096+.72*froth);
       visible=edge*.965*mix(smoothstep(.04,.23,t),1.,cap.x);
    }
  }
  visible*=1.-smoothstep(1960.,3410.,d);
  if(visible<.011)discard;
  gl_FragColor=vec4(atmosphere(c*surfaceLight,local),visible);
}
`
export function cascades(scene,uniforms){
 const mat=new T.ShaderMaterial({
   uniforms:{...scene.userData.weather,tm:uniforms.tm,weather:uniforms.weather,foamMap:{value:turbulence()}},
   vertexShader:vertex,fragmentShader:fragment,side:T.DoubleSide,
   transparent:true,depthWrite:false,forceSinglePass:true
 })
 for(const o of falls){
   const mesh=new T.Mesh(sheets(o),mat)
   mesh.name='飞瀑';mesh.renderOrder=5;scene.add(mesh)
   spray(scene,o,mat.uniforms)
 }
}


export function ledgeRocks(world,x,z,width,rocks){
 for(const o of falls){
   if(Math.abs(z-o.z)>width+40||Math.abs(x-o.x)>width+101)continue
   const r=seed(442905)
   for(let k=0;k<o.steps.length;k++){
     const [foot,lip,high]=o.steps[k]
     const low=k?o.steps[k-1][2]+.9:0
     for(let j=0;j<175;j++){
       const zone=r(),side=r()<.5?1:-1
       let s,y,dist
       const radius=.67+r()**1.45*2.93
       if(zone<.345){
         dist=(.735+.729*r())*side
         s=lip-2.8+r()*6.1
         y=high-radius*(.24+.66*r())
       }else if(zone<.81){
         dist=(.881+.614*r())*side
         s=foot+(lip-foot)*r()
         y=low+(high-low)*((s-foot)/(lip-foot))**1.15
       }else{
         dist=(.23+1.25*r())*side
         s=foot-2-7*r()
         y=low-radius*(.51+.45*r())
       }
       const px=o.x+s*o.inward,pz=cross(o,s)+dist*breadth(o,s)
       const stretch=(.92+.876*r()),dy=(.64+.775*r()),dz=(.5+.42*r())
       const noise=r(),rot=r()*.81
       if(px<x||pz<z||px>=x+width||pz>=z+width)continue
       const elevation=world.height(px,pz)
       if(y-elevation>radius*.48)continue
       const embed=zone<.81?radius*1.01:0
       const seated=Math.min(y-.382*radius,elevation-.13*radius)
       rocks.push(px+embed*o.inward,seated,pz,noise,stretch*radius*1.19,dy*radius,dz*radius*1.41,rot*.63)
       if(zone<.81&&radius>1.6){
         rocks.push(px+(embed+radius*.24)*o.inward,seated-dy*radius,pz,rot,stretch*radius*1.075,dy*radius*1.56,dz*radius*1.62,noise*.26)
       }
     }
   }
 }
}
function spray(scene,o,uniforms){
 const geo=new T.InstancedBufferGeometry(),base=new T.PlaneGeometry(1,1)
 geo.setAttribute('position',base.attributes.position);geo.setIndex(base.index)
 const points=[],r=seed(7331)
 for(let k=0;k<o.steps.length;k++){
   const s=o.steps[k][0],h=k?o.steps[k-1][2]+1.15:.35
   for(let j=0;j<62;j++)points.push(o.x+o.inward*(s-2.-r()*2.),h,cross(o,s)+(r()-.5)*o.width*1.98,r())
 }
 geo.setAttribute('base',new T.InstancedBufferAttribute(new Float32Array(points),4))
 geo.instanceCount=points.length/4
 const mat=new T.ShaderMaterial({
   uniforms,side:T.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true,
   vertexShader:`
     attribute vec4 base;
     varying vec4 f;
     uniform float tm;
     void main(){
       float seed=base.w;
       float stage=fract(.482*tm+seed*5.166);
       vec3 p=base.xyz;
       float t=sin(3.14159*stage);
       p.y+=stage*(1.04+5.14*seed);
       p.xz+=vec2(cos(seed*75.),sin(seed*68.))*stage*(1.1+5.6*seed);
       vec4 v=modelViewMatrix*vec4(p,1.);
       f=vec4(position.xy,seed,t*(1.-smoothstep(330.,1170.,-v.z))*smoothstep(2.,9.,-v.z));
       v.xy+=position.xy*(5.+stage*6.+4.2*seed);
       gl_Position=projectionMatrix*v;
     }`,
   fragmentShader:`
     uniform sampler2D foamMap;
     uniform vec3 surfaceLight;
     uniform float tm;
     varying vec4 f;
     void main(){
       float n=texture2D(foamMap,f.xy*.43+f.z*6.-vec2(.0,tm*.13)).r;
       float alpha=1.-smoothstep(.073,.489,length(f.xy)+.23*(n-.51));
       gl_FragColor=vec4(vec3(.683,.861,.974)*surfaceLight,f.w*alpha*.149*(.46+n));
     }`
 })
 const mesh=new T.Mesh(geo,mat)
 geo.boundingSphere=new T.Sphere(new T.Vector3(o.x,98,o.z),195)
 mesh.renderOrder=6;scene.add(mesh)
}

export function waterSound(p){
 let gain=0
 for(const o of falls){
    const d=Math.hypot(p.x-o.x-o.inward*22,p.z-o.z,.76*(p.y-55))
    gain=Math.max(gain,1.-ease(8,198,d))
 }
 return gain
}
