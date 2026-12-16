import * as T from 'three'
import {visibleRows} from './visibility.js'
import {seed} from './flora-shapes.js'
import {pressureWave,plantWind} from './aerodynamics.js'
import {contact} from './shadows.js'
import {brokenLight} from './air.js'
import {clamp,ease} from './world.js'

// The band between hand-modelled foreground plants and filtered turf.
// Each instance covers about a square metre with seven root clusters.
// Roots stay put when the camera crosses from side to overhead views.
export const pastureReach=[34,59,73]
export function bentGrass(){
 const pos=[],shade=[],index=[],rand=seed(25798053)
 for(let k=0;k<7;k++){
   const a=k*2.39996,d=.68*Math.sqrt((k+.11)/7)
   const u=d*Math.cos(a),v=d*Math.sin(a),height=.17+.17*rand()
   for(let i=0;i<6;i++){
     const theta=i*2.39996+rand()+a
     const c=Math.cos(theta),s=Math.sin(theta)
     const length=.146+.234*rand(),w=.014+.023*rand()
     const rise=height*(.58+.77*rand()),l=.71+.49*rand()
     const r=.012+.087*rand()
     const x=u+c*r,z=v+s*r
     const n=pos.length/3
     function xy(t,side,y,lit){
       pos.push(x+c*t*length+s*w*side,y,z+s*t*length-c*w*side)
       shade.push(lit*l,.19+.62*k/7)
     }
     xy(0,-.65,-.056,.261);xy(0,.65,-.056,.245)
     xy(.37,-1,rise*.77,.747);xy(.37,1,rise*.765,.914)
     xy(1,0,rise*(.78+.39*rand()),1.16)
     index.push(n,n+1,n+2,n+1,n+3,n+2,n+2,n+3,n+4)
   }
 }
 const g=new T.InstancedBufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
 g.setAttribute('tint',new T.Float32BufferAttribute(shade,2))
 g.setIndex(index)
 return g
}

const vertex=/*glsl*/`
${brokenLight}
${contact}
${pressureWave}
attribute vec4 root,field;
attribute vec2 tint;
${plantWind}
uniform float uTime,uBlades,pastureEnd;
uniform sampler2D treeCover,relief;
uniform vec3 observer;
varying vec3 pigment;
void main(){
  float dist=length(observer-root.xyz);
  float farLimit=pastureEnd*(.92+.08*field.w);
  float growth=smoothstep(uBlades*.47,uBlades*.935,dist)*(1.-smoothstep(.64*farLimit,farLimit,dist));
  if(growth<.004){gl_Position=vec4(2.,2.,2.,1.);return;}
  float rotation=6.283185*field.x;
  mat2 rot=mat2(cos(rotation),sin(rotation),-sin(rotation),cos(rotation));
  vec2 xy=root.xz+rot*position.xz;
  float y=position.y*root.w;
  float wave=sin(dot(xy,vec2(.39,.28))-1.97*uTime);
  float sway=.103*wave+.053*sin(xy.y*.76+3.4*uTime+.53*rotation);
  float level=textureLod(relief,(xy+4610.)/9216.,0.).r;
  vec3 p=vec3(xy.x,level+y*(.39+.61*growth)-.13*(1.-growth),xy.y);
  sway+=weatherSurface.z*(.22+.89*sway);
  p.xz+=vec2(.92,.45)*y*(sway+.07+field.w*.14);
  if(dist<43.&&(meadowArea.w>.0||uWake[0].w>.01||escortGust>.0||surgeOrigin.w<1.28)){
    vec4 touch=stemContact(xy);
    vec3 gust=partGrass(p,4);
    vec3 burst=surge(p);
    p.xz+=y*(gust.xy*1.16+burst.xy+touch.xy*(.43+.54*smoothstep(.01,.38,y)));
    p.y-=y*(max(burst.z,gust.z)*.78+touch.z*(.18+.34*touch.z));
  }
  float cover=textureLod(treeCover,(xy+4610.)/9216.,0.).r;
  float light=field.y*sunVisibility(root.xyz)*(1.-cover*.46)*(.27+.73*contactShadow(p,.00014));
  float gold=clamp(.48*field.z+.26*field.w+.29*tint.y,.0,1.);
  vec3 leaf=mix(vec3(.024,.104,.015),vec3(.383,.499,.066),gold);
  leaf*=1.-.12*weatherSurface.x;
  if(weatherSurface.y>0.){
    float tip=smoothstep(.16,.93,tint.x+.19*field.w+.10*gold);
    leaf=mix(leaf,vec3(.761,.856,.941),weatherSurface.y*tip*(1.-.59*cover)*.92);
  }
  vec3 illum=skyFill*vec3(.32,.372,.444)+keyLight*light*vec3(.838,.761,.649);
  float edge=dot(vec2(cos(rotation),sin(rotation)),uSun.xz);
  float folded=smoothstep(.14,1.24,tint.x)*(.88+.18*edge+.18*tint.y);
  pigment=leaf*illum*(.237+.995*folded)*(.918+.17*field.w);
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}
`
const fragment='varying vec3 pigment; void main(){gl_FragColor=vec4(pigment,1.);}'

