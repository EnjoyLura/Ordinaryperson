import * as T from 'three'
import {lanternLight} from './lanterns.js'
import {pressureWave} from './aerodynamics.js'
import {contact} from './shadows.js'
import {ease} from './world.js'
import {rippleImpact} from './rain.js'

// A narrow-band directional spectrum. Store the two quadrature phases of
// the wave gradient, with mips; unresolved capillary waves average to level.
export function ripples(size=256){
 const pixels=new Float32Array(size*size*4), bytes=new Uint8Array(pixels.length)
 const tau=2*Math.PI, modes=61
 let state=0xb311ac
 const random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296)
 // Evaluate periodic harmonics by recurrence along each row.
 for(let j=0;j<modes;j++){
   const angle=1.25+.69*(random()+random()-1), k=3+Math.floor(27*random()**1.62)
   const u=Math.round(Math.cos(angle)*k),v=Math.round(Math.sin(angle)*k)
   const a=random()*tau, weight=(.6+random()*.62)/Math.hypot(u,v)
   const du=Math.cos(tau*u/size),dv=Math.sin(tau*u/size)
   const x=u*weight,y=v*weight
   for(let b=0;b<size;b++){
     let p=Math.cos(tau*b*v/size+a),q=Math.sin(tau*b*v/size+a)
     for(let i=4*b*size,end=i+size*4;i<end;i+=4){
       pixels[i]+=x*p;pixels[i+1]+=y*p;pixels[i+2]+=x*q;pixels[i+3]+=y*q
       const h=p*du-q*dv
       q=p*dv+q*du;p=h
     }
   }
 }
 for(let i=0;i<bytes.length;i++)bytes[i]=Math.max(0,Math.min(255,Math.round(pixels[i]*7.02+127.5)))
 const tex=new T.DataTexture(bytes,size,size,T.RGBAFormat)
 tex.wrapS=tex.wrapT=T.RepeatWrapping
 tex.generateMipmaps=true;tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter
 tex.anisotropy=4;tex.needsUpdate=true
 return tex
}

// Sample the passage over the water on a fixed time grid. Delayed samples
// store local energy and time of passage as well as the point on the lake.
const count=16
export function waterTrack(){
 const history=Array.from({length:count},()=>new T.Vector4(0,0,0,-4))
 const step=1/12
 const live={value:0}
 return {line:{value:history},live,update(t,p,v,boost=0,fresh=false){
   const h=history[0]
   const speed=v?Math.hypot(v.x,v.z):0
   const force=(1-ease(1.61,7.15+boost*4.17,p.y))*ease(.34,27,speed)*(1+.73*boost)
   const elapsed=t-h.w,dx=p.x-h.x,dz=p.z-h.y
   const reset=fresh||elapsed<0||elapsed>.195||dx*dx+dz*dz>(3.52+elapsed*372)**2
   if(reset){
     for(const q of history)q.set(p.x,p.z,0,t)
   }else{
     let at=history[1].w
     while(t>=at+step){
       at+=step
       const f=Math.min(1,Math.max(0,(at-h.w)/Math.max(.000001,elapsed)))
       for(let i=count-1;i>1;i--)history[i].copy(history[i-1])
       history[1].set(h.x+dx*f,h.y+dz*f,h.z+(force-h.z)*f,at)
     }
   }
   h.set(p.x,p.z,force,t)
   let max=0
   for(const q of history)max=Math.max(max,q.z)
   live.value=max
 }}
}

// A local patch with 12.5 cm spacing beside the rider. The outer cells
// widen towards the horizon. Keep the original plane for undisturbed water.
export function surfacePatch(){
 const grid=[0]
 for(let i=1;i<=112;i++)grid.push(i/8)
 for(let i=1;i<=58;i++)grid.push(14+i/8+.0034*i*i)
 grid.push(37,42,51,65,82,121,210,490,1050,2400,5600,11400,18000)
 const axis=[...grid.slice(1).reverse().map(v=>-v),...grid]
 const extent=axis.length
 const pos=new Float32Array(extent*extent*3)
 const cells=new Uint32Array((extent-1)*(extent-1)*6)
 for(let j=0,k=0;j<extent;j++)for(let i=0;i<extent;i++){
   const n=i+j*extent
   pos[3*n]=axis[i];pos[3*n+2]=axis[j]
   if(i===extent-1||j===extent-1)continue
   cells[k++]=n;cells[k++]=n+extent;cells[k++]=n+1
   cells[k++]=n+1;cells[k++]=n+extent;cells[k++]=n+extent+1
 }
 const shape=new T.BufferGeometry()
 shape.setIndex(new T.BufferAttribute(cells,1))
 shape.setAttribute('position',new T.BufferAttribute(pos,3))
 return shape
}

