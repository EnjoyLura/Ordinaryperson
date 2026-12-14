import {
 CustomBlending,DstAlphaFactor,OneMinusDstAlphaFactor,OneFactor,ZeroFactor,
 EqualDepth,Frustum,InstancedBufferGeometry,InstancedInterleavedBuffer,InterleavedBufferAttribute,LessEqualDepth,Matrix4,Mesh,ShaderMaterial
} from 'three'

const shoreDepth='varying vec3 wp; void main(){if(cameraPosition.y<0. && wp.y<0.)discard;gl_FragColor=vec4(1.);}'
const solidDepth='void main(){gl_FragColor=vec4(1.);}'

// Prime the exact, displaced surfaces before the rest of the opaque scene.
// Draw their expensive colours last with an equal-depth test. Later
// foreground objects write alpha 1, preserving them on depth ties. Earlier
// actors and the clear colour leave alpha 0 for the primed surfaces to
// paint in their original order. This mask is discarded before TAA.
export function depthPrime(scene,mesh,order,fragmentShader=shoreDepth){
 const {material}=mesh
 const {uniforms,defines,vertexShader,side}=material
 const depth=new Mesh(mesh.geometry,new ShaderMaterial({
   uniforms,defines,vertexShader,side,colorWrite:false,
   fragmentShader:fragmentShader??solidDepth
 }))
 depth.name=mesh.name+' · 深度'
 depth.renderOrder=order
 depth.frustumCulled=mesh.frustumCulled
 mesh.add(depth)
 mesh.renderOrder=2
 material.blending=CustomBlending
 material.blendSrc=OneMinusDstAlphaFactor
 material.blendDst=DstAlphaFactor
 material.blendSrcAlpha=ZeroFactor
 material.blendDstAlpha=OneFactor
 views(scene).add(camera=>{
   if(!camera.layers.test(mesh.layers))return
   // Sun shadows use their own depth map, without the prepass.
   material.depthFunc=camera.isOrthographicCamera?LessEqualDepth:EqualDepth
   material.depthWrite=!!camera.isOrthographicCamera
   // Follow both the active wake patch and the current view's instance data.
   depth.geometry=mesh.geometry
 })
}

// The reflected eye, sun, grass shadow and player camera see different
// pieces of each tile. Filter a pre-sorted list for the current pass before
// Three uploads the instance data. No extra draw calls per tile are needed.
const sets=new WeakMap()
function views(scene){
 if(sets.has(scene))return sets.get(scene)
 const filters=new Set()
 const frustum=new Frustum(),projection=new Matrix4()
 const before=scene.onBeforeRender
 scene.onBeforeRender=function(renderer,scene,camera,target){
   before.call(this,renderer,scene,camera,target)
   frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
   for(const filter of filters)filter(camera,frustum)
 }
 sets.set(scene,filters)
 return filters
}

// A single instance stream used to get rewritten for each successive
// camera. Give each pass its own compact stream, allocated only on use.
// The static vertex data and triangle indices remain shared.
function extraStream(base,buffer){
 const geometry=new InstancedBufferGeometry()
 const data=new InstancedInterleavedBuffer(new Float32Array(buffer.array.length),buffer.stride,buffer.meshPerAttribute)
 data.setUsage(buffer.usage)
 geometry.setIndex(base.index)
 for(const [key,a] of Object.entries(base.attributes)){
   geometry.setAttribute(key,a.data===buffer
     ?new InterleavedBufferAttribute(data,a.itemSize,a.offset,a.normalized):a)
 }
 return {geometry,data}
}

export function visibleRows(scene,mesh,buffer){
 const registry=views(scene)
 const base=mesh.geometry,groups=[],passes=[]
 let revision=0
 function cull(camera,frustum){
   if(!camera.layers.test(mesh.layers))return
   const slot=camera.isOrthographicCamera?2:camera.userData.reflection?1:0
   const state=passes[slot]??={rows:[],revision:-1}
   const rows=state.rows
   let count=0,dirty=state.revision!==revision
   for(const row of groups){
     if(!frustum.intersectsBox(row.box))continue
     if(row!==rows[count]){rows[count]=row;dirty=true}
     count++
   }
   if(count!==rows.length){rows.length=count;dirty=true}
   state.revision=revision
   mesh.visible=count>0
   if(!count)return
   if(!state.geometry)Object.assign(state,slot?extraStream(base,buffer):{geometry:base,data:buffer})
   mesh.geometry=state.geometry
   if(!dirty)return
   const {geometry,data}=state
   let used=0
   for(const row of rows){
     data.array.set(row.points,used)
     used+=row.points.length
   }
   geometry.instanceCount=used/data.stride*data.meshPerAttribute
   data.clearUpdateRanges()
   data.addUpdateRange(0,used)
   data.needsUpdate=true
 }
 registry.add(cull)
 return {
   reset(){
     revision++
     groups.length=0
     return groups
   },
   dispose(){
     registry.delete(cull)
     mesh.geometry=base
     for(let i=1;i<passes.length;i++)passes[i]?.geometry?.dispose()
     passes.length=groups.length=0
   }
 }
}
