import * as T from 'three'
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js'
import {visibleRows,depthPrime} from './visibility.js'
import {aerial,brokenLight} from './air.js'
import {contact,cast} from './shadows.js'
import {seed} from './flora-shapes.js'
import {spillway,ledgeRocks} from './cascades.js'
import {plantedOut} from './crossing.js'
import {ease} from './world.js'

const rockVertex=/*glsl*/`
#ifdef OUTCROP
  invariant gl_Position;
#endif
attribute vec4 site,axis;
uniform sampler2D relief;
uniform float reach,uCaster;
uniform vec4 uShadowRegion;
varying vec3 worldPoint,geomN;
varying vec3 wp;
varying vec4 strata;
void main(){
  vec3 view=mix(cameraPosition,uShadowRegion.xyz,uCaster);
  float d=length(view-site.xyz);
  float fade=1.-smoothstep(.79*reach,reach,d);
  if(fade<.001){
    gl_Position=vec4(2.,2.,2.,1.);
    return;
  }
  vec3 p=position;
  float wave=site.w*6.283185;
  p.x+=.136*sin(4.9*p.z+wave)+p.y*(site.w-.5)*.51;
  p.z+=.11*sin(4.3*p.x+wave*.76);
  p.y+=p.x*.114*cos(wave)+.076*sin(wave+p.z*4.);
  #ifdef OUTCROP
    // Granite sheets: the uphill face is buried and the exposed side
    // forms a broken ledge. Keep the overhang coherent across triangles.
    float split=smoothstep(-.31,.28,p.y+.14*p.z*cos(wave));
    p.x+=.118*(split-.5)+.076*sin(4.*p.y+wave*.4);
    p.z+=.115*(split-.5)*cos(wave);
    p.y+=.106*sin(2.71*p.z+wave)-.144*p.x;
    p.xz*=.87;
  #endif
  p*=axis.xyz;
  p.y-=(1.-fade)*axis.y*1.18;
  mat2 turn=mat2(cos(axis.w),sin(axis.w),-sin(axis.w),cos(axis.w));
  p.xz=turn*p.xz;
  worldPoint=site.xyz+p;
  geomN=normal/axis.xyz;geomN.xz=turn*geomN.xz;
  #ifdef OUTCROP
    float base=texture2D(relief,(site.xz+4610.)/9216.).r;
    float ground=texture2D(relief,(worldPoint.xz+4610.)/9216.).r;
    float offset=ground-base;
    // Capping the gradient of the supporting plane prevents steep
    // ravines from folding a single slab all the way over a cliff edge.
    float core=clamp(offset*.719,-axis.y*1.38,axis.y*1.32);
    float support=1.-smoothstep(-.67,.59,position.y);
    float cap=mix(core,offset,smoothstep(.57,2.46,abs(offset)/axis.y)*.63);
    worldPoint.y+=mix(offset,cap,fade)-(support*1.22+.15)*axis.y;
    worldPoint.y-=axis.y*1.41*(1.-smoothstep(-.27,3.5,ground));
  #endif
  strata=vec4(site.w,position.y,axis.y,fade);
  wp=worldPoint;
  gl_Position=projectionMatrix*viewMatrix*vec4(worldPoint,1.);
}
`
const rockFragment=/*glsl*/`
${aerial}
${brokenLight}
${contact}
uniform sampler2D weather,basin,biome,cliff,stone,treeCover;
uniform float uCaster;
varying vec3 worldPoint,geomN;
varying vec4 strata;
void main(){
  if(uCaster>.5){gl_FragColor=vec4(1.);return;}
  vec3 p=worldPoint;
  if(cameraPosition.y<0.&&p.y<.0)discard;
  vec3 n=normalize(mix(normalize(geomN),normalize(cross(dFdx(p),dFdy(p))),.56));
  vec3 w=pow(abs(n),vec3(3.));
  w/=max(.01,w.x+w.y+w.z);
  vec3 a=p*.186+strata.x*13.2;
  vec2 map=(p.xz+4610.)/9216.;
  float grey=texture2D(cliff,a.zy).r*w.x+texture2D(cliff,a.xz).r*w.y+texture2D(cliff,a.xy).r*w.z;
  vec2 s=vec2(p.x*.77-p.z*.66,p.y+.17*p.z)*.041;
  float low=texture2D(cliff,s).g;
  vec2 gritty=texture2D(stone,s*7.12).xy-.5;
  float f=texture2D(biome,map).r;
  vec3 det=texture2D(basin,map).rgb;
  vec3 occ=texture2D(weather,map).rgb;
  float mantle=sin(p.y*3.5+p.z*.661+grey*4.19+low*9.11);
  float facet=clamp(.47+1.14*(grey-.3)+.51*(low-.326)+.064*mantle+.16*(strata.x-.5),0.,1.);
  vec3 base=mix(vec3(.195,.206,.23),vec3(.693,.663,.556),facet);
  float moss=smoothstep(.67,1.17,n.y+det.r*.24+f*.161+low*.51-.27+gritty.y*.39)*.65;
  float snow=smoothstep(760.,1100.,p.y-(1.-n.y)*411.+grey*126.);
  base=mix(base,vec3(.246,.393,.184)*(.84+grey*.66),moss*smoothstep(1.,17.,p.y)*(1.-snow));
  if(weatherSurface.y>0.)snow=max(snow,weatherSurface.y*smoothstep(.42,.93,n.y+.14*(det.r-.4))*.94);
  base=mix(base,vec3(.835,.918,1.),snow);
  base*=1.-.151*weatherSurface.x*(1.-snow);
  base*=.61+.39*smoothstep(.031,.49,p.y);
  n=normalize(n+vec3(gritty.x,.0,gritty.y)*.51);
  float light=max(0.,dot(n,uSun))*occ.r*occ.g*sunVisibility(p);
  float penumbra=contactShadow(worldPoint,.000196);
  float ao=mix(.67,1.,smoothstep(-.3,.75,strata.y))*(.7+.51*det.g);
  float shade=texture2D(treeCover,map).r;
  vec3 sky=vec3(.26,.363,.551)*(.77+.23*n.y);
  vec3 color=base*base*ao*(sky*skyFill+keyLight*vec3(1.343,1.201,.934)*light*(.1+.9*penumbra));
  color*=1.-shade*.41;
  color*=mix(vec3(.541,.613,.715),vec3(1.),smoothstep(1.,83.,p.y));
  if(p.y<0.)color=mix(color,surfaceLight*vec3(.011,.224,.22),1.-exp(p.y*.813));
  gl_FragColor=vec4(atmosphere(color,p),1.);
}
`

