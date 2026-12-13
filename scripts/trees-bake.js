import * as T from 'three'
import {treeModel,MODELS,VIEWS,TILTS,FRAME} from '../src/arbor.js'
window.bake=async url=>{
 const tex=await new T.TextureLoader().loadAsync(url)
 tex.premultiplyAlpha=true
 const renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true})
 const side=224,m=side*2
 renderer.setSize(m*MODELS,m)
 renderer.setClearColor(0,0)
 const scene=new T.Scene(),cam=new T.OrthographicCamera(-FRAME*.5,FRAME*.5,FRAME*.5,-FRAME*.5,.02,10)
 const mat=new T.ShaderMaterial({
   uniforms:{uBough:{value:tex}},
   vertexShader:`
    attribute vec4 detail;
    varying vec4 vDetail;
    varying vec2 st;
    varying vec3 N;
    void main(){
      st=uv;vDetail=detail;N=normalMatrix*normal;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
   fragmentShader:`
    uniform sampler2D uBough;
    varying vec4 vDetail;varying vec2 st;varying vec3 N;
    void main(){
      vec2 cell=vec2(mod(vDetail.x,4.),1.-floor(vDetail.x*.25));
      vec4 b=texture2D(uBough,(cell+st*.971+.0145)*vec2(.25,.5));
      if(vDetail.x>-.5&&b.a<.32)discard;
      b.rgb/=max(.001,b.a);
      float leaf=vDetail.x< -1.5?vDetail.y:vDetail.y*b.r;
      float k=vDetail.x> -1.5&&vDetail.x<-.5?.119*vDetail.y:.284+.67*clamp(leaf,.0,1.);
      vec3 n=normalize(N);
      if(n.z<.0)n.xy*=.83;
      gl_FragColor=vec4(.5+.496*n.xy,k,1.);
    }`,
   side:T.DoubleSide
 })
 // Bake multiscale occlusion at twice the output resolution. Thin
 // silhouettes keep their coverage while occluded twig interiors have
 // enough tonal range to survive distant mip levels.
 const target=new T.WebGLRenderTarget(m,m,{depthTexture:new T.DepthTexture(m,m)})
 const shade=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
   uniforms:{image:{value:target.texture},depth:{value:target.depthTexture}},
   vertexShader:`varying vec2 st;
   void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`,
   fragmentShader:`
    uniform sampler2D image,depth;
    varying vec2 st;
    void main(){
      vec4 info=texture2D(image,st);
      if(info.a<.1){gl_FragColor=vec4(0.);return;}
      float d=texture2D(depth,st).r;
      float occ=0.,edge=0.;
      vec2 axis=vec2(.887,.462);
      vec2 slope=vec2(0.);
      for(int i=0;i<28;i++){
        float s=(float(i)+.5)/28.,dist=.0032+.062*s*s;
        float offset=(d-textureLod(depth,st+axis*dist,0.).r)*7.13;
        float near=smoothstep(.00054,.027+dist*.65,offset);
        float ao=near*(1.-smoothstep(.184,.589,abs(offset)));
        occ+=ao;
        edge+=smoothstep(.0015,.037,-offset);
        slope+=axis*clamp(-offset*13.,-1.,1.);
        axis=mat2(-.737369,.675490,-.675490,-.737369)*axis;
      }
      vec2 n=(info.xy-.5)*2.;
      n=clamp(n*.883+slope*.046,-1.,1.);
      float value=info.b<.20?info.b:
        .284+clamp((info.b-.284)*(.935+.012*edge-.021*occ)+.081,.024,.706);
      gl_FragColor=vec4(.5+.496*n,value,1.);
    }`,depthWrite:false,depthTest:false
 }))
 shade.frustumCulled=false
 const trees=Array.from({length:MODELS},(_,i)=>new T.Mesh(treeModel(i),mat))
 const rows=[]
 renderer.setScissorTest(true)
 for(let j=0;j<TILTS;j++)for(let i=0;i<VIEWS;i++){
   const a=i*2*Math.PI/VIEWS,h=j*.5*Math.PI/(TILTS-1)
   cam.position.set(Math.sin(a)*Math.cos(h)*2,.50+Math.sin(h)*2,Math.cos(a)*Math.cos(h)*2)
   cam.up.set(-Math.sin(a)*Math.sin(h),Math.cos(h),-Math.cos(a)*Math.sin(h))
   cam.lookAt(0,.5,0)
   for(let k=0;k<MODELS;k++){
      renderer.setRenderTarget(target)
      scene.add(trees[k]);renderer.render(scene,cam);scene.remove(trees[k])
      renderer.setRenderTarget(null)
      renderer.setScissor(k*m,0,m,m);renderer.setViewport(k*m,0,m,m)
      renderer.render(shade,cam)
   }
   rows.push(renderer.domElement.toDataURL('image/png'))
 }
 target.dispose();renderer.dispose()
 return {side,width:side*MODELS,rows}
}
