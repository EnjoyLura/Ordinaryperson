import {Frustum,Matrix4} from 'three'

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

export function visibleRows(scene,mesh,buffer){
 const registry=views(scene)
 const groups=[]
 let dirty=true
 function cull(camera,frustum){
   if(!camera.layers.test(mesh.layers))return
   for(const row of groups){
     const show=frustum.intersectsBox(row.box)
     if(show!==row.shown){row.shown=show;dirty=true}
   }
   if(!dirty)return
   dirty=false
   let used=0
   for(const row of groups){
     if(!row.shown)continue
     buffer.array.set(row.points,used);used+=row.points.length
   }
   mesh.geometry.instanceCount=used/buffer.stride
   mesh.visible=used>0
   if(used){
     buffer.clearUpdateRanges()
     buffer.addUpdateRange(0,used)
     buffer.needsUpdate=true
   }
 }
 registry.add(cull)
 return {
   reset(){
     dirty=true
     groups.length=0
     return groups
   },
   dispose(){registry.delete(cull);groups.length=0}
 }
}