// Tiers share material coordinates. Large jointed outcrops remain visible
// from the air. Small talus fans and pebbles stream in around the rider.
const bands=[
 // tile side, divisions, range, detail, capacity
 [224,12,1224,2,18200],
 [80,12,389,1,17300],
 [32,14,152,1,14300],
 [12,16,52,1,18600]
]
function fragments(world,level,i,j){
 const [width,count]=bands[level]
 const r=seed(Math.imul(i,1748741)^Math.imul(j,531149)^Math.imul(71372,level+1))
 const data=[],{height}=world,gradient={x:0,z:0}
 for(let k=0;k<count*count;k++){
    const x=(i+(k%count+r())/count)*width,z=(j+(Math.floor(k/count)+r())/count)*width
    const h=height(x,z)
    if(h<-1.08||h>794)continue
    const slope=world.slope(x,z,gradient)
    const beach=1-ease(.6,4.8,h)
    const worn=.5+.26*Math.sin(x*.117+z*.158)+.24*Math.sin(z*.051-x*.037)
    const steep=ease(.373,1.09,slope)
    const hillside=ease(.119,.674,slope)
    const boulders=level===0
    const gorge=ease(.65,1.68,slope)
    const chance=boulders?steep*(.39+.731*worn):
        level===1?(.327*hillside+.34*beach)*(.38+.71*worn)*(1.-.97*steep):
        level===2?(.21*hillside+.5*beach+.012)*(1.-.91*steep)*(.38+1.04*worn):
        (.1+.65*beach+.15*hillside)*(.2+1.17*worn)*(1.-.9*steep)
    if(r()>chance)continue
    const size=boulders?(5.7+9.89*r())*(.58+.51*steep+.215*gorge):
        level===1?(.63+2.449*r())*(.52+.53*hillside+.291*gorge):
        level===2?.12+.54*r()**1.6:.021+.133*r()**1.5
    const az=Math.atan2(gradient.z,gradient.x)
    const n=1+Math.floor(3.1*r())
    for(let l=0;l<n;l++){
      const radius=size*1.46*l
      const a=az+1.574+(r()-.5)*1.47
      const px=x+radius*Math.cos(a),pz=z+radius*Math.sin(a)
      const y=l===0?h:height(px,pz)
      const s=size*(l===0?1:.311+.62*r())*(boulders?.39+.61*ease(3,45,y):1)
      const sy=s*(boulders?.367+.349*r():.4+.392*r()+steep*.14)
      const sx=s*(boulders?.61+.34*r():.537+.486*r())
      const sz=s*(boulders?.871+1.11*r():.823+.673*r())
      if(!boulders&&(l===0?slope:world.slope(px,pz))>.95+r()*.16)continue
      if(spillway(px,pz,s*.29)||plantedOut(px,pz,s*.58))continue
      data.push(px,y-sy*(boulders?.41+.29*r():.26+.43*r()),pz,r(),sx,sy,sz,az+(r()-.5)*(boulders?.63:1.3))
    }
 }
 if(level===1)ledgeRocks(world,i*width,j*width,width,data)
 return new Float32Array(data)
}

