import * as T from 'three'

// Each exposure uses fresh sub-frame simulations with the game's projection
// jitter. Combine on the GPU in linear light, prior to the only readback.
function shutter(samples,canvas,renderer,camera){
 const uniforms={gain:{value:1}}
 const frames=Array.from({length:samples},(_,i)=>{
   const tex=new T.FramebufferTexture(canvas.width,canvas.height)
   uniforms['frame'+i]={value:tex}
   return tex
 })
 const quad=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
   depthTest:false,depthWrite:false,uniforms,
   vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
   fragmentShader:`
     uniform float gain;
     ${frames.map((_,i)=>'uniform sampler2D frame'+i+';').join('\n')}
     void main(){
       ivec2 p=ivec2(gl_FragCoord.xy);
       vec3 sum=vec3(0.);
       ${frames.map((_,i)=>'sum+=pow(texelFetch(frame'+i+',p,0).rgb,vec3(2.2));').join('\n')}
       gl_FragColor=vec4(gain*pow(sum/${samples}.,vec3(1./2.2)),1.);
     }`
 }))
 quad.frustumCulled=false
 return (index,gain)=>{
   renderer.copyFramebufferToTexture(frames[index])
   if(index===samples-1){
     uniforms.gain.value=gain
     renderer.render(quad,camera)
   }
 }
}

export function recorder(canvas,renderer,camera,prepare){
 const gl=renderer.getContext()
 const passes=new Map()
 return async({url,index,count,offset,samples})=>{
   if(!passes.has(samples))passes.set(samples,shutter(samples,canvas,renderer,camera))
   const collect=passes.get(samples)
   const pixels=new Uint8Array(canvas.width*canvas.height*4)
   let pending=Promise.resolve()
   const {draw,stats}=prepare(index,offset,samples)
   for(let i=0;i<count;i++){
     const frame=offset+i
     for(let j=0;j<samples;j++)collect(j,draw(frame,j))
     gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
     const err=gl.getError()
     if(err!==gl.NO_ERROR)throw Error('GL error '+err+' on frame '+frame)
     await pending
     // A Blob keeps the raw image out of the browser automation event log.
     if(i%4===3)window.gc?.()
     pending=fetch(url+i,{method:'POST',body:new Blob([pixels])}).then(res=>{
       if(!res.ok)throw Error('Frame rejected '+frame)
     })
   }
   await pending
   return stats()
 }
}