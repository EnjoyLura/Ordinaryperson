import * as T from 'three'
import {visibleRows} from './visibility.js'
import {seed} from './flora-shapes.js'
import {pressureWave,plantWind} from './aerodynamics.js'
import {contact} from './shadows.js'
import {brokenLight} from './air.js'
import {clamp,ease} from './world.js'

export const bladeRanges=[10,18,22]
const TAU=Math.PI*2
const {sin,cos}=Math
// Grasses, cosmos, daisies, larkspur and lakeside reeds. Positions are in
// metres. Each stem and its petals bend about the same root in the wind.
function plant(species){
 const positions=[],pigments=[],hinges=[],faces=[],r=seed(5337+species*776)
 let baseX=0,baseZ=0,headX=0,headZ=0
 const point=(x,y,z,hue,intensity)=>{
   positions.push(x,y,z)
   pigments.push(hue,intensity)
   // The 19 blades in a tuft do not all touch a boot at once. Keep
   // each blade's own base, and each petal's lever about its flower head.
   if(hue===1||hue===2)hinges.push(x-headX,z-headZ)
   else hinges.push(baseX,baseZ)
   return positions.length/3-1
 }
 function strip(rows,fn){
   for(let j=0;j<=rows;j++){
     const k=fn(j/rows)
     if(j>0)faces.push(k-3,k-2,k-1,k-1,k-2,k)
   }
 }
 function blade(x,y,z,h,a,w,bend,rise,shade,n=3){
   if(species===0||species===4){baseX=x;baseZ=z}
   return strip(n,t=>{
     const s=sin(a),c=cos(a),sway=bend*(t*.42+.58*t*t)
     const d=w*(.52+.49*sin(t*3.71))*(1-.98*t**4)
     const v=y+t*h+rise*sin(t*Math.PI),l=shade*(.38+.74*t)
     point(x+c*sway+s*d,v,z+s*sway-c*d,0,l*1.16)
     return point(x+c*sway-s*d,v,z+s*sway+c*d,0,l)
   })
 }
 function stem(x,h,z,w,l=1){
   baseX=baseZ=0
   for(let j=0;j<2;j++){
     strip(3,t=>{
       const dx=j?w:0,dz=j?0:w,light=l*(.59+t*.34)
       const y=-.049+(h+.049)*t
       point(x*t*t-dx,y,z*t*t-dz,0,light)
       return point(x*t*t+dx,y,z*t*t+dz,0,light)
     })
   }
 }
 if(species===0||species===4){
   const wet=species===4
   for(let j=0;j<(wet?21:19);j++){
     const a=r()*TAU,d=(.08+r()*.14),f=r()
     const h=wet?.47+.78*f:.158+.253*f
     blade(d*cos(a),-.031,d*sin(a),h,a+.71*r(),wet?.015:.011+.009*r(),.113+h*(.27+r()*.57),.04+.076*r(),.91+r()*.31,wet?5:3)
   }
   if(wet){
     for(let j=0;j<4;j++){
       const a=2.39*j,x=.32*cos(a),z=.32*sin(a),h=.72+r()*.64
       stem(x,h,z,.006)
       const dy=.17+.15*r()
       for(let i=0;i<6;i++){
         const b=TAU*i/6,c=TAU*(i+1)/6
         strip(4,t=>{
           const w=.021*(.14+sin(t*Math.PI)**.49)
           const p=x+t*.041,y=h+dy*t,q=z+t*.023
           point(p+cos(b)*w,y,q+sin(b)*w,3,.81+.24*cos(b))
           return point(p+cos(c)*w,y,q+sin(c)*w,3,.81+.24*cos(c))
         })
       }
     }
   }
 }else{
   const spike=species===3
   const h=spike?.815:.537
   const x=.075+(r()-.5)*.2,z=.101-r()*.237
   stem(x,h,z,.0038,.89)
   for(let i=0;i<6;i++){
     const t=.15+i*.097,a=i*2.39
     blade(t*t*x,h*t,t*t*z,.044+.091*r(),a,.012+.015*r(),.069+r()*.104,.044,.87+.19*r())
   }
   if(spike){
     for(let j=0;j<46;j++){
       const t=j/45,a=j*2.4+.39*r(),k=.58+.41*(1-t)
       const w=(.019+.013*r())*k,y=h-.294+t*.298
       const c=x*(y/h)**2,z0=z*(y/h)**2
       headX=c;headZ=z0
       const center=point(c,y,z0,1,.48)
       for(let i=0;i<6;i++){
         const b=TAU*i/5,dx=w*(1.12+.48*cos(b))
         const e=point(c+cos(a)*dx+sin(a)*w*cos(b)*.88,
           y+.7*w+w*sin(b)*.88,z0+sin(a)*dx-cos(a)*w*cos(b)*.88,1,.76+.4*t+.12*sin(b))
         if(i)faces.push(center,e-1,e)
       }
     }
   }else{
     const broad=species===1
     const radius=broad?.059:.046,n=broad?8:12
     headX=x;headZ=z
     const head=(dx,dy,dz,hue,light)=>point(x+dx,h+dy+.31*dx+.29*dz,z+dz,hue,light)
     const core=head(0,.014,0,2,1.16)
     for(let j=0;j<n;j++){
       const a=TAU*j/n,length=radius*(.83+.28*r())
       const tilt=(broad?.22:.11)+.4*r(),lum=.88+.22*r()
       const petal=(s,t,luminance)=>{
         const u=length*s,w=length*t*(broad?.53:.346)
         return head(cos(a)*u-sin(a)*w,length*tilt*(s**1.76)+.008*t*t,
           sin(a)*u+cos(a)*w,1,lum*luminance)
       }
       const a0=petal(0,0,.43),left=petal(.52,-.71,.9),mid=petal(.62,0,.97),right=petal(.54,.66,.92)
       const leftTip=petal(.924,-.48,1.09),tip=petal(1.01,0,1.12),rightTip=petal(.91,.47,1.09)
       faces.push(a0,left,mid,mid,right,a0,mid,left,leftTip,mid,leftTip,tip,mid,tip,rightTip,mid,rightTip,right)
       const p=head(.014*cos(a),.006,.014*sin(a),2,.81)
       const b=a+TAU/n
       const q=head(.014*cos(b),.006,.014*sin(b),2,.83)
       faces.push(core,p,q)
     }
   }
 }
 const geo=new T.InstancedBufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
 geo.setAttribute('petal',new T.Float32BufferAttribute(pigments,2))
 geo.setAttribute('hinge',new T.Float32BufferAttribute(hinges,2))
 geo.setIndex(faces)
 geo.computeVertexNormals()
 return geo
}