// Keep batches small enough to cull independently in the main view,
// mirror and orthographic shadow pass. Each batch follows a run of rows
// of the same tile. Bound the displaced vertices, including buried rock.
function bounds(array,level){
 const batches=[]
 for(let i=0;i<array.length;i+=32*8){
   const points=array.subarray(i,i+32*8)
   const box=new T.Box3()
   const {min,max}=box
   for(let j=0;j<points.length;j+=8){
     const x=points[j],y=points[j+1],z=points[j+2]
     const r=1.94*Math.max(points[j+4],points[j+6])+.14
     const h=3.21*points[j+5]+(level===0?3.8*r:.05)
     min.x=Math.min(min.x,x-r);max.x=Math.max(max.x,x+r)
     min.y=Math.min(min.y,y-h);max.y=Math.max(max.y,y+h)
     min.z=Math.min(min.z,z-r);max.z=Math.max(max.z,z+r)
   }
   batches.push({box,points})
 }
 return batches
}

function scatter(scene,world,uniforms,id,ground){
 const [side,,extent,detail,capacity]=bands[id]
 const rock=new T.IcosahedronGeometry(1,detail)
 // Fracture the smooth profile into broad planes, preserving shared edges.
 const p=rock.attributes.position
 for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
    const power=id===0?5.9:4,k=1/Math.pow(Math.abs(x)**power+Math.abs(y)**power+Math.abs(z)**power,1/power)
    const t=1+(k-1)*(id===3?.44:id===0?.882:.698)
    p.setXYZ(i,x*t,y*t,z*t)
 }
 const geom=new T.InstancedBufferGeometry()
 if(id===0){
   // Outcrop normals come from the displaced face in the fragment shader.
   // Share the 92 distinct points instead of displacing all 540 corners.
   const indexed=mergeVertices(rock.deleteAttribute('normal').deleteAttribute('uv'))
   geom.setAttribute('position',indexed.attributes.position)
   geom.setIndex(indexed.index)
 }else{
   rock.computeVertexNormals()
   geom.setAttribute('position',p)
   geom.setAttribute('normal',rock.attributes.normal)
 }
 const data=new T.InstancedInterleavedBuffer(new Float32Array(capacity*8),8)
 data.setUsage(T.StreamDrawUsage)
 geom.setAttribute('site',new T.InterleavedBufferAttribute(data,4,0))
 geom.setAttribute('axis',new T.InterleavedBufferAttribute(data,4,4))
 const radius={value:1}
 const mat=new T.ShaderMaterial({defines:id===0?{OUTCROP:1}:{},uniforms:{...uniforms,reach:radius},vertexShader:rockVertex,fragmentShader:id===0?ground:rockFragment})
 const mesh=cast(new T.Mesh(geom,mat))
 mesh.name='岩层'+id
 mesh.frustumCulled=false;mesh.visible=false
 scene.add(mesh)
 const cache=new Map()
 if(id<3){
   const before=world.stones
   world.stones=(x,z,add)=>{
     before?.(x,z,add)
     const margin=[110,32,13][id]
     for(let i=Math.floor((x-margin)/side);i<=Math.floor((x+margin)/side);i++)
     for(let j=Math.floor((z-margin)/side);j<=Math.floor((z+margin)/side);j++){
       const row=cache.get(i+':'+j)?.array
       if(!row)continue
       for(let k=0;k<row.length;k+=8){
         const y=row[k+1],height=row[k+5]
         if(height<.227)continue
         const limit=Math.max(row[k+4],row[k+6])*1.41+6
         const px=row[k],pz=row[k+2]
         if(Math.abs(x-px)>limit||Math.abs(z-pz)>limit)continue
         if(id===0&&world.height(px,pz)<.78)continue
         const scale=id===0?.935:1.03
         add(px,pz,scale*row[k+4],scale*row[k+6],row[k+7],y-height,y+height*(id===0?1.08:1.1))
       }
     }
   }
 }
 let lastQ=-1
 const visibility=visibleRows(scene,mesh,data)
 if(id===0)depthPrime(scene,mesh,-2)
 const last=new T.Vector3(2e6,2e6,2e6)
 function update(camera,q){
    const anchor=camera.position
    const travel=Math.min(side*.46,extent*.061)
    if(lastQ===q&&anchor.distanceToSquared(last)<travel**2)return
    const {x,y,z}=last.copy(anchor);lastQ=q
    const range=radius.value=extent*[.53,.87,1.147][q]
    const segments=Math.ceil(range/side)+1
    const sx=Math.floor(x/side),sz=Math.floor(z/side)
    const tiles=[]
    for(let j=sz-segments;j<=sz+segments;j++)for(let i=sx-segments;i<=sx+segments;i++){
      const px=(i+.5)*side,pz=(j+.5)*side
      if((px-x)**2+(pz-z)**2>(range+side*.87)**2)continue
      const py=world.height(px,pz),d2=(px-x)**2+(pz-z)**2+(py-y)**2
      if(d2>(range+side*2.31)**2)continue
      const key=i+':'+j
      let batch=cache.get(key)
      if(!batch){
         const array=fragments(world,id,i,j)
         batch={i,j,array,rows:bounds(array,id)}
         cache.set(key,batch)
         if(id<3&&d2<side*side*6)world.solidRevision=(world.solidRevision||0)+1
      }
      tiles.push({batch,d2})
    }
    tiles.sort((a,b)=>a.d2-b.d2)
    const groups=visibility.reset()
    let used=0
    for(const {batch} of tiles){
       if(used+batch.array.length>data.array.length)break
       groups.push(...batch.rows);used+=batch.array.length
    }
    for(const [key,tile] of cache)if(Math.abs(tile.i-sx)>segments+1||Math.abs(tile.j-sz)>segments+1)cache.delete(key)
 }
 return update
}
export function strata(scene,world,uniforms,ground){
 const tiers=bands.map((_,i)=>scatter(scene,world,uniforms,i,ground))
 scene.userData.strata=(camera,q)=>tiers.forEach(update=>update(camera,q))
}
