import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {inflateSync} from 'node:zlib'
import sharp from 'sharp'
import * as T from 'three'
import {N,decode} from '../src/world.js'
import {createFlight} from '../src/flight.js'
import {canopy} from '../src/flora-shadow.js'
import {bloomBed} from '../src/blossom-bed.js'
import {visibleRows} from '../src/visibility.js'
import {surfacePatch} from '../src/water.js'
import {buildCrossing} from '../src/crossing-art.js'
import {site,bearing,across,along,deck,soffit,platform,pavilion,blocksView} from '../src/crossing.js'

test('Distant tree shade is rooted, follows terrain and rasterizes each tile once',()=>{
 const heights=new Float32Array(N*N)
 function field(slope){
   for(let i=-7;i<=7;i++)for(let j=-7;j<=7;j++)
     heights[(N/2+j)*N+N/2+i]=slope*4*(i+j)/Math.SQRT2
   const shadow=canopy({heights})
   shadow.paint(0,0,[0,0,0,20,.8,1,0,.42])
   const shade=i=>shadow.texture.image.data[(N/2+i)*(N+1)]
   assert(shade(0)>140)
   assert.equal(shade(-3),0)
   shadow.paint(0,0,[-12,0,-12,20,.8,1,0,.42])
   assert.equal(shade(-3),0)
   shadow.texture.dispose()
   return shade
 }
 const flat=field(0),hill=field(.52),valley=field(-.5)
 assert(hill(1)>flat(1)&&hill(4)<flat(4))
 assert(valley(5)>flat(5)&&valley(1)<flat(1))
})

test('Overhead flowers use stable periodic area coverage and mip filtering',()=>{
 const a=bloomBed(),b=bloomBed()
 const image=a.image
 assert.equal(image.width,image.height)
 assert.equal(a.wrapS,T.RepeatWrapping)
 assert.equal(a.wrapT,T.RepeatWrapping)
 assert.equal(a.minFilter,T.LinearMipmapLinearFilter)
 assert(a.generateMipmaps)
 assert.deepEqual(image.data,b.image.data)
 const petals=image.data.filter((v,i)=>i%4===0&&v>0).length
 const density=petals/(image.width*image.height)
 assert(density>.12&&density<.48)
 a.dispose();b.dispose()
})

test('Arch and decorative meshes are finite and leave the central opening clear',()=>{
 for(const mesh of buildCrossing()){
   const {position,normal,paint}=mesh.attributes
   assert.equal(position.count,normal.count)
   assert.equal(position.count,paint.count)
   for(const a of [position,normal,paint])assert(a.array.every(Number.isFinite))
   for(let i=0;i<position.count;i++){
     if(Math.abs(position.getX(i))<8)assert(position.getY(i)>8)
   }
   mesh.dispose()
 }
})

const relief=decode(inflateSync(readFileSync('assets/relief.bin')))
const mask=await sharp('assets/biomes.webp').removeAlpha().raw().toBuffer()
function height(x,z){
 const u=x/4+N/2,v=z/4+N/2,du=u%1,dv=v%1,i=Math.floor(v)*N+Math.floor(u)
 const north=relief[i]*(1-du)+relief[i+1]*du
 const south=relief[i+N]*(1-du)+relief[i+N+1]*du
 return north*(1-dv)+south*dv
}
function pilot(){
 const world={
   height,ground:(x,z)=>Math.max(0,height(x,z)),
   slope:(x,z)=>Math.hypot(height(x-3,z)-height(x+3,z),height(x,z-3)-height(x,z+3))/6,
   forest:(x,z)=>mask[3*((Math.round(z/4)+N/2)*N+Math.round(x/4)+N/2)]/255
 }
 const avatar=()=>({root:new T.Group(),update(){}})
 const camera=new T.PerspectiveCamera(55,16/9,.1,24000),friend=avatar()
 const flight=createFlight(world,avatar(),friend,camera)
 flight.paired=true
 return {flight,camera,friend:friend.root.position}
}
const idle={x:0,y:0}
test('Map arrival clears the arch at cruise and boost, in both forms and at low FPS',()=>{
 for(const hz of [16,60])for(const light of [true,false])for(const fast of [true,false]){
   const {flight:f,camera,friend}=pilot()
   f.light=light;f.jump(6)
   const keys=new Set([fast?'ShiftLeft':'KeyW'])
   for(let i=0;i<6*hz;i++){
     f.step(1/hz,keys,idle)
     const p=f.p
     assert(Math.abs(across(p.x,p.z))<.01)
     assert(!blocksView(...camera.position.toArray()))
     for(const body of [p,friend]){
       if(Math.abs(along(body.x,body.z))<4)
         assert(body.y+2.31<soffit(across(body.x,body.z)))
     }
     if(along(p.x,p.z)<-12)break
   }
   assert(along(f.p.x,f.p.z)<-12)
 }
})