const vertex=/*glsl*/`
${contact}
${brokenLight}
${pressureWave}
attribute vec4 root,variant;
attribute vec2 petal,hinge;
uniform float uTime;
${plantWind}
uniform sampler2D treeCover;
varying vec3 pigment;
uniform vec3 observer;
void main(){
  float dist=length(root.xyz-observer);
  float range=variant.w;
  float proximity=1.-smoothstep(range*.651,range,dist);
  if(proximity<.005){gl_Position=vec4(2.,2.,2.,1.);return;}
  float a=variant.x*6.283185;
  mat2 rot=mat2(cos(a),sin(a),-sin(a),cos(a));
  vec3 d=position*root.w;
  d.xz=rot*d.xz;
  vec3 norm=normal;norm.xz=rot*norm.xz;
  float y=max(0.,d.y);
  float bend=.112*sin(dot(root.xz,vec2(.39,.28))-1.97*uTime)+.049*sin(root.z*.76+3.4*uTime+a*.53);
  bend+=weatherSurface.z*(.283+.993*bend);
  d.xz+=vec2(.94,.48)*bend*y*y*1.44;
  vec3 gust=partGrass(root.xyz,4);
  vec3 wave=surge(root.xyz);
  d.xz+=(gust.xy*1.14+wave.xy)*y;
  d.y-=max(wave.z,gust.z)*y*.818;
  bool flowerHead=petal.x>.5&&petal.x<2.5;
  vec2 offset=rot*hinge*root.w;
  vec4 touch=stemContact(root.xz+(flowerHead?vec2(0.):offset));
  if(touch.z+touch.w>.0){
    // Anchor the roots. Upper stems flex further and the flower heads
    // follow a moment later, nodding once as the load is taken away.
    float upper=smoothstep(.012,.50,y);
    float lag=(touch.w-touch.z)*upper;
    float press=clamp(touch.z+(.57+.19*variant.x)*lag,.0,1.);
    float arc=.38+.64*upper;
    vec2 lean=touch.xy*arc*(1.+.57*lag);
    d.xz+=y*lean;
    d.y-=y*arc*(.18*press+.40*press*press);
    if(flowerHead){
      float nod=dot(offset,lean)*(.86+.37*lag);
      d.y-=nod;
      d.xz-=.48*nod*lean;
    }
    norm=normalize(norm+vec3(lean.x*norm.y,-dot(norm.xz,lean),lean.y*norm.y));
  }
  // Fade into the short turf with overlapping taper. The plan area of
  // curved grass tips remains visible even directly above the patch.
  d.y*=.66+.34*proximity;
  d.y-=.134*(1.-proximity);
  if(petal.x<.5)d.xz*=.73+.27*proximity;
  // Part meadow stems near the observer so a low lens is not engulfed.
  float clearance=smoothstep(.39,1.03,length(root.xz-observer.xz)+max(.0,observer.y-root.y-1.25));
  d.y=d.y*clearance-.23*(1.-clearance);
  vec3 p=root.xyz+d;
  float hue=variant.z;
  vec3 blossom=hue<.28?vec3(.517,.251,.896):hue<.59?vec3(.955,.106,.247):
    hue<.75?vec3(.98,.901,.779):vec3(1.,.501,.028);
  vec3 leaf=mix(vec3(.058,.143,.021),vec3(.32,.478,.064),variant.x);
  leaf*=mix(vec3(.31,.35,.47),vec3(1.13,1.03,.89),smoothstep(-.031,.33,y));
  vec3 albedo=petal.x<.5?leaf:petal.x<1.5?blossom:petal.x<2.5?vec3(1.,.484,.037):vec3(.294,.121,.047);
  vec3 N=normalize(norm+vec3(.0001,.07,.0));
  float scatter=abs(dot(N,uSun));
  float cover=texture2D(treeCover,(root.xz+4610.)/9216.).r;
  float light=variant.y*sunVisibility(root.xyz)*(1.-cover*.36)*(.22+.78*contactShadow(p,.00014));
  float glow=.43+.64*scatter;
  albedo*=1.-.076*weatherSurface.x;
  if(weatherSurface.y>0.){
    float cap=smoothstep(.09,.77,abs(N.y))*(1.-.41*cover)*smoothstep(.019,.28,y);
    albedo=mix(albedo,vec3(.804,.903,1.),weatherSurface.y*cap*(flowerHead?.49:.92));
  }
  vec3 illum=skyFill*vec3(.256,.314,.464)+keyLight*light*glow*vec3(1.27,1.146,.816);
  pigment=albedo*petal.y*mix(petal.y,1.,.46*(1.-step(.5,petal.x)))*illum*(.91+.19*variant.x)*(1.-gust*.16)*(1.-.13*touch.z);
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}
`
const fragment=`varying vec3 pigment;
void main(){gl_FragColor=vec4(pigment,1.);}`

