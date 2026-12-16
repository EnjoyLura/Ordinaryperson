import * as T from 'three'
import {lensVertex,lensFragment,lensUniforms,aimLens} from './sunlens.js'
import {precipitation} from './precipitation.js'
import {temporal} from './temporal.js'
import {sunbreak,breakUniforms,setBreak} from './sunbreak.js'
const vs=`varying vec2 v; void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`
const bloomFS=`
uniform sampler2D inputTex;
uniform vec2 stepSize;
uniform float first;
varying vec2 v;
void main(){
 vec3 b=vec3(0.);
 for (int i=-4;i<=4;i++){
  vec3 c=texture2D(inputTex,v+stepSize*float(i)).rgb;
  if(first>.5)c*=smoothstep(.996,2.07,max(max(c.r,c.g),c.b));
  b+=min(c,vec3(6.))*exp(-.11*float(i*i));
 }
 gl_FragColor=vec4(b*.193,1.);
}`
// Collect a depth-weighted background at quarter resolution. A masked
// 4 by 4 footprint keeps focused stray hairs out of defocused highlights.
const backgroundFS=`
uniform sampler2D original;
uniform vec2 lens;
void main(){
  ivec2 base=ivec2(gl_FragCoord.xy)*4;
  ivec2 size=textureSize(original,0)-1;
  vec2 range=log2(vec2(1.)+lens.x*vec2(1.164,1.73))/15.;
  vec4 sum=vec4(0.);
  for(int j=0;j<4;j++)for(int i=0;i<4;i++){
    vec4 tap=texelFetch(original,min(size,base+ivec2(i,j)),0);
    float light=dot(tap.rgb,vec3(.22,.69,.09));
    float weight=smoothstep(range.x,range.y,tap.a)*(.651+.34*smoothstep(.21,1.18,light));
    sum+=vec4(tap.rgb,1.)*weight;
  }
  gl_FragColor=sum*(1./16.);
}`
const finishFS=`
${lensFragment}
${sunbreak}
uniform sampler2D original,blurred,wide,backplate;
uniform vec2 focus,delta;
uniform float boost,pulse,at,aspect;
uniform vec2 lens;
uniform vec3 slip;
varying vec2 v;
vec3 depthOfField(vec3 color){
 // The temporal resolve stores logarithmic linear depth in alpha.
 // Keep the focal plane intact. For larger circles of confusion gather
 // the resolved backdrop, so even a 4K frame has continuous defocus.
 float depth=exp2(texture2D(original,v).a*15.)-1.;
 float coc=smoothstep(.093,.823,1.-lens.x/max(depth,.01));
 if(coc<.005)return color;
 vec2 scale=.0118*lens.y*coc*vec2(1./aspect,1.);
 vec2 dir=vec2(.3,.953939);
 vec3 sum=color*.14;
 float weight=.14;
 if(coc<.41){
   float limit=log2(1.+max(lens.x*1.11,depth*.872))/15.;
   for(int i=0;i<16;i++){
     float a=(float(i)+.52)/16.;
     vec4 tap=textureLod(original,v+scale*dir*sqrt(a),0.);
     float b=smoothstep(limit-.003,limit+.004,tap.a)*(1.-.19*a);
     sum+=tap.rgb*b;weight+=b;
     dir=mat2(-.7373689,.6754903,-.6754903,-.7373689)*dir;
   }
 }
 if(coc>.21){
   vec2 fit=vec2(textureSize(original,0))/(4.*vec2(textureSize(backplate,0)));
   vec4 acc=vec4(0.);
   for(int i=0;i<39;i++){
     float a=(float(i)+.51)/39.;
     acc+=textureLod(backplate,(v+scale*dir*sqrt(a))*fit,0.)*(1.-.21*a);
     dir=mat2(-.7373689,.6754903,-.6754903,-.7373689)*dir;
   }
   float k=smoothstep(.21,.41,coc)*smoothstep(.01,1.04,acc.a);
   sum=mix(sum/weight,acc.rgb/max(.001,acc.a),k);weight=1.;
 }
 return mix(color,sum/weight,smoothstep(.0,.13,coc));
}
float noise(vec2 p){return fract(52.982*fract(.06711056*p.x+.00583715*p.y));}
void main(){
 vec2 q=(v-focus),p=q*vec2(aspect,1.);
 float r=length(p),z=dot(v-.5,v-.5);
 float impact=clamp(.72*boost+1.35*pulse,0.,1.);
 float strength=impact*smoothstep(.213,1.094,r);
 vec3 c=texture2D(original,v).rgb;
 // Contrast-adaptive sharpening in linear light. Bound excursions so
 // that dark twigs keep their colour and bright sky edges have no halo.
 vec3 n=texture2D(original,v+vec2(0.,delta.y)).rgb;
 vec3 s=texture2D(original,v-vec2(0.,delta.y)).rgb;
 vec3 w=texture2D(original,v-vec2(delta.x,0.)).rgb;
 vec3 e=texture2D(original,v+vec2(delta.x,0.)).rgb;
 vec3 lo=min(min(n,s),min(w,e)),hi=max(max(n,s),max(w,e));
 vec3 radius=clamp(.34*min(c+lo,.25+hi-c),vec3(.001),vec3(.079));
 vec3 detail=c-.25*(n+s+w+e);
 float contrast=dot(hi-lo,vec3(.23,.68,.09));
 float crisp=.71-.37*smoothstep(.012,.283,contrast);
 c+=clamp(detail*crisp,-radius,radius);
 c=max(vec3(0.),c);
 if(lens.y>0.)c=depthOfField(c);
 if(strength>.012){
   float j=noise(gl_FragCoord.xy);
   vec2 trajectory=q*slip.z-slip.xy*vec2(.67/aspect,.67);
   vec3 motion=vec3(0.);
   for(int i=0;i<12;i++){
     float k=(float(i)+.39+.22*j)/12.;
     motion+=textureLod(original,v-trajectory*strength*.174*k,0.).rgb;
   }
   c=mix(c,motion/12.,smoothstep(0.,.54,strength)*.8);
   c.r=mix(c.r,texture2D(original,v-trajectory*strength*.013).r,strength*.4);
   c.b=mix(c.b,texture2D(original,v+trajectory*strength*.013).b,strength*.4);
   float theta=atan(p.y,p.x);
   float w=theta*57.29578;
   float line=noise(vec2(floor(w),2.));
   float stripe=pow(max(1.-abs(fract(w)-.5)*2.,0.),10.);
   float k=fract(.07*line+line*64.-r*.62+at*(1.55+line*1.15));
   c+=vec3(.38,.79,1.)*stripe*strength*smoothstep(.163,.36,impact)*abs(slip.z)*(1.-smoothstep(.0,.062,abs(k-.5)))*(.78+pulse*2.);
 }
 c+=texture2D(blurred,v).rgb*.215+texture2D(wide,v).rgb*.315;
 c+=vec3(.32,.8,1.)*pulse*.084;
 c=sunGlare(c,v,aspect);
 c=breakLight(c,v,aspect,texture2D(original,v).a);
 c*=1.047-z*.58;
 c=mix(vec3(dot(c,vec3(.23,.64,.13))),c,1.06);
 c=clamp(c,0.,16.);
 vec3 highlights=max(c-.74,vec3(0.));
 c=min(c,vec3(.74))+.26*(1.-exp(-highlights/.26));
 c=pow(c,vec3(1.071,1.066,1.043));
 gl_FragColor=vec4(c,1.);
 #include <colorspace_fragment>
 gl_FragColor.rgb+=(noise(gl_FragCoord.xy)-.5)/492.;
}`
export function createPipeline(canvas){
 const renderer=new T.WebGLRenderer({canvas,antialias:false,alpha:false,powerPreference:'high-performance',preserveDrawingBuffer:true})
 // Zero means no opaque foreground has covered this scene pixel yet.
 // The final canvas is opaque and temporal history writes its own depth.
 renderer.setClearAlpha(0)
 const scene=new T.Scene(), fx=new T.Scene()
 scene.matrixAutoUpdate=fx.matrixAutoUpdate=false
 const fall=precipitation(fx)
 const camera=new T.PerspectiveCamera(56,1,.12,24000)
 scene.fog=new T.FogExp2(0xb0d6ee,.00046)
 const sun=new T.DirectionalLight(0xffefd3,2.4)
 sun.position.set(-.52,.63,-.52)
 const ambient=new T.HemisphereLight(0xfff9f2,0x99aaaa,2)
 scene.add(ambient,sun)
 const opt={type:renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType}
 const taa=temporal(opt)
 const target=new T.WebGLRenderTarget(2,2,{...opt,depthTexture:new T.DepthTexture(2,2)})
 const backplate=new T.WebGLRenderTarget(1,1,{...opt,depthBuffer:false})
 const [a,b,c,d]=Array.from({length:4},()=>new T.WebGLRenderTarget(2,2,{...opt,depthBuffer:false}))
 const uniforms=Object.fromEntries(Object.entries({original:target.texture,inputTex:null,blurred:b.texture,wide:d.texture,backplate:backplate.texture,
   boost:0,pulse:0,at:0,aspect:1,lens:new T.Vector2(),slip:new T.Vector3(0,0,1),stepSize:new T.Vector2(),first:0,focus:new T.Vector2(),delta:new T.Vector2()}).map(([k,value])=>[k,{value}]))
 Object.assign(uniforms,lensUniforms(),breakUniforms())
 const plane=new T.PlaneGeometry(2,2)
 const pass=fragmentShader=>{const p=new T.Mesh(plane,new T.ShaderMaterial({uniforms,vertexShader:fragmentShader===finishFS?lensVertex:vs,fragmentShader,depthTest:false,depthWrite:false}));p.frustumCulled=false;return p}
 const glow=pass(bloomFS),background=pass(backgroundFS),finish=pass(finishFS)
 let quality=1
 function resize(q){
   quality=q
   const aspect=innerWidth/innerHeight
   const scale=Math.min(Math.max(innerWidth*innerHeight<550000?1.14:.8,devicePixelRatio*[.82,1.21,1.5][q]),Math.sqrt([1440000,8294400,10485760][q]/(innerWidth*innerHeight)))
   const w=Math.round(innerWidth*scale),h=Math.round(innerHeight*scale)
   renderer.setSize(w,h,false);target.setSize(w,h)
   for(const rt of [a,b,c,d])rt.setSize(Math.ceil(w/(rt===a||rt===b?3:9)),Math.ceil(h/(rt===a||rt===b?3:9)))
   uniforms.aspect.value=aspect;uniforms.delta.value.set(1/w,1/h);camera.aspect=aspect;camera.updateProjectionMatrix()
 }
 function blur(input,out,x,y,first=0){
   uniforms.inputTex.value=input.texture;uniforms.stepSize.value.set(x/out.width,y/out.height);uniforms.first.value=first
   renderer.setRenderTarget(out);renderer.render(glow,camera)
 }
 const focus=new T.Vector3(),colour=new T.Color()
 function render(sky,t,p,boost,pulse,state){
   sky.setHour(state?.hour,target.height,state?.weather)
   const day=sky.light.uniforms
   fall(state,quality,target.height,day,camera,scene.userData)
   sun.position.copy(day.uSun.value)
   sun.color.set(0xffefd3).multiply(colour.setFromVector3(day.keyLight.value))
   ambient.color.set(0xfff9f2).multiply(colour.setFromVector3(day.skyFill.value))
   ambient.groundColor.set(0x99aaaa).multiply(colour.setFromVector3(day.skyFill.value))
   boost*=(state?.impact??1)*(.197+.803*(1-T.MathUtils.smoothstep(state?.burst??5,.137,.52)))
   pulse*=state?.impact??1
   for(const child of scene.children)child.userData.prepareShadow?.(renderer,camera,quality,t,day)
   scene.userData.clipmap?.(camera,quality)
   scene.userData.cloudShadows?.(renderer,camera,quality,t)
   scene.userData.strata?.(camera,quality)
   scene.userData.sunDepth?.draw(renderer,camera,quality,t)
   scene.userData.grassShadow?.(renderer,camera,quality,t)
   scene.userData.lake?.(renderer,camera,target,sky,quality)
   taa.begin(camera,target,sky)
   renderer.autoClear=true;renderer.setRenderTarget(target);renderer.render(scene,camera)
   sky.composite(renderer,camera,target)
   const front=fx.userData.condensation
   if(front?.group.visible){
     const copy=taa.scratch(target)
     renderer.initRenderTarget(copy)
     renderer.copyTextureToTexture(target.texture,copy.texture)
     front.texture.value=copy.texture
   }
   renderer.autoClear=false;renderer.setRenderTarget(target);renderer.render(fx,camera)
   const resolved=taa.filter(renderer,camera,target,t,p,boost)
   uniforms.original.value=resolved.texture
   aimLens(uniforms,day,camera,target.depthTexture,sky.coverage)
   setBreak(uniforms,state,day,camera)
   blur(resolved,a,1,0,1);blur(a,b,0,1);blur(b,c,1.7,0);blur(c,d,0,1.7)
   focus.copy(p);focus.y+=.87;focus.project(camera)
   if(!Number.isFinite(focus.x)||Math.abs(focus.x)+Math.abs(focus.y)>1.3)focus.set(0,0,0)
   uniforms.focus.value.set(.5+focus.x*.5,.5+focus.y*.5)
   uniforms.lens.value.set(state?.focusDistance||1,state?.aperture||0)
   if(uniforms.lens.value.y>0){
     backplate.setSize(Math.ceil(target.width/4),Math.ceil(target.height/4))
     renderer.setRenderTarget(backplate);renderer.render(background,camera)
   }
   const slip=uniforms.slip.value.set(0,0,1)
   if(state?.speed>6&&boost>.04){
     slip.copy(state.v).transformDirection(camera.matrixWorldInverse)
     slip.z=-slip.z
   }
   uniforms.at.value=t;uniforms.boost.value=boost;uniforms.pulse.value=pulse
   renderer.setRenderTarget(null);renderer.render(finish,camera)
 }
 async function prepare(sky){
   // Compile hidden effects using the same linear render target as the
   // first real draw. Otherwise the first launch and first splash can
   // each spend several frames linking shaders at precisely the wrong time.
   const previous=renderer.getRenderTarget()
   const copy=taa.scratch(target)
   let ready
   try{
     renderer.setRenderTarget(target)
     const passes=[scene,fx,glow,background,taa.resolve,...(sky?.passes||[])]
     const pending=passes.map(pass=>renderer.compileAsync(pass,camera))
     // The display shader uses the canvas colour space, unlike every
     // intermediate target. Compile the version that will actually run.
     renderer.setRenderTarget(null)
     pending.push(renderer.compileAsync(finish,camera))
     ready=Promise.all(pending)
     // Upload immutable atlas and height data while shader links are pending.
     const textures=new Set()
     scene.traverse(node=>{
       const values=node.material?.uniforms
       if(!values)return
       for(const {value} of Object.values(values)){
         if(value?.isTexture&&value.version&&!value.isRenderTargetTexture&&!value.isDepthTexture)textures.add(value)
       }
     })
     for(const texture of textures)renderer.initTexture(texture)
     renderer.initRenderTarget(copy)
   }finally{renderer.setRenderTarget(previous)}
   await ready
   // Compilation alone leaves buffer uploads and some driver work
   // until first use. Prime those draws offscreen without moving the
   // player or putting synthetic wakes into the temporal history.
   const invisible=[]
   function reveal(node){
     if(!node.visible){invisible.push(node);node.visible=true}
   }
   try{
     renderer.setRenderTarget(target)
     fx.traverse(reveal)
     fx.userData.condensation.texture.value=copy.texture
     renderer.render(fx,camera)
     for(const mesh of scene.userData.wind.effects){
       reveal(mesh)
       renderer.render(mesh,camera)
     }
   }finally{
     for(const mesh of invisible)mesh.visible=false
     renderer.setRenderTarget(previous)
   }
 }
 return {scene,fx,camera,resize,render,renderer,prepare}
}
