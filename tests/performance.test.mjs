import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {depthPrime,visibleRows} from '../src/visibility.js'
import {pageSize,plotPool} from '../src/plot-pool.js'
import {temporal} from '../src/temporal.js'
import {entrainment} from '../src/entrainment.js'
import {cloudTrack,maxLinks} from '../src/cloudflow.js'

test('A reflected view and a shadow pass reuse independent visible rows and the matching depth mesh',()=>{
 const scene=new T.Scene(),base=new T.InstancedBufferGeometry()
 const buffer=new T.InstancedInterleavedBuffer(new Float32Array(24),8)
 base.setIndex([0,1,2])
 base.setAttribute('position',new T.Float32BufferAttribute([0,0,0,1,0,0,0,1,0],3))
 base.setAttribute('site',new T.InterleavedBufferAttribute(buffer,4,0))
 base.setAttribute('axis',new T.InterleavedBufferAttribute(buffer,4,4))
 const mesh=new T.Mesh(base,new T.ShaderMaterial())
 mesh.layers.enable(3);scene.add(mesh)
 const tiles=visibleRows(scene,mesh,buffer)
 depthPrime(scene,mesh,-2)
 const [depth]=mesh.children
 assert.equal(depth.material.colorWrite,false)
 assert.equal(depth.material.uniforms,mesh.material.uniforms)
 const main=new T.PerspectiveCamera(60,1,.1,50),reflection=main.clone()
 reflection.userData.reflection=true
 const sun=new T.OrthographicCamera(-3,3,3,-3,.1,50)
 sun.layers.set(3)
 assert.equal(depth.layers.test(sun.layers),false)
 const row=x=>({points:new Float32Array(8).fill(x),
   box:new T.Box3(new T.Vector3(x-1,-1,-11),new T.Vector3(x+1,1,-9))})
 const all=[row(0),row(31),row(62)]
 tiles.reset().push(...all)
 function draw(camera,x){
   camera.position.x=x;camera.updateMatrixWorld()
   scene.onBeforeRender(null,scene,camera,null)
   if(!mesh.visible)return
   const {geometry:g,material:m}=mesh
   assert.equal(g.index,base.index)
   assert.equal(g.attributes.position,base.attributes.position)
   assert.equal(g.attributes.axis.offset,4)
   assert.equal(g.instanceCount,1)
   assert.equal(depth.geometry,g)
   assert.equal(m.depthFunc,camera===sun?T.LessEqualDepth:T.EqualDepth)
   assert.equal(m.depthWrite,camera===sun)
   return g.attributes.site.data
 }
 assert.equal(draw(main,0),buffer)
 const mirror=draw(reflection,31),shadow=draw(sun,62)
 assert.notEqual(mirror,shadow)
 for(const [camera,x,data] of [[main,0,buffer],[reflection,31,mirror],[sun,62,shadow]]){
   const before=data.version
   assert.equal(draw(camera,x),data)
   assert.equal(data.version,before)
   assert.equal(data.array[0],x)
 }
 assert.equal(draw(main,100),undefined)
 assert.equal(draw(main,31).array[0],31)
 const before=mirror.version
 all[1].points.fill(111)
 tiles.reset().push(...all)
 assert.equal(draw(reflection,31).array[0],111)
 assert.equal(mirror.version,before+1)
 tiles.dispose()
 assert.equal(mesh.geometry,base)
})

test('Refraction reuses only the next TAA output and leaves the previous frame readable across resizes',()=>{
 const taa=temporal({type:T.HalfFloatType}),camera=new T.PerspectiveCamera(56,1,.12,24000)
 const p=new T.Vector3(3,9,-11)
 const target=new T.WebGLRenderTarget(1920,1080,{depthTexture:new T.DepthTexture(1920,1080)})
 const history=[]
 let active
 const renderer={
   setRenderTarget(rt){active=rt},
   render(mesh){
     const u=mesh.material.uniforms
     assert.notEqual(u.previousImage.value,active.texture)
     assert.equal(u.currentImage.value,target.texture)
     if(history.length)assert.equal(u.previousImage.value,history.at(-1).texture)
     assert.equal(u.enable.value,+(![0,3].includes(history.length)))
   }
 }
 for(let i=0;i<8;i++){
   if(i===3)target.setSize(2419,1359)
   taa.begin(camera,target,{})
   const scratch=taa.scratch(target)
   assert.equal(scratch.width,target.width)
   assert.equal(scratch.height,target.height)
   assert.equal(scratch.texture.type,T.HalfFloatType)
   assert.equal(scratch.depthBuffer,false)
   const output=taa.filter(renderer,camera,target,i/60,p,0)
   assert.equal(output,scratch)
   assert.equal(active,output)
   history.push(output)
 }
 assert.equal(new Set(history).size,2)
})