const tile=6,samples=416
// A sample emits at most one plant of each kind. Reuse one full tile
// per kind while seeding, then retain only the populated prefix.
function tileBuffer(){
 const data=new Float32Array(samples*7)
 let n=0
 return {
   push(x,y,z,size,seed,light,hue){
     data[n++]=x;data[n++]=y;data[n++]=z;data[n++]=size
     data[n++]=seed;data[n++]=light;data[n++]=hue
   },
   finish(){const saved=data.slice(0,n);n=0;return saved}
 }
}
function sow(world,i,j,patches){
 const rand=seed(Math.imul(i,0x874cd139)^Math.imul(j,0xa9fb5e61))
 for(let n=0;n<samples;n++){
   const x=tile*(i+rand()),z=tile*(j+rand())
   const h=world.height(x,z)
   if(h<-.38||h>714)continue
   const slope=world.slope(x,z)
   if(slope>.85)continue
   const forest=world.forest(x,z)
   if(rand()<forest*.58)continue
   const patch=.51+.253*sin(x*1.21+z*.51)+.224*cos(z*1.67-x*.36)
   const light=world.shade(x,z)*(1.-.38*forest)
   if(h<1.06&&h<.46+.21*sin(x*.67+z*.41)+.12*sin(z*.94+x*.13)+.26){
     const group=.58+.23*cos(x*.813+z*.338)+.12*sin(z*.53)
     if(h>.142&&rand()<ease(.12,.71,h)*.37)patches[0].push(x,h,z,.46+.43*rand(),rand(),light,0)
     if(group>.62&&rand()<.028+.14*patch)patches[4].push(x,h-.06,z,.55+.46*rand()+.236*patch,rand(),light,0)
     continue
   }
   const chance=world.flower(x,z)
   const size=(.57+.54*rand()+.31*patch)*(1-.47*ease(.2,.89,slope))
   if(rand()<.85)patches[0].push(x,h,z,size,rand(),light,0)
   if(rand()>.79*chance+.027)continue
   const hue=rand()<.13?rand():world.flowerHue(x,z)
   const kind=hue<.28&&rand()<.67?3:rand()<.53?1:2
   patches[kind].push(x,h,z,size,rand(),light,hue)
 }
 return patches.map(p=>p.finish())
}