export function attachLake(scene,water,uniforms){
 const flat=water.geometry
 let patch
 const track=waterTrack(),other=waterTrack()
 uniforms.wakeLine=track.line
 uniforms.waterEnergy=track.live
 uniforms.escortLine=other.line
 uniforms.escortEnergy=other.live
 uniforms.movingSurface={value:0}
 const eye=new T.PerspectiveCamera(),forward=new T.Vector3()
 eye.userData.reflection=true
 const matrix=new T.Matrix4()
 const mirror=new T.WebGLRenderTarget(1,1,{depthTexture:new T.DepthTexture(1,1)})
 mirror.texture.name='Lake · planar reflection'
 Object.assign(uniforms,{ripples:{value:ripples()},surfaceImage:{value:mirror.texture},
   surfaceMatrix:{value:matrix},reflectionAmount:{value:0}})
 scene.userData.lake=(renderer,camera,target,sky,q)=>{
   const active=(track.live.value>.014||other.live.value>.014)&&q>0&&camera.position.y<103
   // Bind the dense mesh once under the loading screen so its vertex
   // buffers need no first-use upload when the player reaches the lake.
   const first=q>0&&!patch
   if(first)patch=surfacePatch()
   water.geometry=active||first?patch:flat
   uniforms.movingSurface.value=+active
   // Skip the mirror entirely when the entire near plane faces up.
   camera.getWorldDirection(forward)
   const m=camera.matrixWorld.elements
   const bottom=forward.y-(Math.abs(m[1])*camera.aspect+Math.abs(m[5]))*Math.tan(camera.fov*Math.PI/360)/camera.zoom
   const amount=bottom>.003?0:1-ease(q===0?280:534,q===0?810:1306,camera.position.y)
   uniforms.reflectionAmount.value=amount
   if(!amount)return
   if(mirror.texture.type!==target.texture.type){
     mirror.dispose();mirror.texture.type=target.texture.type
   }
   const scale=Math.min([.39,.576,.735][q],Math.sqrt([218000,990000,2270000][q]/(target.width*target.height)))
   mirror.setSize(Math.ceil(target.width*scale),Math.ceil(target.height*scale))
   eye.position.copy(camera.position);eye.position.y*=-1
   forward.y*=-1
   eye.up.set(0,1,0).applyQuaternion(camera.quaternion);eye.up.y*=-1
   eye.lookAt(forward.add(eye.position))
   eye.aspect=camera.aspect;eye.fov=camera.fov;eye.near=camera.near;eye.far=camera.far
   eye.zoom=.893;eye.updateProjectionMatrix();eye.updateMatrixWorld()
   matrix.multiplyMatrices(eye.projectionMatrix,eye.matrixWorldInverse)
   water.visible=false
   renderer.autoClear=true
   renderer.setRenderTarget(mirror);renderer.render(scene,eye)
   sky.composite(renderer,eye,mirror,true)
   water.visible=true
 }
 let paired=false,last=-1,id=-1
 const parked=new T.Vector3()
 return (t,p,v,boost,state)=>{
   const wing=state?.escort,reset=last!==state?.transit
   track.update(t,p,v,boost,reset)
   if(wing?.active){
     other.update(t,wing.p,wing.v,boost,!paired||id!==wing.transit||reset)
     parked.copy(wing.p)
     id=wing.transit
   }else if(other.live.value>.0)other.update(t,parked,null,0,reset)
   last=state?.transit
   paired=!!wing?.active
 }
}

