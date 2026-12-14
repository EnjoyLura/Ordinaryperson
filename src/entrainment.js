import * as T from 'three'
import {solarUniforms} from './daylight.js'
import {seed} from './flora-shapes.js'

// Particles keep their birth position and velocity in world coordinates.
// A brief axial jet picks them up, two counter-rotating vortices fold them
// into the wake, then drag and gravity return them to the ground.
const vertex=/*glsl*/`
attribute vec4 root,travel,info,dye;
uniform float windTime;
varying vec4 vPaint;
varying vec3 vNormal,vWorld;
varying vec2 vDrop;
varying float age;
varying vec2 vFocus;
vec3 varied(float instance){
  vec3 p=fract(instance*vec3(.1031,.11369,.13787));
  p+=dot(p,p.zyx+31.32);
  return fract((p.xxy+p.yzz)*p.zyx);
}
mat2 turn(float a){
  vec2 d=vec2(cos(a),sin(a));
  return mat2(d.x,d.y,-d.y,d.x);
}
void main(){
  float t=windTime-root.w;
  float r=info.y,k=info.z;
  float branch=mod(float(gl_InstanceID),float(FAN));
  vec3 salt=varied(float(gl_InstanceID)+11.3);
  bool plume=branch>.5;
  float span=dye.w;
  if(t<.0||t>=span){gl_Position=vec4(2.,2.,2.,1.);return;}
  age=t/span;
  float force=travel.w,velocity=travel.z;
  vec2 dir=travel.xy,right=vec2(-dir.y,dir.x)*info.x;
  bool ring=info.w<.0;
  float lift=max(0.,info.w);
  float pace=smoothstep(15.,205.,velocity);
  float drive=smoothstep(14.,128.,velocity);
  if(plume&&!ring&&(drive<.012||t>.9)){gl_Position=vec4(2.,2.,2.,1.);return;}
  float spin=.36+4.6*r+14.5*k;
  float e=1.-smoothstep(.087,.39,t);
  float caught=ring?0.:smoothstep(.27,.61,r);
  float turnRate=9.71+velocity*(.048+.055*k);
  float angle=min(8.42,t*turnRate)+1.44*k-.82+.38*cos(14.9*r);
  float radius=(.33+.38*r+.26*k+.287*lift)*force;
  float rate=1.-exp(-27.*t);
  float fall=1.-exp(-5.3*t);
  float funnel=radius*rate*(sin(angle)*(.672+.386*r)+.33);
  float column=(.715-.32*cos(angle))*lift+.58+.56*k;
  float up=rate*force*column+.49*radius*rate*(.71-cos(angle));
  #ifdef SPRAY
    float drag=4.57;
    float fraction=mix(.29+.393*k,.807+.17*k,caught);
    float drift=(.51+4.4*k)*fall*force;
    float ballistic=force*(1.36+2.76*r)*fall-10.1*t*t;
    float size=(.0061+.0153*r*r+.0047*k)*(.711+force*.36);
  #else
    float drag=3.62;
    float fraction=mix(.318+.419*k,.864+.121*k,caught);
    float drift=(.52+3.93*k)*fall*force;
    float ballistic=force*(1.79+3.63*r)*fall-2.65*t*t;
    float size=(.058+.061*k+.038*r)*(.742+.314*force);
  #endif
  float along=velocity*fraction*(1.-exp(-t*drag))/drag;
  float lateral=ring?drift:mix(drift,funnel-.531*rate+t*(2.1*r-.5),caught*e);
  float climb=mix(ballistic,up+1.94*t,caught*e);
  if(ring){climb+=.96*fall;lateral*=.31;}
  // Each metre of ground contributes a tight spiral, an outward rolling
  // crest and a high, softer crown. Their motion stays in world space:
  // banking, a reverse view or a camera orbit reveals the same plumes.
  if(plume){
    float wind=ring?1.:drive;
    float rush=clamp(velocity/183.,.36,1.76);
    float tau=t*mix(1.,rush,.79);
    float spread=1.-exp(-tau*(12.+8.*salt.x));
    float dragTime=1.-exp(-t*(3.92+salt.z*.96));
    float curl=(1.-exp(-tau*8.26))*(2.1+salt.x*2.5);
    float spin0=k*5.19+info.x*root.w*2.9;
    float ripple=sin(spin0+angle*.36+root.z*.14);
    float peak=.76+.24*ripple;
    float kick=force*(.37+.63*wind);
    float rim=branch<1.5?1.:0.;
    float scatter=(1.3+salt.x*6.64)*(.73+.27*peak);
    float sky=(2.6+6.28*salt.y+.61*lift);
    float swirl=sin(curl+.74*ripple);
    float vane=mix(.54,1.09,salt.z);
    float fraction=mix(.453,.934,salt.z)+.101*rim+.062*ripple;
    along=velocity*fraction*dragTime/(3.92+.96*salt.z);
    lateral=(scatter+rim*(1.04+1.61*swirl)+ripple*.87)*kick*spread;
    lateral-=smoothstep(.067,.194,tau)*kick*(1.72+2.11*rim);
    climb=(sky*(.77+.29*peak)+.38*sin(spin0))*kick*spread;
    climb+=kick*(.81+.99*vane)*spread*(-cos(curl+.41*ripple)+.14);
    climb+=lift*.29*spread*force;
    if(ring){
      along=drift*(1.28+1.56*salt.y);
      lateral*=.43;
    }
    #ifdef SPRAY
      climb-=15.8*t*t;
      size=(.007+.022*salt.z*salt.z+.009*r)*(.6+.56*kick);
      if(branch>2.5){
        size*=.49;
        lateral*=1.28;
      }
    #else
      climb-=7.93*t*t;
      size=(.064+.11*salt.z*salt.z+.033*k)*(.74+.41*kick);
      angle+=salt.x*5.1;
      spin+=salt.y*6.28;
    #endif
    size*=smoothstep(.0,.51,wind)*(1.-smoothstep(.29,.86,t));
  }
  vec3 p=root.xyz;
  p.xz+=dir*along+right*lateral;
  p.y+=climb;
  vec3 normalLocal=normal;
  vec3 offset=position;
  vec3 eye=cameraPosition-p;
  float distanceEye=length(eye);
  float near=smoothstep(.28,1.34,distanceEye);
  vFocus=vec2(smoothstep(.36,2.25,distanceEye),branch);
  size*=sqrt(near)*(1.-smoothstep(.62,.995,age))*smoothstep(.0,.017,t);
  #ifdef SPRAY
    if(p.y<-.026){gl_Position=vec4(2.,2.,2.,1.);return;}
    vec3 forward=normalize(vec3(dir.x,0.,dir.y)+vec3(.0,.061,.0));
    vec3 lateralAxis=vec3(right.x,.0,right.y);
    vec3 unit=vec3(0.,1.,0.);
    float stretch=1.+pace*e*(plume?2.32+5.81*salt.x:2.22+2.49*k);
    vec3 streak=normalize(forward+unit*(.17-.441*cos(angle)*e)+lateralAxis*.592*sin(angle));
    if(plume)streak=normalize(forward+unit*(.18+salt.y*.46-.45*t)+lateralAxis*(.19+.38*salt.x));
    vec3 aim=normalize(eye);
    vec3 x=normalize(cross(aim,streak)+vec3(.00001));
    vec3 y=cross(aim,x);
    float edge=1.-abs(dot(aim,streak));
    vDrop=position.xy;
    offset=x*position.x+y*position.y*mix(1.,stretch,.39+.61*edge);
    normalLocal=normalize(aim*.71+x*position.x+y*position.y);
  #else
    vDrop=vec2(position.x+.5,position.z);
    mat2 a=turn(spin+t*(7.+16.*k));
    mat2 b=turn(k*3.41+info.x*angle+t*9.);
    mat2 c=turn(1.2*sin(17.*t+spin));
    offset.xy=a*offset.xy;offset.yz=b*offset.yz;offset.xz=c*offset.xz;
    normalLocal.xy=a*normalLocal.xy;normalLocal.yz=b*normalLocal.yz;normalLocal.xz=c*normalLocal.xz;
    p.xz+=right*.32*sin(spin+t*7.)*fall;
  #endif
  p+=offset*size;
  vNormal=normalLocal;
  vWorld=p;
  vPaint=vec4(dye.rgb,near);
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}
`
const fragment=/*glsl*/`
${solarUniforms}
varying vec4 vPaint;
varying vec3 vNormal,vWorld;
varying vec2 vDrop;
varying float age;
varying vec2 vFocus;
void main(){
  vec3 view=normalize(cameraPosition-vWorld);
  vec3 n=normalize(vNormal);
  float v=abs(dot(view,n));
  float turn=abs(dot(n,uSun));
  float flash=pow(max(.0,dot(normalize(view+uSun),n)),17.);
  #ifdef SPRAY
    float len=dot(vDrop,vDrop);
    if(len>1.)discard;
    float rim=smoothstep(.128,.737,len);
    float edge=exp(-7.*(vDrop.x+.36)*(vDrop.x+.36)-2.7*abs(vDrop.y-.267));
    vec3 drop=mix(vec3(.08,.328,.562),vec3(.794,1.007,1.19),rim*.137+.70*turn);
    drop=drop*(.62*skyFill+.54*keyLight)+vec3(.039,.163,.296)*(1.-age);
    float fleck=pow(max(.0,.5+.48*vDrop.y-.14*vDrop.x),9.);
    drop+=(flash+fleck)*(.093*skyFill+2.41*keyLight);
    drop+=keyLight*(.192+1.82*edge)+skyFill*.119*edge;
    float fine=vFocus.y>2.5?.72:1.;
    gl_FragColor=vec4(drop,(.33+.41*edge+.207*turn)*(1.-smoothstep(.073,1.,len))*vPaint.w*fine);
  #else
    vec3 light=skyFill*.581+vec3(.201,.186,.167)+keyLight*(.42+.515*turn);
    float glow=pow(max(0.,dot(view,-uSun)),3.);
    float anatomy=clamp(vDrop.x,0.,1.);
    float vein=exp(-abs(vDrop.y)*34.)*(1.-.79*anatomy);
    float ribs=cos((abs(vDrop.y)+.1)*71./(.67+anatomy))*(1.-smoothstep(.002,.04,fwidth(vDrop.y)));
    vec3 tint=mix(vPaint.rgb*vec3(.43,.204,.258),vPaint.rgb,smoothstep(.03,.87,anatomy));
    vec3 c=tint*(light+keyLight*(.26*glow+.14*(1.-v)))*(.89+.23*abs(vDrop.y)+.04*ribs);
    c+=keyLight*(.32*vein+flash*.172+.046*anatomy*anatomy);
    gl_FragColor=vec4(c,1.);
  #endif
}
`
function petal(){
 const p=[],index=[]
 for(let i=0;i<=6;i++){
   const u=i/6
   for(let j=-2;j<=2;j++){
     const w=j*.5
     const z=w*(.019+.301*Math.sin(Math.PI*u*.838)**.73)
     const x=-.5+u-.124*u**8*w**4-.067*u**12*(1-Math.abs(w))**4
     p.push(x,.179*w*w*(.38+.62*u)+.059*Math.sin(u*5.92+w)-.092*Math.sin(u*3.14),z)
     const k=p.length/3-1
     if(i&&j>-2)index.push(k-6,k-1,k,k-6,k,k-5)
   }
 }
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(p,3))
 geo.setIndex(index)
 geo.computeVertexNormals()
 return geo
}
function makeCloud(scene,uniforms,water,capacity){
 const shape=water?new T.PlaneGeometry(2,2):petal()
 const g=new T.InstancedBufferGeometry()
 g.setIndex(shape.index)
 for(const a of ['position','normal'])g.setAttribute(a,shape.attributes[a])
 const fan=water?4:3
 const data=new T.InstancedInterleavedBuffer(new Float32Array(capacity*16),16,fan)
 data.setUsage(T.StreamDrawUsage)
 for(const [i,name]of ['root','travel','info','dye'].entries())g.setAttribute(name,new T.InterleavedBufferAttribute(data,4,i*4))
 const mat=new T.ShaderMaterial({uniforms,defines:water?{SPRAY:1,FAN:fan}:{FAN:fan},
   vertexShader:vertex,fragmentShader:fragment,side:water?T.FrontSide:T.DoubleSide,
   transparent:water,depthWrite:!water,forceSinglePass:true})
 const m=new T.Mesh(g,mat)
 m.name=water?'卷浪 · 飞沫':'卷花 · 花瓣'
 m.frustumCulled=false;m.visible=false
 if(water)m.renderOrder=9
 scene.add(m)
 let cursor=0,live=-1,sent=0
 // A frame can add hundreds of particles. Only the newly written tail of
 // the ring (and its head on wrap) changes. Keep pending ranges until the
 // renderer actually consumes them, even if a frame skips the particle pass.
 data.onUpload(()=>{sent=cursor;data.clearUpdateRanges()})
 function reset(){
   live=-1;cursor=sent=0
   data.clearUpdateRanges()
   m.visible=false;g.instanceCount=0
 }
 return {
   mesh:m,array:data.array,
   put(time,life){
     live=Math.max(live,time+life)
     return 16*(cursor++%capacity)
   },
   upload(t){
     if(t>live)return reset()
     m.visible=cursor>0
     g.instanceCount=Math.min(cursor,capacity)*fan
     if(sent===cursor)return
     const begin=sent%capacity,count=cursor-sent
     data.clearUpdateRanges()
     if(count<capacity){
       const first=Math.min(count,capacity-begin)
       data.addUpdateRange(16*begin,16*first)
       if(first<count)data.addUpdateRange(0,16*(count-first))
     }
     data.needsUpdate=true
   },
   reset,
   dispose(){scene.remove(m);mat.dispose();g.dispose()}
 }
}
export function entrainment(scene,uniforms){
 const petals=makeCloud(scene,uniforms,false,11264),drops=makeCloud(scene,uniforms,true,16384)
 const random=seed(412350)
 const palette=[0xfff0df,0xff5d8c,0xf83869,0xffb21c,0xa974ff,0xfffbfd,0xff97b9,0x86b14d,0xb6ca53].map(c=>new T.Color(c))
 function emit(wet,x,y,z,t,dx,dz,speed,force,side,r,lift,hue,shade){
   const duration=wet?.413+.347*random():.924+.622*random()
   const cloud=wet?drops:petals,a=cloud.array,i=cloud.put(t,duration)
   const id=hue<0?7+(random()>.5):random()<.416?Math.floor(7*random()):hue<.28?4:hue<.59?1:hue<.75?5:3
   const c=palette[id],light=(.71+.721*random())*(.46+.54*shade)
   a[i]=x;a[i+1]=y;a[i+2]=z;a[i+3]=t
   a[i+4]=dx;a[i+5]=dz;a[i+6]=speed;a[i+7]=force
   a[i+8]=side;a[i+9]=r;a[i+10]=random();a[i+11]=lift
   a[i+12]=c.r*light;a[i+13]=c.g*light;a[i+14]=c.b*light;a[i+15]=duration
 }
 return {petals,drops,emit,reset(){drops.reset();petals.reset()},
   update(t){petals.upload(t);drops.upload(t)},dispose(){petals.dispose();drops.dispose()}}
}
