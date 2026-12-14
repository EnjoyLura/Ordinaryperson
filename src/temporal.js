import * as T from 'three'

const vertex=/*glsl*/`
varying vec2 v;
void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}
`
const fragment=/*glsl*/`
varying vec2 v;
uniform sampler2D currentImage,previousImage,sceneDepth;
uniform mat4 reprojection,subject;
uniform vec2 cameraRange;
uniform float enable,moving,boost;
uniform vec4 focus;
vec3 compress(vec3 c){
  // YCoCg with a luminance shoulder for translucent HDR trails.
  float y=dot(c,vec3(.25,.5,.25));
  return vec3(y,.5*(c.r-c.b),c.g-y)/(1.+y);
}
vec3 expand(vec3 q){
  vec3 c=vec3(q.x+q.y-q.z,q.x+q.z,q.x-q.y-q.z);
  return max(vec3(.0),c/max(.02,1.-q.x));
}
// Unjitter with a small bicubic reconstruction footprint. The negative
// lobes keep subpixel branch edges from broadening every time the history
// is reprojected. Variance clipping below still rejects disocclusions.
vec4 historyTap(vec2 uv,vec2 px){
  vec2 t=uv/px,base=floor(t-.5)+.5,u=t-base;
  vec2 l=u*(-.5+u*(1.-.5*u));
  vec2 r=.5*u*u*(u-1.);
  vec2 c=1.-l-r;
  vec2 m=base+u*(.5+u*(2.-1.5*u))/c;
  vec2 lo=(base-1.)*px,hi=(base+2.)*px,mid=m*px;
  vec4 center=textureLod(previousImage,mid,0.);
  vec3 sum=center.rgb*c.x*c.y;
  sum+=c.y*(textureLod(previousImage,vec2(lo.x,mid.y),0.).rgb*l.x+
            textureLod(previousImage,vec2(hi.x,mid.y),0.).rgb*r.x);
  sum+=c.x*(textureLod(previousImage,vec2(mid.x,lo.y),0.).rgb*l.y+
            textureLod(previousImage,vec2(mid.x,hi.y),0.).rgb*r.y);
  return vec4(max(vec3(0.),sum/(c.x+c.y-c.x*c.y)),center.a);
}
void main(){
  vec2 px=1./vec2(textureSize(currentImage,0));
  float z=texture2D(sceneDepth,v).r;
  float depth=cameraRange.x*cameraRange.y/(cameraRange.y-z*(cameraRange.y-cameraRange.x));
  float logD=log2(1.+depth)/15.;
  vec3 now=texture2D(currentImage,v).rgb;
  vec4 ndc=vec4(v*2.-1.,z*2.-1.,1.);
  vec4 past=reprojection*ndc;
  bool rider=abs(depth-focus.z)<2.17 && length((v-focus.xy)*vec2(px.y/px.x,1.))<focus.w;
  if(rider)past=subject*ndc;
  vec2 history=past.xy/past.w*.5+.5;
  if(enable<.1||past.w<=0.||min(min(history.x,history.y),min(1.-history.x,1.-history.y))<.001){
    gl_FragColor=vec4(now,logD);return;
  }
  vec4 src=historyTap(history,px);
  float pred=log2(1.+max(.0,depth*past.w))/15.;
  float match=1.-smoothstep(.006,.037,abs(src.a-pred));
  float pixels=length((history-v)/px);
  vec3 low=vec3(16.),high=-low,mean=vec3(0.),power=vec3(0.);
  vec3 fresh=compress(now);
  // Clip history to the local distribution, so the disoccluded background
  // at tree edges and the changing pressure wave do not retain afterimages.
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
    vec3 q=compress(textureLod(currentImage,v+vec2(float(i),float(j))*px,0.).rgb);
    low=min(low,q);high=max(high,q);mean+=q;power+=q*q;
  }
  mean*=1./9.;
  vec3 sigma=sqrt(max(vec3(0.),power/9.-mean*mean));
  vec3 bounds=(1.63-.42*moving)*sigma+vec3(.002);
  high=min(high,mean+bounds);low=max(low,mean-bounds);
  vec3 prior=compress(src.rgb);
  vec3 center=(high+low)*.5,halfSize=(high-low)*.5+vec3(.0007);
  vec3 rel=abs(prior-center)/halfSize;
  float outlier=max(rel.r,max(rel.g,rel.b));
  prior=center+(prior-center)/max(1.,outlier);
  float weight=mix(.797,.385,smoothstep(.93,13.,pixels));
  weight*=mix(1.,.32,smoothstep(1.23,4.6,outlier));
  weight*=mix(.44,1.,match);
  if(depth<14.)weight*=1.-.39*moving;
  if(rider)weight*=1.-.22*moving;
  weight*=1.-boost*.51;
  gl_FragColor=vec4(expand(mix(fresh,prior,weight)),logD);
}`

