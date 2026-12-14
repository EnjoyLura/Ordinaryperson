import * as T from 'three'
import {clamp,ease} from './world.js'
const vec=()=>new T.Vector3()
const add={transparent:true,depthTest:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,forceSinglePass:true}
// Scrolls of qi at the feet have their own local frame. They never inherit
// horizontal trail history when the rider brakes, turns or teleports.
function stillLight(scene,uniforms){
 const geo=new T.PlaneGeometry(1,1,90,8)
 const material=new T.ShaderMaterial({...add,uniforms,vertexShader:`
   uniform float clock;
   varying vec3 u;
   void main(){
     float id=float(gl_InstanceID), k=uv.x, edge=uv.y*2.-1.;
     float w=mod(id,2.), h=clock*(1.56-.137*id)+id*2.621;
     float arc=k*(4.3+.27*id)+h;
     float tap=sin(k*3.141592);
     float r=.188+.47*k+.071*sin(arc*2.+id);
     float y=.016-.19*tap+.16*sin(arc+.8*id)+k*k*(.13+.24*w)+.074*sin(h);
     float width=mix(.039,.012,w)*pow(max(.0001,tap),.65)*edge;
     r+=width*.8;
     vec3 p=vec3(cos(arc)*r,y+width,sin(arc)*r)+vec3(0.,.045,0.);
     gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
     u=vec3(edge,tap,id);
   }`,fragmentShader:`
    varying vec3 u;
    uniform vec3 tint;
    uniform float still,clock;
    void main(){
      float core=exp(-45.*u.x*u.x), edge=exp(-2.7*u.x*u.x);
      float shine=.56+.36*cos(3.2*clock+u.z+u.y*4.);
      gl_FragColor=vec4(tint+core*(vec3(.21)+.28*tint),(.44*edge+.98*core)*shine*still*u.y);
    }`})
 const wisps=new T.InstancedMesh(geo,material,5)
 wisps.frustumCulled=false;scene.add(wisps)
 return wisps
}
// The length of light drawn into the body is driven by the same continuous
// form parameter as the edge that recedes down the blade. Reversing the
// transition retraces the current arc, even between two rendered frames.
function transfigure(scene,uniforms){
 const g=new T.PlaneGeometry(1,1,72,4)
 const mat=new T.ShaderMaterial({...add,uniforms,vertexShader:`
   uniform float form,clock;
   varying vec3 strip;
   void main(){
     float j=float(gl_InstanceID),s=uv.x,w=uv.y*2.-1.;
     float radius=sin(form*3.141593);
     if(j>6.5){
       // Two strands lift from each vanishing tip. Their starting point
       // follows the blade's clip threshold and its changing model scale.
       float along=mod(j,2.)*2.-1.,hand=mod(floor(j*.5),2.)*2.-1.;
       float cut=max(0.,1.097-1.19*smoothstep(.075,.798,form));
       float reach=min(cut/.51,along>0.?1.84:1.827)*(1.-.35*smoothstep(.11,.78,form));
       float u=s,light=1.,phase=j*2.39996;
       float size=mix(.041,.011,.5+.5*hand);
       if(j>10.5){
         // Small separated highlights travel with the same sweep, never
         // persisting as ambient dust after the change of form.
         float seed=fract(.618034*j);
         float point=fract(form*(1.12+.49*seed)+seed);
         u=point+(s-.5)*(.013+.061*seed);
         light=1.83*smoothstep(0.,.13,point)*(1.-smoothstep(.71,1.,point));
         size=.006+.027*seed;
       }
       float a=phase+.41*clock+3.7*u+.17*sin(phase+u*6.);
       float arch=sin(3.141593*u);
       vec3 p=vec3(hand*(.287+.113*sin(a))*arch,
         -.077*radius+u*(1.29+.32*radius)-.161*arch,
         reach*along*(1.-u)*(1.-u)-.31*u+.17*sin(a)*arch);
       if(j>10.5)p+=.174*arch*vec3(cos(a),sin(phase),sin(a));
       float d=w*size*sin(s*3.141593);
       p+=vec3(d,.74*d,hand*d);
       gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
       float pulse=.76+.51*cos(20.*u-22.*form+phase);
       float path=j>10.5?sin(3.14159*s):.37+.63*sin(3.14159*u);
       strip=vec3(w,s,pulse*light*path*radius*(1.-smoothstep(.59,.866,form)));
       return;
     }
     float t=clamp(1.55*form-.53+.69*s-.027*j,0.,1.);
     float lift=smoothstep(.06,.87,t);
     float phase=t*8.69+2.39996*j+clock*.7+sin(4.17*t+j)*.46;
     float r=(.18+.074*j+.24*sin(3.14159*t))*(1.-.43*lift);
     float edge=w*mix(.091,.017,mod(j,2.))*sin(s*3.14159);
     float z=(2.*mod(j,2.)-1.)*(1.8-1.47*t);
     vec3 p=vec3((r+edge)*cos(phase),-.071+2.35*lift+edge,(r+edge)*sin(phase));
     p.z-=.47*lift;
     p=mix(vec3(.39*edge,-.026+edge,z),p,smoothstep(.0,.48,t));
     gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
     strip=vec3(w,s,sin(s*3.14159)*radius*radius*(.48+.52*sin(3.14159*t)));
   }`,fragmentShader:`
   uniform vec3 tint;
   varying vec3 strip;
   void main(){
     float k=strip.x*strip.x,core=exp(-37.*k);
     gl_FragColor=vec4(tint*(.92+.51*core)+vec3(.42,.53,.52)*core,
       (.52*exp(-2.6*k)+.85*core)*strip.z);
   }`})
 const light=new T.InstancedMesh(g,mat,33)
 light.visible=false;light.frustumCulled=false;scene.add(light)
 return light
}
export function createTrail(scene,other=false){
 const rings=121,count=other?12:14,N=rings*count*2
 const geom=new T.BufferGeometry(),verts=new T.BufferAttribute(new Float32Array(3*N),3)
 const uv=[],indices=[]
 // The width modulation and the distance envelopes stay fixed on each
 // strand. Sample them once on the same 121 rings as the moving ribbon.
 const weave=new Float64Array(rings*count),swell=new Float64Array(rings),tip=new Float64Array(rings)
 const phaseBase=new Float64Array(count)
 for(let i=0;i<rings;i++){
   const u=i/(rings-1)
   swell[i]=.56+.74*ease(.025,.4,u)
   tip[i]=ease(.02,.094,u)
 }
 for(let j=0;j<count;j++)for(let i=0;i<rings;i++){
    const wave=Math.sin(i/(rings-1)*6.1+j)
    weave[j*rings+i]=.24+.53*wave*wave
    const a=(j*rings+i)*2
    uv.push(-1,i/(rings-1),j,1,i/(rings-1),j)
    if(i>0)indices.push(a-2,a-1,a,a,a-1,a+1)
 }
 geom.setAttribute('position',verts);geom.setAttribute('strip',new T.Float32BufferAttribute(uv,3));geom.setIndex(indices)
 const uniforms={form:{value:0},speed:{value:0},still:{value:0},strength:{value:0},clock:{value:0},tint:{value:new T.Vector3(...(other?[.046,1.52,.69]:[.018,.41,1.65]))},amp:{value:1}}
 const veil=stillLight(scene,uniforms)
 const change=transfigure(scene,uniforms)
 const trail=new T.Mesh(geom,new T.ShaderMaterial({...add,uniforms,
   ...(other?{defines:{CELADON:1},blending:T.NormalBlending,premultipliedAlpha:true}:{}),vertexShader:`
   attribute vec3 strip;varying vec3 u;varying float zEye;
   void main(){
     u=strip;
     vec4 eye=viewMatrix*vec4(position,1.);
     zEye=-eye.z;
     gl_Position=projectionMatrix*eye;
   }`,
 fragmentShader:`
   varying vec3 u;varying float zEye;uniform vec3 tint;uniform float strength,clock,amp,speed;
   void main(){
     float x=abs(u.x),y=u.y,id=u.z;
     float fade=(1.-smoothstep(.044,.99,y))*smoothstep(-.03,.021,y);
     fade*=1.-smoothstep(.2,.94,y)*.32;
     // The wake can cross the follow camera on rapid terrain changes.
     // Fade those nearby segments before they cover the entire image.
     fade*=mix(1.,smoothstep(1.16,5.94,zEye),smoothstep(.16,.78,speed));
     float alpha=exp(-x*x*(id<.5?4.:2.7));
     float axial=y*2.45-clock*2.61;
     float pitch=clock*8.3-76.*y+id;
     float fire=sin(35.*axial+sin(pitch*1.17)+u.x*3.1+.83*id);
     float noise=sin(124.*y-clock*19.+id+u.x*2.)*.12+sin(47.*y-clock*12.+u.x+id)*.14+.93;
     float shear=sin(6.2831*axial+1.94*id+u.x*.877+fire*.16);
     float wave=max(0.,sin(pitch-.91*fire+.693*u.x));
     float jet=speed*smoothstep(.0,.036,y);
     noise*=1.+jet*(.15*shear+.19*fire+.26*wave*wave-.12);
     vec3 col=tint*.64+vec3(.24,.47,.52)*(1.-x);
     if(id<.5){
       col=tint*(.58-.164*jet);
       alpha*=1.-jet*(.13+.13*shear);
     }
     else if(id<1.5)col=mix(tint*.75,vec3(1.18,2.,2.8),(.24+.48*noise)*(1.-x));
     else if(id<3.5)col=tint*(.39+.17*jet*shear);
     else if(id>9.5){
       float pulse=pow(max(.0,sin(12.6*axial+id*3.73)),3.);
       fade*=jet*max(0.,.2+.61*pulse+.25*shear);
       col=mix(tint,vec3(1.09,1.81,2.03),.44*wave);
     }
     else {
       float turn=sin(id*4.1+y*10.-2.*clock);
       fade*=.11+.54*turn*turn+jet*(.21+.225*wave);
       col=mix(tint,vec3(1.33,1.69,1.85),.39*abs(sin(id)));
     }
     float power=alpha*fade*strength*amp;
     #ifdef CELADON
       // Keep the turquoise body and a pale jade core distinct, including
       // against bright surfaces where additive-only ribbons bleach white.
       float heart=1.-smoothstep(.03,.87,x);
       vec3 celadon=mix(vec3(.014,.691,.434),vec3(.092,1.58,.813),heart);
       if(id<.5)celadon*=.56+.14*shear;
       else if(id<1.5)celadon=mix(vec3(.066,1.19,.691),vec3(.842,2.17,1.65),heart);
       else if(id<3.5)celadon*=.391+.13*jet*shear;
       else celadon=mix(celadon,vec3(.461,1.71,1.04),.31+.28*wave);
       float absorption=clamp(power*(id<.5?.51:.32),.0,.86);
       gl_FragColor=vec4(celadon*noise*power,absorption);
     #else
       gl_FragColor=vec4(col*noise,power);
     #endif
   }`}))
 trail.frustumCulled=false;scene.add(trail)
 const spark=new T.Mesh(new T.PlaneGeometry(1,1),new T.ShaderMaterial({
   ...add,uniforms,vertexShader:`
    varying vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
   fragmentShader:`
    varying vec2 v;uniform vec3 tint;uniform float strength;
    void main(){
      float z=dot(v,v),w=exp(-6.1*z)+.87*exp(-36.*z);
      vec3 col=tint*.78*w+(vec3(.81)+.93*tint)*exp(-109.*z);
      gl_FragColor=vec4(col,strength);
    }`
 }))
 spark.frustumCulled=false;scene.add(spark)
 const gen=new T.BufferGeometry(),amount=other?23:64,xyz=new T.BufferAttribute(new Float32Array(amount*3),3),sizes=new T.BufferAttribute(new Float32Array(amount),1)
 gen.setAttribute('position',xyz);gen.setAttribute('size',sizes)
 const flakes=new T.Points(gen,new T.ShaderMaterial({...add,uniforms,
 vertexShader:`attribute float size;varying float v;void main(){vec4 q=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*q;
   gl_PointSize=clamp(size*106./(-q.z),1.,18.);v=size;}`,
 fragmentShader:`uniform vec3 tint;uniform float strength,amp;varying float v;void main(){
    vec2 p=abs(gl_PointCoord-.5)*2.;
    float f=exp(-5.*dot(p,p))+.55*max(0.,1.-p.x-p.y);
    gl_FragColor=vec4((tint*1.61+vec3(.49,.66,.56))*f,clamp(v*1.55,0.,1.)*strength*amp);
 }`}))
 flakes.frustumCulled=false;scene.add(flakes)
 const samples=[],right=vec(),up=vec(),back=vec(),b=vec(),p=vec(),a=vec(),q=vec(),r=vec(),dp=vec()
 const seeds=Array.from({length:amount},(_,i)=>[(i*.61803)%1,Math.sin(i*124.25),Math.sin(i*85.2+.7),Math.sin(i*87.48)])
 const line=Array.from({length:rings},vec)
 return function(t,dt,root,camera,flight,speed,boost,enabled=true,gold=false,state=null){
   const grounded=state?.gait?.weight||0
   if(grounded>=.999)enabled=false
   const air=1-grounded
   const idle=(state?.hover||0)*air, travel=(state?.dive??flight)*air
   uniforms.form.value=flight+(1-flight)*ease(0,.83,grounded)
   change.visible=enabled&&uniforms.form.value>.007&&uniforms.form.value<.993
   if(change.visible){change.position.copy(root.position);change.quaternion.copy(root.quaternion)}
   veil.visible=enabled&&idle>.015
   trail.visible=enabled&&(speed>.008 || travel>.06 || flight<.96)
   flakes.visible=enabled&&speed>.32
   spark.visible=false
   if(veil.visible){veil.position.copy(root.position);uniforms.still.value=idle}
   uniforms.clock.value=t
   uniforms.speed.value=.55*boost+.45*speed
   if(!enabled){samples.length=0;return}
   if(!other)uniforms.tint.value.set(...(gold?[1.35,.58,.08]:[.018,.41,1.65]))
   if(!trail.visible){samples.length=0;return}
   const rot=root.quaternion
   right.set(1,0,0).applyQuaternion(rot);up.set(0,1,0).applyQuaternion(rot);back.set(0,0,1).applyQuaternion(rot)
   b.copy(root.position).addScaledVector(back,.677-.371*travel).addScaledVector(up,-.037+1.054*travel)
   let strength=.22*(1-flight)+.72*speed+.19*boost+.23*travel
   const distance=camera.position.distanceTo(root.position),film=state?.film
   let glow=ease(17,63,distance)
   if(film!=null){
     strength*=.52+.29*boost
     if(state.shot===7||state.shot===8)glow=Math.max(glow,ease(30.8,31.49,film))
     if([1,3,4,6,9,10,11,12].includes(state.shot))strength*=state.shot===4?.26:.43
   }
   uniforms.strength.value=strength*air;uniforms.amp.value=other?.861:1
   if(travel>.58&&glow>.02&&strength>.005){
     spark.visible=true
     spark.position.copy(root.position).addScaledVector(up,1.).addScaledVector(back,-.4)
     spark.scale.setScalar((1.4+Math.min(8.,distance*.097))*glow)
     spark.quaternion.copy(camera.quaternion)
   }
   if(samples.length&&samples[0].p.distanceToSquared(b)>850)samples.length=0
   if(!samples.length||samples[0].t<t-.00001)samples.unshift({t,p:b.clone()})
   else samples[0].p.copy(b)
   while(samples.length>2&&samples[samples.length-2].t<t-.725)samples.pop()
   let idx=0
   for(let j=2;j<count;j++)phaseBase[j]=j*2.39996-t*(1.9+j*.088)
   for(let i=0;i<rings;i++){
     const u=i/(rings-1),travelTime=u*(.372+.628*u),t0=t-travelTime*(.207+.125*travel+.182*boost)
     while(idx+2<samples.length&&samples[idx+1].t>t0)idx++
     const A=samples[idx],B=samples[idx+1]||A
     line[i].lerpVectors(A.p,B.p,clamp((A.t-t0)/Math.max(A.t-B.t,.001))).addScaledVector(back,u*(1.96+1.35*travel))
     line[i].addScaledVector(right,.088*u*Math.sin(t*4.41-9*u))
     line[i].y+=.124*u*Math.sin(t*4.7-11*u)
   }
   for(let i=0;i<rings;i++){
     const u=i/(rings-1)
     dp.subVectors(line[Math.min(rings-1,i+1)],line[Math.max(0,i-1)]).normalize()
     a.subVectors(camera.position,line[i]);r.crossVectors(dp,a).normalize()
     if(i===0&&r.lengthSq()<.3)r.copy(right)
     if(i!==0&&r.dot(q)<0)r.negate()
     q.copy(r)
     const heat=uniforms.speed.value*ease(0,.051,u)
     const rad=(.078+.174*travel+.072*speed+.065*boost)*(1+u*.96+glow*1.43)*(1+.109*heat*Math.sin(52*u-10*t))
     for(let j=0;j<count;j++){
       const k=j*rings+i,l=k*2
       p.copy(line[i])
       if(j>=2){
         const phase=phaseBase[j]+u*(6.88+j*.913)+Math.sin(u*12.-t*4.+j)*.34
         const curl=.73*Math.sin(21*u-t*6+j*1.321)+.26*Math.sin(15*u-t*3.1+j*7)
         const off=rad*(.64+.118*j)*weave[k]*(swell[i]+heat*tip[i]*(.71+.49*curl))
         const spin=phase+heat*(1.54*curl+.053*j+3.76*u)
         p.addScaledVector(right,off*Math.sin(spin)).addScaledVector(up,off*Math.cos(spin))
       }
       const w=j===0?rad*2.29:j===1?rad*(.508-.187*heat):j<4?rad*(.612-.19*heat):
         (j>9?rad*(.067+.114*heat):.008+.0135*speed+.014*heat)*(1.-u*.61)
       verts.setXYZ(l,p.x-w*r.x,p.y-w*r.y,p.z-w*r.z)
       verts.setXYZ(l+1,p.x+w*r.x,p.y+w*r.y,p.z+w*r.z)
     }
   }
   if(flakes.visible)for(let i=0;i<amount;i++){
     const [v,x,y,sz]=seeds[i],f=(v+t*(.7+speed*.39+sz*.21))%1
     const k=f*(rings-1),j=k|0
     p.lerpVectors(line[j],line[j+1],k-j)
     const d=(.44+.58*speed+.46*boost)*(.15+f*1.85)
     p.addScaledVector(right,x*d).addScaledVector(up,y*d+.33*f)
     xyz.setXYZ(i,p.x,p.y,p.z)
     sizes.setX(i,(.108+.078*sz+.136*speed)*Math.sin(f*Math.PI)*(.76+.48*Math.sin(i+t*11)))
   }
   verts.needsUpdate=xyz.needsUpdate=sizes.needsUpdate=true
 }
}
export {createShock} from './sonic.js'