export function wildflowers(scene,world,uniforms){
 const patches=Array.from({length:5},tileBuffer)
 const observer=uniforms.observer={value:new T.Vector3()}
 const mat=new T.ShaderMaterial({uniforms,side:T.DoubleSide,vertexShader:vertex,fragmentShader:fragment})
 const plants=[0,1,2,3,4].map((id)=>{
   const geo=plant(id)
   const capacity=[24600,7200,7200,7200,4200][id]
   const b=new T.InstancedInterleavedBuffer(new Float32Array(8*capacity),8)
   b.setUsage(T.StreamDrawUsage)
   geo.setAttribute('root',new T.InterleavedBufferAttribute(b,4,0))
   geo.setAttribute('variant',new T.InterleavedBufferAttribute(b,4,4))
   geo.instanceCount=0
   const m=new T.Mesh(geo,mat)
   m.layers.enable(5)
   m.name=['草叶','秋英','雏菊','翠雀','香蒲'][id]
   m.frustumCulled=false;m.visible=false
   scene.add(m)
   return {m,geo,staging:new Float32Array(8*capacity),capacity,id,visibility:visibleRows(scene,m,b)}
 })
 const cache=new Map()
 const anchor=new T.Vector3(1e8,1e8,1e8)
 let tier=-1
 function update(camera,q){
   observer.value.copy(camera.position)
   if(anchor.distanceToSquared(camera.position)<7.5&&tier===q)return
   anchor.copy(camera.position);tier=q
   const reach=bladeRanges[q]
   const {x,y,z}=anchor,cx=Math.floor(x/tile),cz=Math.floor(z/tile)
   const nearby=[]
   if(y<775){
     const bound=reach+tile+3
     const steps=Math.ceil(bound/tile)
     for(let i=cx-steps;i<=cx+steps;i++)for(let j=cz-steps;j<=cz+steps;j++){
       const px=(i+.5)*tile,pz=(j+.5)*tile
       const dist=(px-x)**2+(world.height(px,pz)-y)**2+(pz-z)**2
       if(dist>bound**2)continue
       const key=i*100000+j
       let plot=cache.get(key)
       if(!plot){plot={i,j,patch:sow(world,i,j,patches)};cache.set(key,plot)}
       nearby.push([dist,plot])
     }
   }
   nearby.sort((a,b)=>a[0]-b[0])
   scene.userData.inGrass=false
   for(const {staging,visibility,id,capacity} of plants){
     const rows=visibility.reset()
     const radius=reach*(id===4?1.07:id===3?.58:id===0?1:.709)
     let n=0
     for(const [dist,plot] of nearby){
       if(dist>(radius+7.3)**2)break
       const data=plot.patch[id],first=n
       let low=Infinity,high=-Infinity
       for(let j=0;j<data.length&&n<capacity;j+=7){
         if((x-data[j])**2+(y-data[j+1])**2+(z-data[j+2])**2>(radius+3.2)**2)continue
         const pos=8*n++
         for(let l=0;l<7;l++)staging[pos+l]=data[j+l]
         staging[pos+7]=radius
         low=Math.min(low,data[j+1])
         high=Math.max(high,data[j+1])
       }
       if(n>first){
         // Include the full range of wind and the rider's slipstream.
         const a=plot.i*tile,b=plot.j*tile,pad=id===4?2.73:1.83
         const box=new T.Box3(new T.Vector3(a-pad,low-.54,b-pad),new T.Vector3(a+tile+pad,high+pad,b+tile+pad))
         rows.push({box,points:staging.subarray(first*8,n*8)})
       }
     }
     if(n)scene.userData.inGrass=true
   }
   for(const [k,{i,j}] of cache)if(Math.abs(cx-i)>5||Math.abs(cz-j)>5||!nearby.length)cache.delete(k)
 }
 return {update,dispose(){
   cache.clear()
   for(const {m,geo,visibility} of plants){visibility.dispose();scene.remove(m);geo.dispose()}
   mat.dispose()
 }}
}
