import * as T from 'three'

// The low contact lobe stays with the heel and toe even in shade,
// at night, or on a tread above the terrain's shadow receiver.
export const footShade=/*glsl*/`
uniform vec4 solePoints[4];
float bootShade(vec3 pos){
  if(solePoints[0].w<=.001)return 1.;
  float occlusion=0.;
  for(int i=0;i<4;i++){
    vec3 diff=pos-solePoints[i].xyz;
    float near=dot(diff.xz,diff.xz)+diff.y*diff.y*2.;
    occlusion+=solePoints[i].w*(1.-smoothstep(.0,.119,near))*(.22+.4*exp(-near*78.));
  }
  return 1.-min(.73,occlusion);
}
`

// Tight orthographic depth pass for moving foliage, rock and garment shadows.
// The larger, static mountain horizon remains in the precomputed sunlight map.
export const contact=/*glsl*/`
uniform highp sampler2DShadow uShade;
uniform mat4 uSolar;
uniform vec4 uShadowRegion;
float contactShadow(vec3 pos,float bias){
  float fade=1.-smoothstep(.67,.994,length(pos-uShadowRegion.xyz)*uShadowRegion.w);
  if(uShadowRegion.w<=0.||fade<=.001)return 1.;
  vec3 q=(uSolar*vec4(pos,1.)).xyz*.5+.5;
  q.z-=bias;
  vec2 d=vec2(.92)/vec2(textureSize(uShade,0));
  float a=texture(uShade,q+vec3(d*vec2(-.38,-.77),0.));
  a+=texture(uShade,q+vec3(d*vec2(.76,-.37),0.));
  a+=texture(uShade,q+vec3(d*vec2(.38,.77),0.));
  a+=texture(uShade,q+vec3(d*vec2(-.76,.37),0.));
  return mix(1.,a*.25,fade);
}
`

export const cast=mesh=>{mesh.layers.enable(3);return mesh}
export function contactUniforms(scene){
 if(scene.userData.sunDepth)return scene.userData.sunDepth
 const sun=new T.Vector3(-.52,.66,-.52).normalize()
 const cam=new T.OrthographicCamera(-1,1,1,-1,.1,1200)
 cam.position.copy(sun).multiplyScalar(520);cam.lookAt(0,0,0)
 cam.layers.set(3)
 const depth=new T.DepthTexture(2,2,T.UnsignedIntType)
 depth.compareFunction=T.LessEqualCompare
 depth.minFilter=depth.magFilter=T.LinearFilter
 const rt=new T.WebGLRenderTarget(2,2,{depthTexture:depth,depthBuffer:true})
 const center=new T.Vector3(),matrix=new T.Matrix4(),region=new T.Vector4(0,0,0,0)
 const uniforms={uSolar:{value:matrix},uShadowRegion:{value:region},uShade:{value:null},uCaster:{value:0}}
 let last=-9
 function draw(renderer,camera,quality,t){
   if(quality===0){
     region.w=0;last=-9
     return
   }
   const radius=quality===1?148:224
   const resolution=quality===1?2560:3584
   const cell=2*radius/resolution
   const anchor=camera.position
   const light=scene.userData.weather.uSun.value
   const moved=light.distanceToSquared(sun)>.000003
   sun.copy(light)
   if(!moved&&t-last<1/40&&t>=last&&center.distanceToSquared(anchor)<.54&&rt.width===resolution)return
   last=t
   rt.setSize(resolution,resolution)
   center.copy(anchor).divideScalar(cell).round().multiplyScalar(cell)
   cam.position.copy(center).addScaledVector(sun,520);cam.lookAt(center)
   cam.left=cam.bottom=-radius
   cam.top=cam.right=radius
   cam.updateProjectionMatrix()
   cam.updateMatrixWorld()
   matrix.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
   region.set(center.x,center.y,center.z,1/radius)
   uniforms.uCaster.value=1
   uniforms.uShade.value=null
   renderer.autoClear=true
   renderer.setRenderTarget(rt)
   renderer.render(scene,cam)
   uniforms.uCaster.value=0
   uniforms.uShade.value=depth
 }
 return scene.userData.sunDepth={uniforms,draw}
}