function halton(n,b){
 let q=1,a=0
 for(;n>0;n=Math.floor(n/b)){q/=b;a+=q*(n%b)}
 return a
}

export function temporal(options){
 const vp=new T.Matrix4(),prev=new T.Matrix4(),shift=new T.Matrix4()
 const before=new T.Vector3(),previousEye=new T.Vector3(),previousRotation=new T.Quaternion()
 const center=new T.Vector3(),delta=new T.Vector3()
 const attachments=Array.from({length:2},()=>new T.WebGLRenderTarget(1,1,{...options,depthBuffer:false}))
 const u=Object.fromEntries(Object.entries({
   currentImage:null,previousImage:null,sceneDepth:null,reprojection:new T.Matrix4(),subject:new T.Matrix4(),
   cameraRange:new T.Vector2(),focus:new T.Vector4(),enable:0,moving:0,boost:0
 }).map(([k,value])=>[k,{value}]))
 const resolve=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
   vertexShader:vertex,fragmentShader:fragment,uniforms:u,depthTest:false,depthWrite:false
 }))
 resolve.frustumCulled=false
 let frame=0,previousTime=-1,previousFov=0
 function begin(camera,target,sky){
   const i=frame%12+1
   const m=camera.projectionMatrix
   const extent=target.height<930?1.86:1.59
   m.elements[8]=(halton(i,2)-.5)*extent/target.width
   m.elements[9]=(halton(i,3)-.5)*extent/target.height
   camera.projectionMatrixInverse.copy(m).invert()
   sky.jitter?.(frame)
 }
 // Only the previous attachment contains live history. Before resolve,
 // the other one is free at full resolution for the refraction pass.
 function scratch(target){
   const next=attachments[frame&1]
   next.setSize(target.width,target.height)
   return next
 }
 function filter(renderer,camera,target,t,p,boost){
   const current=scratch(target),last=attachments[1-(frame&1)]
   const resized=last.width!==target.width||last.height!==target.height
   const eye=camera.position
   const rotation=previousRotation.angleTo(camera.quaternion)
   const travel=previousEye.distanceTo(eye)
   vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
   u.enable.value=+(frame>0&&!resized&&Math.abs(previousTime-t)<.124&&
      Math.abs(previousFov-camera.fov)<5&&travel<22&&rotation<.27)
   u.moving.value=Math.min(1,travel*3.3+rotation*86)
   const world=camera.matrixWorld,inverse=camera.projectionMatrixInverse
   u.reprojection.value.copy(prev).multiply(world).multiply(inverse)
   delta.subVectors(before,p)
   shift.makeTranslation(delta)
   u.subject.value.copy(prev).multiply(shift).multiply(world).multiply(inverse)
   u.currentImage.value=target.texture
   u.previousImage.value=last.texture
   u.sceneDepth.value=target.depthTexture
   u.cameraRange.value.set(camera.near,camera.far)
   u.boost.value=boost
   center.copy(p);center.y+=1
   center.applyMatrix4(camera.matrixWorldInverse)
   const depth=-center.z
   center.applyMatrix4(camera.projectionMatrix)
   u.focus.value.set(center.x*.5+.5,center.y*.5+.5,depth,depth>.1?1.05*camera.projectionMatrix.elements[5]/depth:0)
   renderer.setRenderTarget(current);renderer.render(resolve,camera)
   previousEye.copy(eye);previousRotation.copy(camera.quaternion)
   previousFov=camera.fov;previousTime=t;prev.copy(vp);before.copy(p)
   frame++
   // Remove the subpixel offset before positional UI projects its markers.
   camera.updateProjectionMatrix()
   return current
 }
 return {begin,filter,resolve,scratch}
}