test('Plant pages preserve all eight floats, reuse unchanged tiles and bound pending uploads',()=>{
 const pool=plotPool(260,4),{texture}=pool
 const plot=(n,start)=>({plants:Float32Array.from({length:8*n},(_,i)=>start+i/7)})
 const a=plot(65,1),b=plot(129,120),c=plot(66,-263)
 const {data,width}=texture.image
 const check=p=>{
   let start=0
   for(let i=0;i<p.points.length;i+=2){
     const offset=p.points[i]*8*pageSize,count=p.points[i+1]*8
     assert(count>0&&count<=8*pageSize)
     assert.equal(Math.floor(offset/(4*width)),Math.floor((offset+count-1)/(4*width)))
     assert.deepEqual(data.subarray(offset,offset+count),p.plants.subarray(start,start+count))
     start+=count
   }
   assert.equal(start,p.plants.length)
 }
 pool.publish([a,b,c])
 for(const p of [a,b,c])check(p)
 assert.equal(texture.updateRanges.length,7)
 texture.clearUpdateRanges();texture.onUpdate()
 const version=texture.version,keep=b.points
 pool.publish([c,b,a])
 assert.equal(texture.version,version)
 assert.equal(b.points,keep)
 const old=[a.points[0],a.points[2]]
 for(let i=0;i<80;i++){
   const next=plot(65,-i*1.73)
   pool.publish([b,c,next])
   check(next)
   assert.deepEqual([next.points[0],next.points[2]],old)
 }
 assert.equal(a.points,null)
 assert.equal(texture.updateRanges.length,2)
 check(b);check(c)
 pool.publish([])
 assert.equal(b.points,null);assert.equal(c.points,null)
 pool.dispose()
})

test('Spray and petals upload the unsent part of the ring, including a wrap and skipped draws',()=>{
 const cloud=entrainment(new T.Scene(),{})
 for(const [wet,group,fan] of [[true,cloud.drops,4],[false,cloud.petals,3]]){
   const geo=group.mesh.geometry,data=geo.attributes.root.data
   const capacity=data.count
   const emit=i=>cloud.emit(wet,i,2,3,1,1,0,132,1,1,.8,2,.4,1)
   for(let i=0;i<capacity-2;i++)emit(i)
   cloud.update(1);data.onUploadCallback()
   const before=data.version
   cloud.update(1);assert.equal(data.version,before)
   emit(41);cloud.update(1)
   emit(42);emit(43);emit(44);cloud.update(1)
   assert.deepEqual(data.updateRanges,[{start:(capacity-2)*16,count:32},{start:0,count:32}])
   assert.equal(data.array[0],43);assert.equal(data.array[16],44)
   assert.equal(geo.instanceCount,fan*capacity)
   data.onUploadCallback()
   for(let i=0;i<=capacity;i++)emit(i)
   cloud.update(1)
   assert.deepEqual(data.updateRanges,[]) // A full buffer upload.
   assert.equal(group.mesh.visible,true)
   cloud.update(5)
   assert.equal(group.mesh.visible,false)
   assert.equal(geo.instanceCount,0)
   emit(1);cloud.update(1)
   assert.deepEqual(data.updateRanges,[{start:0,count:16}])
   cloud.reset()
 }
 cloud.dispose()
})

test('Cloud wake bounds agree with an exhaustive search on looping, reversing and disconnected paths',()=>{
 const {advance,uniforms}=cloudTrack()
 const links=uniforms.vortexData.value,tail=uniforms.vortexTail.value
 const p=new T.Vector3(),v=new T.Vector3(),offset=new T.Vector3()
 let skipped=0,older=0
 function nearest(point,trim){
   let best=92*92,winner=-1
   for(let i=0;i<uniforms.vortexTotal.value;i++){
     if(trim&&i>=2){
       offset.copy(point).clamp(tail[2*i],tail[2*i+1])
       if(offset.distanceToSquared(point)>best){skipped++;break}
     }
     const a=links[i*4],b=links[i*4+1],c=links[i*4+2]
     offset.subVectors(point,a)
     const u=T.MathUtils.clamp(offset.dot(b)*c.x,0,1)
     const d=offset.addScaledVector(b,-u).lengthSq()
     if(d<best){best=d;winner=i}
   }
   return winner
 }
 for(const origin of [0,2000000]){
   for(let j=0;j<=450;j++){
     const t=j/60
     p.set(origin+95*Math.sin(t*1.9),1310+23*Math.sin(t*2.19),76*Math.sin(t*3.8))
     v.set(180.5*Math.cos(t*1.9),50.37*Math.cos(t*2.19),288.8*Math.cos(t*3.8))
     advance(t,p,v,1,true,!j,t>2&&t<3?0:1)
     if(j<120||j%15)continue
     const n=uniforms.vortexTotal.value
     assert(n>=4&&n<=maxLinks)
     for(let i=0;i<n;i++){
       const bounds=new T.Box3(tail[2*i],tail[2*i+1])
       for(let k=i;k<n;k++){
         const start=new T.Vector3().copy(links[4*k])
         assert(bounds.containsPoint(start))
         assert(bounds.containsPoint(start.add(links[4*k+1])))
       }
     }
     for(let id=1;id<=260;id++){
       const point=new T.Vector3(origin+147*Math.sin(id*2.13),1310+65*Math.cos(id*.67),124*Math.sin(id*1.7))
       const full=nearest(point,false)
       if(full>=n/2)older++
       assert.equal(nearest(point,true),full)
     }
   }
 }
 assert(skipped>100&&older>100)
})