// The terrain atlas covers hundreds of metres. A second, tightly cropped
// depth map resolves overlap between the hair, eyelids, sleeves and fingers.
export function figureShadow(root) {
 const sun=new T.Vector3(-.52,.63,-.52).normalize()
 const cam=new T.OrthographicCamera(-1.42,1.42,1.42,-1.42,.1,6.1)
 const depth=new T.DepthTexture(2,2,T.UnsignedIntType)
 depth.compareFunction=T.LessEqualCompare
 depth.minFilter=depth.magFilter=T.LinearFilter
 const rt=new T.WebGLRenderTarget(2,2,{depthTexture:depth,depthBuffer:true})
 const center=new T.Vector3(),matrix=new T.Matrix4()
 const uniforms={figLight:{value:sun},figNight:{value:0},figMap:{value:null},figVP:{value:matrix},figShadow:{value:0}}
 let prev=-10,texels=0
 root.userData.prepareShadow=(renderer,camera,quality,t,day)=>{
   const moved=sun.distanceToSquared(day.uSun.value)>.000001
   sun.copy(day.uSun.value)
   uniforms.figNight.value=1.-day.climate.value.y
   const d=camera.position.distanceTo(root.position)
   uniforms.figShadow.value=quality&&root.visible?1-T.MathUtils.smoothstep(d,6.3,13):0
   if(!uniforms.figShadow.value)return
   const resolution=d<3.9&&quality>0?1536:quality===2?1024:640
   if(!moved&&t===prev&&texels===resolution&&center.distanceToSquared(root.position)<.00001)return
   rt.setSize(resolution,resolution)
   texels=resolution;prev=t
   center.copy(root.position)
   cam.position.copy(center).addScaledVector(sun,3.1);cam.position.y+=1
   cam.lookAt(center.x,center.y+1,center.z)
   cam.updateMatrixWorld()
   matrix.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
   const strength=uniforms.figShadow.value
   uniforms.figMap.value=null;uniforms.figShadow.value=0
   renderer.autoClear=true;renderer.setRenderTarget(rt)
   renderer.render(root,cam)
   uniforms.figMap.value=depth;uniforms.figShadow.value=strength
 }
 return uniforms
}


// A separate small shadow map prevents grass blades from disappearing into
// the much larger forest filter. This pass is skipped outside meadows.
export function grassShadows(scene) {
 const cam=new T.OrthographicCamera(-1,1,1,-1,.1,95)
 const sun=new T.Vector3(-.52,.66,-.52).normalize()
 const center=new T.Vector3()
 cam.position.copy(sun);cam.lookAt(0,0,0);cam.layers.set(5)
 const depth=new T.DepthTexture(2,2,T.UnsignedIntType)
 depth.compareFunction=T.LessEqualCompare
 depth.minFilter=depth.magFilter=T.LinearFilter
 const rt=new T.WebGLRenderTarget(2,2,{depthTexture:depth})
 const matrix=new T.Matrix4(),area=new T.Vector4()
 const uniforms={herbMap:{value:null},herbVP:{value:matrix},herbArea:{value:area}}
 let last=-10
 scene.userData.grassShadow=(renderer,camera,quality,t)=>{
   if(!quality||!scene.userData.inGrass){area.w=0;last=-10;return}
   const radius=quality===1?12:16,resolution=quality===1?1280:2048
   const light=scene.userData.weather.uSun.value
   const moved=light.distanceToSquared(sun)>.000003
   sun.copy(light)
   if(!moved&&t>=last&&t-last<1/48&&rt.width===resolution&&center.distanceToSquared(camera.position)<.13)return
   last=t
   const unit=2*radius/resolution
   rt.setSize(resolution,resolution)
   center.copy(camera.position).divideScalar(unit).round().multiplyScalar(unit)
   area.set(center.x,center.y,center.z,1/radius)
   cam.position.copy(center).addScaledVector(sun,48);cam.lookAt(center)
   cam.left=cam.bottom=-radius;cam.right=cam.top=radius
   cam.updateProjectionMatrix();cam.updateMatrixWorld()
   matrix.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
   renderer.autoClear=true;renderer.setRenderTarget(rt);renderer.render(scene,cam)
   uniforms.herbMap.value=depth
 }
 return uniforms
}
export const grassShadow=/*glsl*/`
uniform highp sampler2DShadow herbMap;
uniform vec4 herbArea;
uniform mat4 herbVP;
float grassLight(vec3 p){
 if(herbArea.w<=.001)return 1.;
 float d=distance(p,herbArea.xyz)*herbArea.w;
 if(d>.995)return 1.;
 vec3 q=(herbVP*vec4(p,1.)).xyz*.5+.5;
 q.z-=.000063;
 vec2 stepUV=.854/vec2(textureSize(herbMap,0));
 float sum=texture(herbMap,q+vec3(stepUV,0.))+texture(herbMap,q-vec3(stepUV,0.));
 stepUV.y=-stepUV.y;
 sum+=texture(herbMap,q+vec3(stepUV,0.))+texture(herbMap,q-vec3(stepUV,0.));
 return 1.-(1.-sum*.25)*(1.-smoothstep(.56,.99,d));
}
`