const wake=/*glsl*/`
${pressureWave}
uniform vec4 wakeLine[${count}],escortLine[${count}];
uniform float waterEnergy,escortEnergy;
vec4 imprint(vec2 p,vec4 path[${count}]){
  float nearest=1.e6;
  vec4 result=vec4(0.);
  for(int i=1;i<${count};i++){
    vec4 a=path[i-1],b=path[i];
    vec2 ab=b.xy-a.xy;
    float c=clamp(dot(p-a.xy,ab)/max(.00001,dot(ab,ab)),.0,1.);
    vec4 q=mix(a,b,c);
    vec2 side=p-q.xy;
    float d2=dot(side,side);
    if(d2<nearest){
      nearest=d2;
      result=vec4(side,max(.0,tm-q.w),q.z);
    }
  }
  return result;
}
float energy(vec4 trail){
 return trail.w*smoothstep(.0,.076-.052*smoothstep(1.,1.63,trail.w),trail.z)*(1.-smoothstep(.177,1.141,trail.z));
}
float front(float gap,float age,float strength,float edge){
 return (gap-.178-age*(4.23+1.14*strength)-smoothstep(1.,1.61,strength)*(.41+1.17*smoothstep(.002,.116,age))+edge*.446)/(.84+1.61*age);
}
`

export const waterVertex=wake+/*glsl*/`
invariant gl_Position;
uniform float movingSurface;
float displacement(vec4 trail,float edge){
  float gap=length(trail.xy),strength=energy(trail);
  if(strength<=.003||gap>=12.)return 0.;
  float k=front(gap,trail.z,trail.w,edge);
  float lifted=exp(-k*k*6.91);
  float second=.37*exp(-pow(abs(k+.728)*3.27,2.));
  float trough=.42*exp(-pow(abs(k+.36)*2.67,2.));
  float furrow=.26*exp(-gap*gap*.374-trail.z*5.);
  return strength*(.213+.159*trail.w)*(lifted+second-trough-furrow)*(.86+.28*edge);
}
void main(){
  vec2 local=position.xz;
  // Snap to a fixed lattice in world space. The field follows the flown
  // track even when the camera circles around or the player stops.
  wp=vec3(local.x,0.,local.y);
  if(movingSurface>.5){
    wp.xz+=floor(rider.xz*8.+.5)*.125;
    vec4 trail=imprint(wp.xz,wakeLine);
    float gap=length(trail.xy);
    vec3 shock=surge(wp);
    wp.y+=shock.z*(.76+.113*cos(11.8*gap))*smoothstep(.0,.61,-high(wp.xz));
    if(gap<12.||escortEnergy>.001){
      float d=max(abs(local.x),abs(local.y));
      float amount=(1.-smoothstep(14.,31.,d))*smoothstep(.013,.47,-high(wp.xz));
      float edge=textureLod(farmland,wp.xz*.214+tm*vec2(.034,-.021),.41).g-.395;
      float wave=displacement(trail,edge);
      if(escortEnergy>.001)wave+=displacement(imprint(wp.xz,escortLine),edge);
      wp.y+=amount*min(1.16,wave);
    }
  }else{
    wp.xz+=cameraPosition.xz;
  }
  gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
}`

