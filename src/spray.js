import * as T from 'three'
import {solarUniforms} from './daylight.js'

// Ribbon coordinates run backwards along the water imprint. At each
// sample two sheets curl back towards the jet. The foam edge separates
// into the independent droplets rendered by entrainment.js.
const vertex=/*glsl*/`
uniform float windTime;
uniform vec4 sprayPath[33];
varying vec4 packet;
varying vec3 here;
void main(){
 float s=uv.x,h=uv.y;
 float u=s*31.;
 int i=int(floor(u));
 vec4 a=sprayPath[i],b=sprayPath[i+1];
 vec4 mark=mix(a,b,fract(u));
 vec2 dir=normalize(b.xy-a.xy+vec2(.00001,.00002));
 vec2 side=vec2(-dir.y,dir.x)*position.z;
 float force=mark.z;
 float wake=s*27.,flank=position.z;
 float beat=sin(windTime*12.63-wake*1.62+2.45*flank);
 float edge=(1.-smoothstep(.246,.986,s))*smoothstep(.0,.152+.032*beat,s);
 float roll=h*(1.39+1.51*edge+.19*beat);
 float pulse=sin(dot(mark.xy,vec2(.617,1.32))+windTime*6.51+position.z*.76);
 float froth=sin(dot(mark.xy,vec2(1.591,3.65))+windTime*3.7);
 float salt=sin(dot(mark.xy,vec2(6.13,4.41))+windTime*9.37-flank*3.73+h*7.53);
 float chop=sin(wake*3.44+windTime*19.31-.88*flank+2.4*pulse-h*2.43);
 float ridge=.177*pulse+.109*froth+.128*beat+.117*chop+.076*salt;
 float lift=force*(.014+edge*(.963+ridge*(.617+.763*h)));
 float reach=.257+force*(.117+1.16*sqrt(s)+s*2.849)+edge*(.224*pulse+.079*salt);
 vec2 off=mark.xy+side*(reach+lift*(sin(roll)*1.184-.213*h*h+.162*salt*h*h));
 off+=dir*lift*(1.71*h*h+.216*froth*h+.19*chop*h);
 float y=-.094+lift*((1.-cos(roll))*.91+.953*h);
 here=vec3(off.x,y,off.y);
 vec4 mv=viewMatrix*vec4(here,1.);
 packet=vec4(s,h,force*edge,smoothstep(.285,1.641,-mv.z));
 gl_Position=projectionMatrix*mv;
}
`
const fragment=/*glsl*/`
${solarUniforms}
uniform sampler2D farmland;
uniform highp sampler3D billows;
uniform float windTime;
varying vec4 packet;
varying vec3 here;
void main(){
 vec3 n=normalize(cross(dFdx(here),dFdy(here)));
 vec3 view=normalize(cameraPosition-here);
 float f=packet.y,k=packet.z;
 vec2 st=(here.xz+here.y*.44)*vec2(.23,.19);
 vec2 rise=vec2(windTime*.118,windTime*.327-f*.372);
 vec3 q=vec3(here.xz*.48+here.y*.21,here.y*.613-windTime*1.4);
 vec4 shell=texture(billows,q*.39);
 vec4 detail=texture(billows,q*.99+.316*shell.r);
 float specks=texture(billows,q*3.1+.17*detail.r).b;
 float bands=texture2D(farmland,st-rise).r;
 float ridge=dot(shell,vec4(.18,.29,.089,.159))+.12*detail.r+.172*detail.g;
 float flow=clamp(.5+(ridge-.49)*2.31+.38*(specks-.5)+.416*(bands-.41),0.,1.);
 float ruffle=.42*detail.g+.35*detail.a+.23*specks;
 float holes=smoothstep(.286,.716,flow-.619*f+.175+1.27*(ruffle-.471));
 float foam=smoothstep(.23,1.04,flow*.93+f*.47+.2*abs(n.x));
 float alpha=(.086+.473*foam)*clamp(k*1.19,.0,.984)*holes;
 alpha*=packet.w*(1.-smoothstep(.58,.993,f))*(.33+.67*smoothstep(.0,.119,here.y));
 if(alpha<.011)discard;
 float spec=pow(abs(dot(n,normalize(uSun+view))),24.);
 float rim=pow(1.-abs(dot(n,view)),2.);
 vec3 col=mix(vec3(.045,.231,.327),vec3(.717,.916,.992),foam);
 col=col*(.62*skyFill+keyLight*.43)+vec3(.031,.163,.313)*(.53+rim);
 col+=.57*spec*keyLight;
 gl_FragColor=vec4(col,alpha);
}
`
function surface(){
 const positions=[],uv=[],indices=[]
 const sections=188,rows=19
 for(const side of [-1,1])for(let i=0;i<=sections;i++)for(let j=0;j<=rows;j++){
   const k=positions.length/3
   positions.push(0,0,side);uv.push(i/sections,j/rows)
   if(i*j)indices.push(k-1,k-rows-2,k-rows-1,k,k-1,k-rows-1)
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
 g.setIndex(indices)
 return g
}
export function bowSpray(scene,world,uniforms){
 const trace=Array.from({length:33},()=>new T.Vector4())
 const mat=new T.ShaderMaterial({uniforms:{...uniforms,sprayPath:{value:trace}},vertexShader:vertex,fragmentShader:fragment,
   side:T.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true})
 const mesh=new T.Mesh(surface(),mat)
 mesh.name='卷浪 · 浪锋'
 mesh.visible=false;mesh.frustumCulled=false;mesh.renderOrder=8
 scene.add(mesh)
 const past=Array.from({length:56},()=>new T.Vector4())
 let last=-1,start=0
 const at=i=>past[(start+i)%past.length]
 function update(t,p,vel,boost,fresh){
   const speed=Math.hypot(vel.x,vel.z)
   const smooth=T.MathUtils.smoothstep
   const force=(1-smooth(p.y,1.36,8.2+boost*3.3))*smooth(speed,16,143)*(.59+.47*boost)
   const water=1-smooth(world.height(p.x,p.z),-.79,.061)
   if(fresh)for(const h of past)h.set(p.x,p.z,0,t)
   if(last!==t){start=(start+past.length-1)%past.length;last=t}
   at(0).set(p.x,p.z,water*force,t)
   if(speed<12||force<.014||!water){
     mesh.visible=false;return
   }
   let h=1
   const reach=Math.min(.312,27/speed)
   for(let i=0;i<trace.length;i++){
     const age=reach*i/(trace.length-1),time=t-age
     while(h<past.length-1&&at(h).w>time)h++
     const a=at(h-1),b=at(h)
     const k=T.MathUtils.clamp((a.w-time)/Math.max(.00001,a.w-b.w),0,1)
     const v=trace[i].lerpVectors(a,b,k)
     v.w=age
     if(time<b.w-.001||world.height(v.x,v.y)>.08)v.z=0
   }
   mesh.visible=true
 }
 return {mesh,update,dispose(){scene.remove(mesh);mesh.geometry.dispose();mat.dispose()}}
}