test('Vault limits ascent, offset approaches stay smooth and high approaches clear the crest and pavilion',()=>{
 const {flight:f}=pilot()
 f.light=true
 f.jump(-1,['',...site(0,0),2,bearing,-.158])
 for(let i=0;i<30;i++)f.step(1/60,new Set(['Space','ShiftLeft']),idle)
 assert(f.p.y>6&&f.p.y+2.4<soffit(0))
 for(const [u,y] of [[-9,3.3],[0,9.5],[pavilion,8]]){
   f.jump(-1,['',...site(u,73),y,bearing,-.151])
   let last=f.p.y
   for(let i=0;i<65;i++){
     f.step(1/60,new Set(['ShiftLeft']),idle)
     const v=along(f.p.x,f.p.z)
     if(v<30)assert(Math.abs(f.p.y-last)<2.25)
     last=f.p.y
     if(v<1.5)break
   }
   assert(Math.abs(along(f.p.x,f.p.z))<2)
   if(u<0)assert(f.p.y+2.32<soffit(u))
   else if(u===0)assert(f.p.y>deck(0)+1.57)
   else assert(f.p.y>platform+11.22)
 }
})
test('The wake patch is a continuous grid with less than 13 cm spacing near the pilot',()=>{
 const g=surfacePatch(),p=g.attributes.position
 const n=Math.sqrt(p.count)
 assert.equal(n%2,1)
 const m=(p.count-1)/2
 assert.equal(p.getX(m),0);assert.equal(p.getZ(m),0)
 assert(p.getX(m+1)<.13&&p.getZ(m+n)<.13)
 assert.equal(g.index.count,6*(n-1)**2)
 for(let j=1;j<n;j++){
   assert(p.getX(j)>p.getX(j-1))
   assert(p.getZ(j*n)>p.getZ((j-1)*n))
 }
 assert(p.getX(n-1)>16000)
 g.dispose()
})

test('Visibility is evaluated separately for the main view, reflection and shadow camera',()=>{
 const scene=new T.Scene(),eye=new T.PerspectiveCamera(50,16/9,.1,60)
 const mesh=new T.Mesh(new T.InstancedBufferGeometry(),new T.MeshBasicMaterial())
 const buf=new T.InstancedInterleavedBuffer(new Float32Array(24),8)
 const filters=visibleRows(scene,mesh,buf)
 const groups=filters.reset()
 for(const [id,y] of [[1,-8],[2,8],[3,40]]){
   const box=new T.Box3(new T.Vector3(-1,y-1,-6),new T.Vector3(1,y+1,-4))
   groups.push({box,points:new Float32Array([id,y,-5,0,0,0,0,0])})
 }
 const look=y=>{
   eye.position.y=y;eye.updateMatrixWorld()
   scene.onBeforeRender(null,scene,eye,null)
 }
 look(8);assert.equal(mesh.geometry.instanceCount,1);assert.equal(buf.array[0],2)
 const version=buf.version
 look(8);assert.equal(buf.version,version)
 look(-8);assert.equal(buf.array[0],1)
 look(0);assert(!mesh.visible)
 eye.layers.set(3);look(8);assert(!mesh.visible)
 mesh.layers.enable(3);look(8);assert(mesh.visible)
 filters.dispose()
 mesh.material.dispose();mesh.geometry.dispose()
})