const tile=10
function populate(world,i,j,staging){
 const rand=seed(Math.imul(i,0x68201421)^Math.imul(j,0xc2282a03))
 let used=0
 let low=Infinity,high=-Infinity
 for(let k=0;k<121;k++){
   const x=tile*(i+(k%11+rand())/11),z=tile*(j+(Math.floor(k/11)+rand())/11)
   const y=world.height(x,z)
   if(y<.32||y>717)continue
   const trees=world.forest(x,z),slope=world.slope(x,z)
   if(slope>.75||rand()<trees*.67)continue
   const local=clamp(.53+.203*Math.sin(x*.764+z*.15)+.137*Math.cos(z*1.181-x*.71)+.091*Math.cos(x*.227+z*.31))
   const height=(.62+.34*local+.372*rand())*(1-ease(.43,.88,slope))*(.54+.46*ease(.25,1.38,y))
   staging[used++]=x;staging[used++]=y;staging[used++]=z;staging[used++]=height
   staging[used++]=rand();staging[used++]=world.shade(x,z)*(1-.37*trees)
   staging[used++]=local;staging[used++]=rand()
   low=Math.min(low,y)
   high=Math.max(high,y)
 }
 const box=new T.Box3(new T.Vector3(i*tile-2,low-1,j*tile-2),new T.Vector3((i+1)*tile+2,high+1.62,(j+1)*tile+2))
 return {i,j,box,points:staging.slice(0,used)}
}

export function pasture(scene,world,shared){
 const end={value:pastureReach[1]}
 const mat=new T.ShaderMaterial({uniforms:{...shared,pastureEnd:end},side:T.DoubleSide,vertexShader:vertex,fragmentShader:fragment})
 const g=bentGrass(),cells=21
 const staging=new Float32Array(121*8)
 const instances=new T.InstancedInterleavedBuffer(new Float32Array(cells**2*121*8),8)
 instances.setUsage(T.StreamDrawUsage)
 g.setAttribute('root',new T.InterleavedBufferAttribute(instances,4,0))
 g.setAttribute('field',new T.InterleavedBufferAttribute(instances,4,4))
 g.instanceCount=0
 const mesh=new T.Mesh(g,mat)
 mesh.frustumCulled=false;mesh.visible=false;mesh.name='草坡'
 scene.add(mesh)
 const visibility=visibleRows(scene,mesh,instances)
 const anchor=new T.Vector3(1e8,1e8,1e8),cache=new Map()
 function update(camera,q){
   if(end.value===pastureReach[q]&&anchor.distanceToSquared(camera.position)<22)return
   const reach=end.value=pastureReach[q]
   const {x,y,z}=anchor.copy(camera.position)
   const cx=Math.floor(x/tile),cz=Math.floor(z/tile)
   const bound=reach+16.8,steps=Math.ceil(bound/tile)
   const rows=visibility.reset()
   if(y<838)for(let i=cx-steps;i<=cx+steps;i++)for(let j=cz-steps;j<=cz+steps;j++){
     const u=(i+.5)*tile,v=(j+.5)*tile
     const d=(x-u)**2+(z-v)**2+(world.height(u,v)-y)**2
     if(d>bound*bound)continue
     const key=i+','+j
     let patch=cache.get(key)
     if(!patch){patch=populate(world,i,j,staging);cache.set(key,patch)}
     if(patch.points.length)rows.push(patch)
   }
   for(const [key,t]of cache)if(y>=838||Math.abs(cx-t.i)>steps+1||Math.abs(cz-t.j)>steps+1)cache.delete(key)
 }
 return {update,dispose(){cache.clear();visibility.dispose();scene.remove(mesh);g.dispose();mat.dispose()}}
}