export const waterShader=wake+lanternLight+/*glsl*/`
${contact}
uniform sampler2D surfaceImage,ripples;
uniform float reflectionAmount;
uniform mat4 surfaceMatrix;
float sq(float v){return v*v;}
vec2 slopes(vec2 st,float phase){
  vec4 f=texture2D(ripples,st)-.5;
  return f.xy*cos(phase)+f.zw*sin(phase);
}
vec3 bed(vec2 p,vec2 slope,float depth,vec3 view,float lit){
  // Refract into the lake and re-sample the depth at the bottom intersection.
  vec3 dir=refract(-view,normalize(vec3(slope.x,1.,slope.y)),.7502);
  vec3 soil=texture2D(basin,uvAt(p)).rgb;
  float span=min(35.,depth/max(.49,-dir.y));
  vec2 sampleAt=p+dir.xz*span;
  float h=mix(depth,max(.0,-high(sampleAt)),.74*smoothstep(.05,1.17,depth));
  float sediment=texture2D(farmland,sampleAt*.028+slope*.24).r;
  float line=sin(h*2.5+soil.r*6.+sediment*2.);
  float bar=(.48+1.24*soil.b)*(1.274-.56*soil.g);
  float dunes=texture2D(farmland,sampleAt*.00522+.043*soil.gb).b-.142;
  float bankDetail=smoothstep(23.,218.,distance(cameraPosition,wp));
  h=max(.02,h*(.76+.25*bar)+(.26+.06*line)*line+(sediment-.392)*1.2+
      bankDetail*(.45+.87*smoothstep(1.,6.,h))*(2.7*dunes+.17*line));
  float path=h/max(.63,-dir.y);
  vec3 trans=exp(-vec3(.41,.21,.174)*path);
  vec3 caustic=texture2D(farmland,sampleAt*.073).rgb;
  vec3 grit=texture2D(meadow,sampleAt*.315).rgb;
  float sand=clamp(.22*grit.g+.44*caustic.r+.44*soil.b+.09*line+.087,0.,1.);
  vec3 stone=mix(vec3(.174,.172,.127),vec3(.566,.552,.404),sand);
  float light=clamp(1.-abs(dot(slope,vec2(5.,-11.))),.0,1.);
  stone*=.916+light*light*.098;
  float shore=smoothstep(.0,.61,depth+.31*(sediment-.349));
  stone*=mix(vec3(.38,.45,.426)+vec3(.296,.241,.246)*smoothstep(47.,434.,length(cameraPosition-wp)),vec3(1.),shore);
  stone*=.68+.41*smoothstep(.1,.68,soil.g+.23*sediment);
  float refraction=1.-smoothstep(.01,.061,abs(slopes(sampleAt*.262+.031*tm,tm*.926).x+.051*line));
  stone+=vec3(.039,.068,.056)*refraction*refraction*(1.-smoothstep(0.,4.,h))*smoothstep(.0,.227,depth)*lit;
  vec3 deep=vec3(.004,.09,.192);
  vec3 mid=mix(vec3(.023,.276,.297),deep,smoothstep(.57,11.3+soil.b*2.1,h));
  vec3 body=mix(mid,stone,trans);
  body=mix(body,vec3(.004,.062,.157),smoothstep(8.,44.,h)*.76);
  float runoff=(.5-soil.b)*.09+.055*(soil.g-.45);
  return body*(.447+.634*lit*lit+runoff+.22*dunes*bankDetail);
}
${rippleImpact}
vec3 reflected(vec3 v,vec3 n,float d,float depth,float lit){
  vec3 r=reflect(-v,n);
  vec3 unperturbed=vec3(-v.x,v.y,-v.z);
  vec3 sky=skyFill*mix(vec3(.296,.505,.688),vec3(.035,.202,.443),smoothstep(.0,.84,r.y));
  if(reflectionAmount>.0){
    float scale=mix(.43,.98,smoothstep(0.,.16,v.y))*(1.-.36*smoothstep(41.,940.,d));
    vec4 clip=surfaceMatrix*vec4(wp+(r-unperturbed)*(d*scale),1.);
    vec2 uv=clip.xy/clip.w*.5+.5;
    float edge=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));
    vec3 im=textureLod(surfaceImage,uv,0.).rgb;
    sky=mix(sky,min(im,vec3(1.27)),reflectionAmount*smoothstep(.002,.029,edge));
  }
  float h=max(0.,dot(r,normalize(sun)));
  sky+=keyLight*vec3(1.,.948,.844)*lit*(.28*pow(h,145.)+2.1*pow(h,3661.));
  return sky;
}
void main(){
  vec2 p=wp.xz;
  vec3 ray=wp-cameraPosition;
  float d=length(ray),depth=max(.0,-waterline(p,high(p)));
  vec3 v=-ray/d;
  float lit=texture2D(weather,uvAt(p)).r*sqrt(sunVisibility(wp));
  vec2 off=p-rider.xz;
  vec4 track=vec4(0.);
  if(waterEnergy>.001&&dot(off,off)<76000.)track=imprint(p,wakeLine);
  float age=track.z,gap=length(track.xy);
  float strength=energy(track);
  vec2 ortho=track.xy/max(.086,gap);
  float curtain=texture2D(farmland,p*.214+tm*vec2(.034,-.021)).g-.395;
  float crest=front(gap,age,track.w,curtain);
  float waves=exp(-sq(crest*3.93))+.47*exp(-sq((crest+.731)*4.78));
  float push=strength*waves;
  vec2 secondNormal=vec2(0.);
  float secondLight=0.;
  if(escortEnergy>.001&&dot(off,off)<76000.){
    vec4 pair=imprint(p,escortLine);
    float separation=length(pair.xy);
    float peak=front(separation,pair.z,pair.w,curtain);
    float wave2=exp(-sq(peak*3.93))+.47*exp(-sq((peak+.731)*4.78));
    float energy2=energy(pair);
    secondNormal=pair.xy/max(.086,separation)*energy2*(wave2*.206*sin(peak*12.4)+.051*exp(-abs(peak)*.617)*cos(peak*11.71));
    push=min(2.04,push+wave2*energy2);
    secondLight=pair.w*exp(-2.8*separation*separation-11.1*pair.z);
  }
  mat2 rot=mat2(.766,.643,-.643,.766);
  vec2 s=slopes(p*.079+tm*vec2(-.009,-.038),tm*1.43)*.039;
  s+=rot*slopes(rot*p*.291-tm*vec2(.069,.087),tm*2.31)*.021;
  s+=slopes(p*.845+tm*vec2(-.079,-.171),tm*3.61)*.017;
  // Gravity waves stretch into long, clean reflections, while the shorter
  // capillary band disappears below the projected footprint of the pixel.
  vec2 uv=p*vec2(.178,.697);
  uv.y+=.072*sin(p.x*1.27+tm*.62)+.067*cos(p.y*1.14+p.x*.94);
  float f=p.y+.47*sin(.73*p.x+.31*p.y)+.073*cos(p.x*1.87+tm);
  float phase=f*10.17+tm*5.33;
  float freq=1.-smoothstep(1.5,4.3,fwidth(phase));
  float breeze=.78+.19*sin(f*.17+p.x*.071-tm*.63);
  vec2 transverse=slopes(uv+tm*vec2(-.019,-.228),tm*.71);
  s+=vec2(.061,.11)*transverse*breeze;
  s+=vec2(.07,1.)*(.016*sin(phase)+.0079*sin(f*17.93+p.x*.71+tm*3.96))*freq*breeze;
  s+=vec2(.38,.93)*(.0076*cos(dot(p,vec2(1.47,5.02))+tm*4.13)+.0048*sin(f*3.38+tm*3.75));
  s+=vec2(.872,.488)*sin(dot(vec2(.94,.522),p)-tm*3.08)*.0057;
  s+=vec2(.341,.94)*sin(dot(vec2(.66,1.846),p)-tm*4.4)*.00439;
  s+=vec2(-.881,.469)*sin(dot(vec2(-2.32,1.267),p)-tm*5.14)*.00362;
  s*=.72+.23*smoothstep(.0,4.,depth)+.12*sin(dot(p,vec2(.109,.057))-tm*.81);
  s*=1.-.784*smoothstep(22.,439.,d);
  float windLine=sin(dot(p,vec2(.474,.176))+sin(p.y*.614)+tm*.71);
  s+=vec2(.00195*windLine,.0026*sin(windLine*1.6+p.y*.09+tm*.9))*(1.-smoothstep(74.,1352.,d));
  // Resolve bands of wind across the lake from the sky, after the
  // centimetre-scale ripples have faded below a pixel. Reuse the same
  // directional spectrum, filtered according to distance.
  float airborne=smoothstep(96.,470.,d)*smoothstep(.033,.31,v.y);
  vec2 windward=rot*p;
  vec2 stretch=slopes(windward*vec2(.00121,.00364)+tm*vec2(.000071,-.000241),tm*.215);
  vec2 crosswind=slopes(p*vec2(.00219,.0103)+stretch.xy*.018+vec2(.00062,-.00118)*tm,tm*.527);
  s+=airborne*(rot*stretch*.0134+crosswind*.0087);
  s*=.53+.56*smoothstep(.0,1.65,depth);
  s+=ortho*strength*(waves*.206*sin(crest*12.4)+.051*exp(-abs(crest)*.617)*cos(crest*11.71));
  vec3 shock=surge(wp);
  s+=transverse*push*.182+shock.xy*.376+secondNormal;
  s+=off/(length(off)+.1)*exp(-length(off)*.62)*sin(length(off)*6.5-tm*3.6)*.081*(1.-smoothstep(.91,4.8,rider.y));
  float rings=0.;
  if(weatherFront.z>0.&&d<52.){
    vec3 nearDrop=rainRing(p*1.63,weatherSurface.w*1.42);
    vec3 fineDrop=rainRing(rot*p*2.63+vec2(.81,.63),weatherSurface.w*1.86);
    vec3 drop=nearDrop+.73*vec3(fineDrop.xy*rot,fineDrop.z);
    drop*=weatherFront.z*exposedToSky(wp)*(1.-smoothstep(11.,36.,d));
    s+=drop.xy*.076;
    rings=drop.z;
  }
  vec3 n=normalize(vec3(s.x,1.,s.y));
  float cosine=clamp(dot(n,v),.0,1.);
  float fresnel=.024+.875*pow(1.-cosine,4.81)+airborne*.024;
  vec3 water=bed(p,s,depth,v,lit)*surfaceLight;
  water*=.994+dot(s,vec2(.76,1.04));
  vec3 sky=reflected(v,n,d,depth,lit);
  vec3 color=mix(water,sky,fresnel);
  float gust=clamp(.527+stretch.y*1.9+.41*crosswind.y,.0,1.);
  color*=1.+airborne*(gust-.5)*.091;
  float glitter=pow(max(0.,dot(reflect(-v,n),normalize(sun))),6400.);
  color+=keyLight*vec3(1.94,1.751,1.59)*glitter*lit;
  float shallow=exp(-depth*1.5);
  float shade=texture2D(treeCover,uvAt(p)).r;
  vec2 stepUV=vec2(16.,0.);
  float bank=max(max(high(p+stepUV),high(p-stepUV)),max(high(p+stepUV.yx),high(p-stepUV.yx)));
  float scar=smoothstep(2.,19.,bank);
  float enclosed=1.-smoothstep(-811.,-281.,p.y);
  float basinLight=texture2D(weather,uvAt(p)).g;
  color*=mix(vec3(.59,.694,.772),vec3(1.),basinLight);
  color*=mix(vec3(1.),vec3(.53,.581,.735),max(scar,.58*enclosed)*(.49+.48*exp(-depth*.128)));
  color*=1.-shade*.53*shallow;
  float foam=texture2D(farmland,vec2(p.x-p.y,p.x+p.y)*.21+tm*.016).r;
  float rim=abs(depth-.049-.032*sin(dot(p,vec2(.868,.614))+tm*1.61)-s.x-.054*(foam-.395));
  color+=surfaceLight*vec3(.069,.103,.11)*exp(-rim*42.)*(.65+.33*windLine)*(1.-smoothstep(27.,214.,d));
  color+=surfaceLight*vec3(.151,.163,.172)*exp(-rim*74.)*smoothstep(.307,.62,foam)*(1.-smoothstep(12.,47.,d));
  float froth=smoothstep(.041,.187,abs(s.x+s.y)+.15*curtain+.076*(foam-.33));
  color+=surfaceLight*vec3(.432,.699,.827)*push*(.156+.8*froth)*(.84+curtain+.63*foam);
  color+=shock.z*(.346+.53*froth+foam*.33)*vec3(.34,.714,1.04);
  color+=vec3(.027,.155,.33)*track.w*exp(-2.8*gap*gap-11.1*age);
  color+=vec3(.029,.31,.182)*secondLight;
  float nearShade=contactShadow(wp,.000157);
  color*=mix(vec3(.486,.614,.728),vec3(1.),nearShade+.46*(1.-nearShade)*fresnel)*shadow();
  color+=skyFill*vec3(.078,.099,.122)*rings;
  color+=lampReflection(wp,v,n,tm);
  // The reflected image already contains aerial perspective.
  gl_FragColor=vec4(mix(air(color,-v,d),color,.81*fresnel*reflectionAmount),1.);
}
`
