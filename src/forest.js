import * as T from 'three'
import {visibleRows} from './visibility.js'
import {solarUniforms} from './daylight.js'
import {cast,contact,contactUniforms} from './shadows.js'
import {seed} from './flora-shapes.js'
import {ease,clamp} from './world.js'
import {plantedOut} from './crossing.js'
import {spillway} from './cascades.js'
import {aerial,brokenLight} from './air.js'
import {groundLOD} from './terrain-lod.js'
import {treeModel,FORMS,MODELS,VIEWS,TILTS,FRAME} from './arbor.js'

const vertex=/*glsl*/`
${aerial}
${brokenLight}
attribute vec4 root,variant;
uniform float uTime,uFar,uNear,uSolid,uCaster;
uniform vec4 uShadowRegion;
varying vec2 st;
varying vec4 tree,part,atmos;
varying vec3 pos,N;
varying vec4 habitat;
#ifdef CARD
  uniform sampler2D relief;
  ${groundLOD}
  varying vec4 atlas;
  varying vec3 side,upper;
#else
  attribute vec4 detail;
#endif
vec3 turn(vec3 p,vec2 rot){
  return vec3(p.x*rot.x-p.z*rot.y,p.y,p.z*rot.x+p.x*rot.y);
}
void main(){
  vec3 delta=mix(cameraPosition,uShadowRegion.xyz,uCaster)-root.xyz;
  float bush=step(${MODELS}.,variant.z);
  float id=mod(variant.z,${MODELS}.);
  float d=length(delta),species=floor(id/${FORMS}.);
  float h=root.w;
  float reach=mix(uNear*clamp(.42+h*.084,.87,2.04),uSolid*.95,bush);
  float quality=mix(uSolid*clamp(.68+h*.024,.86,1.22),0.,bush);
  float fadeOut=1.-smoothstep(.84*reach,reach,d);
  float high=1.-smoothstep(.73*quality,max(.01,quality),d);
  tree=vec4(species,variant.y,variant.w,0.);
  #ifdef CARD
    float limit=length(vec3(delta.x,delta.y*.44,delta.z));
    float farEnd=mix(uFar,min(1150.,uFar*.5),bush);
    float ink=1.-smoothstep(farEnd*.78,farEnd,limit);
    tree.w=(1.-fadeOut)*ink;
  #elif defined(COARSE)
    tree.w=(1.-high)*fadeOut;
  #else
    tree.w=high;
  #endif
  // Reject fully faded LODs before sampling the heightfield or bending
  // branches. Distant understory in a visible tile often ends up here.
  if(tree.w<.003){gl_Position=vec4(2.,2.,2.,1.);return;}
  float breeze=sin(root.x*.096+root.z*.145-uTime*1.72)*.63+.31*cos(root.z*.29+uTime*2.31);
  breeze+=weatherSurface.z*(1.41+1.22*breeze);
  float phase=variant.x*6.283185;
  st=uv;
  #ifdef CARD
    // Reconstruct a camera-facing basis, then select azimuth and elevation
    // relative to the actual rotation of this tree, not the world axes.
    vec3 center=root.xyz+vec3(0.,h*mix(.5,.324,bush),0.);
    center.y+=terrainAnchor(root.xz,mix(cameraPosition.xz,uShadowRegion.xz,uCaster));
    vec3 dir=normalize(cameraPosition-center);
    side=normalize(vec3(dir.z+.00001,0.,-dir.x));
    // Seen from below a ridge, using a fully tilted card lifts the trunk
    // out of the surface. Retain an upright base for the lowest atlas row.
    upper=dir.y<0.?vec3(0.,1.,0.):cross(dir,side);
    pos=center+(side*position.x*mix(1.,1.32,bush)+upper*position.y*mix(1.,.638+.63*abs(dir.y),bush))*h*${FRAME.toFixed(3)};
    float heading=mod((atan(dir.x,dir.z)+phase)*(${VIEWS}./6.2831853),${VIEWS}.);
    float pitch=asin(clamp(dir.y,0.,1.))*(${TILTS-1}./1.57079633);
    atlas=vec4(heading,pitch,id,dir.y);
    pos.x+=h*breeze*.004*uv.y*uv.y;
    N=dir;
    part=vec4(0.);
  #else
    vec2 az=vec2(cos(phase),sin(phase));
    vec3 base=turn(position,az)*mix(vec3(1.),vec3(1.3,.638,1.3),bush);
    float lift=clamp(base.y,0.,1.);
    base.x+=breeze*.004*lift*lift;
    if(detail.x>-.5){
      float billow=.00194*sin(dot(root.xz,vec2(.7,.41))+detail.w+uTime*3.71);
      base.y+=uv.y*billow;
      base.z+=uv.y*billow*.76;
    }
    pos=root.xyz+base*h;
    N=turn(normal,az);
    part=detail;
  #endif
  vec3 local=(pos-root.xyz)/h;
  float form=species==4.?4.56:species==1.?3.95:2.23;
  habitat=vec4(local.x*form,(local.y-.61)*2.31,local.z*form,local.y);
  tree.y*=sqrt(sunVisibility(root.xyz));
  atmos=airPath(-delta/max(.001,d),d,pos.y);
  gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
}
`

const fragment=/*glsl*/`
${contact}
${solarUniforms}
uniform float uCaster;
varying vec2 st;
varying vec4 tree,part,atmos;
varying vec3 pos,N;
varying vec4 habitat;
uniform sampler2D uAtlas;
uniform highp sampler3D billows;
uniform vec3 rider;
#ifdef CARD
  varying vec4 atlas;
  varying vec3 side,upper;
  vec4 samplePose(float heading,float pitch){
    vec2 q=st-.5;
    float theta=pitch*(1.57079633/${TILTS-1}.);
    float lean=max(.0,atlas.w);
    // At high elevation the whole crown rotates into plan view. The root
    // stays in contact with its slope while the upper part changes pose.
    float spin=(atlas.x-heading)*6.2831853/${VIEWS}.*sin(theta);
    q=mat2(cos(spin),sin(spin),-sin(spin),cos(spin))*q;
    q.y+=(sqrt(max(.0,1.-lean*lean))-cos(theta))*(.5/${FRAME.toFixed(3)})*
         (1.-smoothstep(.1,.49,st.y))*(1.-smoothstep(.54,1.,lean));
    float row=mod(heading,${VIEWS}.)+pitch*${VIEWS}.;
    vec2 at=vec2(atlas.z,${VIEWS*TILTS-1}.-row);
    vec4 raw=texture2D(uAtlas,(at+clamp(q+.5,.004,.996))/vec2(${MODELS}.,${VIEWS*TILTS}.),-.77);
    raw.rg=mat2(cos(spin),-sin(spin),sin(spin),cos(spin))*(raw.rg-.5*raw.a)+.5*raw.a;
    return raw;
  }
  // Blend the silhouettes in premultiplied space, favouring the
  // better-covered view on the edge of a branch.
  vec4 joinViews(vec4 a,vec4 b,float t){
    return mix(a,b,t+(b.a-a.a)*t*(1.-t)*.57);
  }
  vec4 pose(float pitch){
    float a=floor(atlas.x),blend=smoothstep(.323,.677,fract(atlas.x));
    vec4 p=samplePose(a,pitch);
    if(blend>.003)p=joinViews(p,samplePose(a+1.,pitch),blend);
    return p;
  }
#endif
void main(){
  vec3 n=normalize(N);
  float value=0.,alpha=1.,bark=0.;
  #ifdef CARD
    float slope=min(${TILTS-1}.,atlas.y);
    float lo=floor(slope),blend=smoothstep(.157,.843,fract(slope));
    vec4 b=pose(lo);
    if(blend>.003)b=joinViews(b,pose(lo+1.),blend);
    alpha=b.a;
    if(alpha<.31+(1.-tree.w)*.692)discard;
    b.rgb/=max(.001,b.a);
    vec2 normal=clamp(2.*b.rg-1.,-1.,1.);
    n=normalize(side*normal.x+upper*normal.y+n*sqrt(max(.0,1.-dot(normal,normal))));
    value=clamp((b.b-.339)/.657,.19,1.);
    bark=1.-smoothstep(.164,.296,b.b);
  #else
    vec3 rel=pos-cameraPosition;
    vec3 aim=rider+vec3(0.,1.,0.)-cameraPosition;
    float proj=clamp(dot(rel,aim)/max(.001,dot(aim,aim)),0.,1.);
    float gap=length(rel-proj*aim);
    if(length(rel)<.44 || gap<.96)discard;
    if(part.x< -1.5){
      if(tree.w<.14+.81*part.z)discard;
      value=part.y;
    }else if(part.x<-.5){
      if(tree.w<.35)discard;
      float grain=sin(st.x*105.+cos(st.y*91.)*.4+sin(st.y*19.)*1.7);
      float barkRidge=.205*sin(st.x*43.+sin(st.y*43.)*.8)+.134*grain+.07*cos(192.*st.x+st.y*147.);
      value=part.y*(.75+barkRidge);
      bark=1.;
    }else{
      vec2 cell=vec2(mod(part.x,4.),1.-floor(part.x*.25));
      vec4 b=texture2D(uAtlas,(cell+st*.971+.0145)*vec2(.25,.5),-.63);
      alpha=b.a;
      if(alpha<.344+(1.-tree.w)*.651)discard;
      value=clamp(part.y*(1.19*b.r/alpha-.114),.213,1.15);
      bark=1.-smoothstep(.19,.59,b.b/alpha);
    }
  #endif
  if(uCaster>.5){gl_FragColor=vec4(1.);return;}
  float type=tree.x,lit=tree.y,variation=tree.z;
  float contact=contactShadow(pos,.000119);
  vec3 pigment=mix(vec3(.179,.316,.204),vec3(.516,.589,.218),variation);
  if(type>.5&&type<1.5)pigment=mix(vec3(.124,.224,.191),vec3(.318,.433,.249),variation);
  if(type>1.5&&type<2.5)pigment=mix(vec3(.859,.354,.497),vec3(1.,.841,.82),variation);
  if(type>2.5&&type<3.5)pigment=mix(vec3(.117,.262,.199),vec3(.367,.458,.197),variation);
  if(type>3.5)pigment=mix(vec3(.259,.417,.211),vec3(.577,.693,.252),variation);
  vec3 sun=uSun;
  float exposure=clamp(dot(n,sun)*.68+.32,.0,1.);
  float thin=clamp(dot(-sun,normalize(cameraPosition-pos)),.0,1.);
  float luminosity=clamp(value*1.57-.097,.33,1.33);
  #ifdef CARD
    float angular=1.-smoothstep(1030.,2430.,distance(pos,cameraPosition));
    luminosity=clamp(.37+value*.966,.29,1.348);
    luminosity*=mix(1.,.921+.136*smoothstep(.615,1.,value),angular);
  #endif
  pigment*=mix(vec3(.81,.935,1.07),vec3(1.057,1.018,.928),smoothstep(.415,.88,value));
  pigment*=mix(vec3(.871,.92,.974),vec3(1.,1.,1.),smoothstep(.43,.83,variation));
  // Preserve the direction of a whole crown across LODs. Individual
  // leaves receive cooler skylight inside and sunlit tips on the outside.
  float height=smoothstep(.205,.97,habitat.w);
  float lightSide=dot(habitat.xyz,sun);
  float inside=1.-smoothstep(.12,.893,length(habitat.xyz));
  float canopy=.818+.136*height+.142*smoothstep(-.28,.64,lightSide)-.065*inside;
  float distanceToLeaf=length(cameraPosition-pos);
  float twig=1.-smoothstep(112.,329.,distanceToLeaf);
  if(twig>.001&&bark<.99){
    vec4 clusters=textureLod(billows,pos*.0497,0.);
    vec4 frond=textureLod(billows,pos*.1377,0.);
    float opacity=.61*clusters.g+.41*frond.r;
    float centre=smoothstep(.132,.78,opacity);
    float scatter=mix(1.,.829+.284*centre,twig);
    canopy*=scatter;
    exposure*=mix(1.,.739+.362*centre,twig);
  }
  luminosity=clamp(luminosity*canopy,.282,1.31);
  vec3 leaf=pigment*pigment*luminosity*luminosity;
  if(weatherSurface.y>0.){
    // Match the tint and falloff across the leaf mesh and distant atlas.
    // Snow catches on the tops of branches and leaves trunks exposed.
    float rim=smoothstep(.16,.86,n.y*.47+.43*height+.32*value);
    float dust=weatherSurface.y*rim*(.37+.62*height)*(.80+.17*variation);
    leaf=mix(leaf,vec3(.824,.916,1.)*(.41+.59*luminosity),dust);
  }
  vec3 sky=vec3(.306,.431,.596)*(.817+.29*n.y);
  vec3 light=vec3(1.25,1.177,.841)*exposure*lit*lit;
  light+=vec3(.273,.287,.119)*thin*thin*lit*value*exposure;
  vec3 view=normalize(cameraPosition-pos);
  float fresnel=pow(max(.0,1.-abs(dot(n,view))),3.);
  float glossy=pow(max(.0,dot(n,normalize(sun+view))),32.);
  vec3 sheen=(.021*glossy+.037*fresnel)*lit*contact*exposure*vec3(.83,1.,.637);
  light*=(.116+.884*contact)*keyLight;
  sheen*=keyLight;
  sky*=(.7+.3*contact)*skyFill;
  vec3 color=leaf*(sky+light)+sheen+skyFill*vec3(.006,.009,.011)*(1.-.67*exposure);
  vec3 stem=vec3(.168,.113,.079)*(.82+.44*value)*(sky*.76+light);
  color=mix(color,stem,bark);
  if(weatherSurface.x>0.){
    float damp=weatherSurface.x*contact;
    color*=1.-damp*.139;
    color+=damp*vec3(.69,.829,.915)*skyFill*(.026*fresnel+.108*glossy)*max(.0,.289+.71*n.y);
  }
  gl_FragColor=vec4(mix(color,atmos.rgb,atmos.a),1.);
}
`

const TILE=384
const opposite=i=>((i+12)%48+48)%48
const flip=i=>11.5-Math.abs(opposite(i)-23.5)

export function populate(world,tx,tz,cover){
 const i=flip(tx),j=flip(tz)
 const r=seed(Math.imul(i,0x9e3779b9)^Math.imul(j,0x70558e39))
 const small=seed(Math.imul(i,50467)^Math.imul(j,870561))
 const all=[],gradient={x:0,z:0}
 let lo=1e9,hi=-1e9
 for(let n=0;n<56*56;n++){
   const x=(i+((n%56)+r())/56)*TILE,z=(j+((n/56|0)+r())/56)*TILE
   const h=world.height(x,z)
   if(h<.37||h>955)continue
   const forest=world.forest(x,z),flower=world.flower(x,z)
   // Above the river bank the two cover terms cannot exceed these
   // maxima. Consume exactly the same planting roll for every candidate.
   const roll=r()
   if(h>=17&&roll>1.141*forest&&roll>(flower>.38?.073:0))continue
   const bloom=flower>.38&&Math.sin(x*.022+z*.008)*.53+Math.sin(z*.031)*.47>.39
   const glade=.5+.29*Math.cos(.028*x+1.4*Math.sin(.039*z))+.21*Math.sin(.061*z+.017*x)
   const riparian=1-ease(3,17,h)
   const clump=ease(.04,.97,glade)
   const pocket=.50+.29*Math.sin(.23*x+.09*z)+.21*Math.cos(.186*z-.157*x)
   const coverChance=forest*(.65+.36*clump+.13*pocket)
   const bank=riparian*(.15+.33*glade)*ease(.29,.77,pocket)*ease(.54,2.18,h)
   if(roll>Math.max(coverChance,bloom?.073:.0,bank))continue
   const slope=world.slope(x,z,gradient)
   if(slope>1.26+.29*r()||r()<ease(.48,1.42,slope)*.68)continue
   const steep=ease(.16,.68,slope)
   const mountain=ease(69,344,h)
   const altitude=ease(272,665,h)
   const zone=.5+.28*Math.sin(.018*x+.004*z)+.22*Math.sin(.019*z+.013*x)
   let type=0
   if(bloom||flower>.28&&r()<.49)type=2
   else if(r()<riparian*(.31+.56*zone))type=4
   else if(r()<.045+mountain*(.19+.52*zone)+.31*altitude)type=1
   else if(r()<.054+steep*(.49+.43*clump)+.32*mountain)type=3
   else if(r()<.115*zone)type=4
   const model=type*FORMS+Math.floor(r()*FORMS)
   const mature=r()<.178?.42+.27*r():.755+.586*r()
   const size=[13.9,17.8,9.6,12.3,14.6][type]*mature*(.823+.334*pocket)*(.85+.253*forest)
      *(1.-.395*steep)*(1.-.32*riparian)*(1.-.263*altitude)
   const dx=gradient.x,dz=gradient.z
   const facing=clamp((.86+.087*(dx+dz))/Math.sqrt(1+slope*slope),.235,1)
   const shade=world.shade(x,z)*(.48+.52*facing)
   const mix=clamp(.343*r()+.272*clump+.194*zone+.186*pocket+.017+(type===2?.32*(r()-.37):0))
   if(spillway(x,z,1.18))continue
   const orientation=r()
   if(!plantedOut(x,z,.25*size))all.push(x,h-.116-slope*.48,z,size,orientation,shade,model,mix)
   lo=Math.min(lo,h-size*.21);hi=Math.max(hi,h+size*1.23)
   const count=Math.floor((.96+1.33*steep+.76*clump+.34*riparian)*small()*1.42)
   for(let k=0;k<count;k++){
     const angle=small()*Math.PI*2,step=size*(.17+small()*.29)
     const px=x+Math.sin(angle)*step,pz=z+Math.cos(angle)*step
     const base=world.height(px,pz)
     if(base<.15||world.slope(px,pz)>1.29)continue
     const scale=Math.min(6.6,size*(.144+.287*small()))
     if(!plantedOut(px,pz,.9))all.push(px,base-.21*scale-.12,pz,scale,small(),shade*(.56+.37*small()),MODELS+Math.floor(small()*3),.18+.42*small())
   }
 }
 // Gnarled pines on exposed shelves grow in little leeward groups.
 // A separate seed lets the old broadleaf and blossom stands stay put.
 const ledge=seed(Math.imul(i,0xfd02437)^Math.imul(j,0x6b5f1e2)^12733)
 for(let k=0;k<27*27;k++){
   const x=(i+(k%27+ledge())/27)*TILE,z=(j+((k/27|0)+ledge())/27)*TILE
   const h=world.height(x,z)
   if(h<49||h>849)continue
   const density=world.forest(x,z)
   const slope=world.slope(x,z)
   const shelf=ease(.29,.86,slope)*(1-ease(1.17,1.83,slope))
   const grove=.53+.28*Math.sin(x*.032+z*.067)+.19*Math.sin(x*.153-z*.049)
   const fringe=ease(49,131,h)*(1-ease(544,849,h))*(1-.84*density)
   if(ledge()>grove*fringe*shelf*.817||spillway(x,z,2))continue
   const nx=world.height(x-4,z)-world.height(x+4,z)
   const nz=world.height(x,z-4)-world.height(x,z+4)
   const a=Math.atan2(nz,nx)
   const count=ledge()<.7?1:2
   for(let t=0;t<count;t++){
     const side=3.1+6.4*ledge(),px=x-Math.sin(a)*side*t,pz=z+Math.cos(a)*side*t
     const y=world.height(px,pz),size=(6.4+5.7*ledge())*(1-.23*t)*(.81+grove*.23)
     const type=ledge()<.13+ease(301,650,y)*.27?1:3
     if(t>0&&(world.slope(px,pz)>1.46||spillway(px,pz,1)))continue
     const id=type*FORMS+Math.floor(ledge()*FORMS)
     const shade=world.shade(px,pz)*(.83+.156*ledge())
     all.push(px,y-.214-.38*slope,pz,size,ledge(),shade,id,.14+.43*ledge())
     lo=Math.min(lo,y-size*.22);hi=Math.max(hi,y+size*1.23)
   }
 }
 const data=new Float32Array(all)
 cover.paint(i,j,data)
 if(i!==tx||j!==tz){
   const sx=opposite(tx)<24?1:-1,sz=opposite(tz)<24?1:-1
   for(let k=0;k<data.length;k+=8){
     data[k]=(tx+.5)*TILE+sx*(data[k]-(i+.5)*TILE)
     data[k+2]=(tz+.5)*TILE+sz*(data[k+2]-(j+.5)*TILE)
   }
 }
 return {data,lo,hi}
}


function stream(scene,mat,base,capacity,source){
 const geo=new T.InstancedBufferGeometry()
 for(const [k,a] of Object.entries(base.attributes))geo.setAttribute(k,a)
 geo.setIndex(base.index)
 const buffer=new T.InstancedInterleavedBuffer(source||new Float32Array(capacity*8),8)
 if(!source)buffer.setUsage(T.DynamicDrawUsage)
 geo.setAttribute('root',new T.InterleavedBufferAttribute(buffer,4,0))
 geo.setAttribute('variant',new T.InterleavedBufferAttribute(buffer,4,4))
 geo.instanceCount=source?capacity:0
 const mesh=cast(new T.Mesh(geo,mat))
 const pool=[]
 const visibility=source?null:visibleRows(scene,mesh,buffer)
 // Root positions and wind are supplied by the shader. All the tile
 // meshes have a permanent identity transform in world coordinates.
 mesh.matrixAutoUpdate=false
 mesh.frustumCulled=false;mesh.name=source?'林冠':'乔木'
 scene.add(mesh)
 return {
   mesh,n:0,
   push(data,i){
     if(this.n>=capacity)return
     // A tall tree can occupy more than a hundred pixels even at 230 m.
     // Cull the expanded model band for each eye and for the sun before
     // uploading the instance stream, retaining space for wind and roots.
     const k=this.n++
     const item=pool[k]??={points:new Float32Array(8),box:new T.Box3()}
     const x=data[i],y=data[i+1],z=data[i+2],h=data[i+3],r=h*.862+.47
     item.box.min.set(x-r,y-h*.17,z-r)
     item.box.max.set(x+r,y+h*1.27,z+r)
     for(let j=0;j<8;j++)item.points[j]=data[i+j]
   },
   publish(){
     const rows=visibility.reset()
     for(let i=0;i<this.n;i++)rows.push(pool[i])
   },
   dispose(){visibility?.dispose();scene.remove(mesh);geo.dispose()}
 }
}

export function createForest(scene,world,cover){
 const texture=file=>{
   const map=new T.Texture(world.assets[file+'.webp'])
   map.premultiplyAlpha=true;map.needsUpdate=true;map.anisotropy=file==='sprigs'?8:4
   return map
 }
 const atlas=texture('canopy'),leaves=texture('sprigs')
 const common={relief:{value:scene.userData.relief},...contactUniforms(scene).uniforms,...scene.userData.weather,uTime:{value:0},uFar:{value:0},uNear:{value:0},uSolid:{value:0},rider:{value:cover.rider}}
 function material(kind,texture){
   return new T.ShaderMaterial({
     defines:{[kind]:1},uniforms:{...common,uAtlas:{value:texture}},side:T.DoubleSide,
     vertexShader:vertex,fragmentShader:fragment
   })
 }
 const materials=[material('DETAIL',leaves),material('COARSE',leaves),material('CARD',atlas)]
 const near=[new Map(),new Map()]
 const models=[new Map(),new Map()]
 function shape(id,l){
   const map=models[l]
   id%=MODELS
   if(!map.has(id))map.set(id,treeModel(id,l===1))
   return map.get(id)
 }
 const cache=new Map(),queue=[]
 // Reuse planted instances so the walkable gaps match the rendered trees,
 // including the reflected heightfield beyond the original valley.
 world.trunks=(x,z,add)=>{
   for(let i=Math.floor((x-8)/TILE);i<=Math.floor((x+8)/TILE);i++)
   for(let j=Math.floor((z-8)/TILE);j<=Math.floor((z+8)/TILE);j++){
     const data=cache.get(i+':'+j)?.data
     if(!data)continue
     for(let k=0;k<data.length;k+=8){
       if(data[k+6]>=MODELS||Math.abs(data[k]-x)>8||Math.abs(data[k+2]-z)>8)continue
       const species=Math.floor(data[k+6]/FORMS)
       const r=data[k+3]*(species===1?.016:species===4?.018:.024)+.046
       add(data[k],data[k+2],r,r,0,data[k+1],data[k+1]+data[k+3]*.66)
     }
   }
 }
 const previous=new T.Vector3(1e8,1e8,1e8),front=new T.Vector2(1e8,1e8)
 let q=-1,shadeAge=0
 const gaze=new T.Vector3(),axis=new T.Vector2()
 const card=new T.PlaneGeometry(1,1)
 function schedule(x,z){
   const far=common.uFar.value
   queue.length=0;front.set(x,z);axis.set(gaze.x,gaze.z)
   const half=Math.ceil(far/TILE)+1
   const i0=Math.floor(x/TILE),j0=Math.floor(z/TILE)
   for(let i=i0-half;i<=i0+half;i++)for(let j=j0-half;j<=j0+half;j++){
     const cx=(i+.5)*TILE,cz=(j+.5)*TILE
     const d=Math.hypot(cx-x,cz-z),key=i+':'+j
     if(d<far+TILE*.98&&!cache.has(key)){
       // Finish the nearby ring first, then spend the streaming budget
       // on the slopes ahead. Mirror and player share a horizontal view.
       const facing=((cx-x)*gaze.x+(cz-z)*gaze.z)/Math.max(1,d)
       const priority=d+Math.max(0,d-658)*(1-ease(-.42,.78,facing))*1.86
       queue.push({i,j,d,priority,key,cx,cz})
     }
   }
   queue.sort((a,b)=>b.priority-a.priority)
   for(const [key,tile] of cache){
     if(Math.hypot(tile.cx-x,tile.cz-z)>far+TILE*1.42){
       tile.draw?.dispose()
       cache.delete(key)
     }
   }
 }
 function plant(){
   const start=performance.now()
   let nearby=false
   while(queue.length){
     const {i,j,d,key,cx,cz}=queue.at(-1)
     if(d>652&&performance.now()-start>(q===0?1.5:2.34))break
     if(d<=652)nearby=true
     queue.pop()
     const {data,lo,hi}=populate(world,i,j,cover)
     const tile={data,cx,cz}
     if(data.length){
       tile.draw=stream(scene,materials[2],card,data.length/8,data)
       const mesh=tile.draw.mesh
       mesh.geometry.boundingSphere=new T.Sphere(new T.Vector3(cx,(lo+hi)/2,cz),Math.hypot(TILE*.708+27,(hi-lo)*.5))
       mesh.frustumCulled=true
     }
     cache.set(key,tile)
     if(d<662)world.solidRevision=(world.solidRevision||0)+1
   }
   // Several tile batches share a single upload of the 2304² shade
   // texture. Update immediately for the nearest trees and on completion.
   if(nearby||!queue.length||++shadeAge>=5){
     cover.upload();shadeAge=0
   }
 }
 function visible(camera){
   const {x,y,z}=camera.position
   for(const map of near)for(const stream of map.values())stream.n=0
   const radius=common.uNear.value*2.04+8
   for(const {data,cx,cz} of cache.values()){
     if(Math.abs(cx-x)>TILE*.5+radius||Math.abs(cz-z)>TILE*.5+radius)continue
     for(let i=0;i<data.length;i+=8){
       const d2=(data[i]-x)**2+(data[i+1]-y)**2+(data[i+2]-z)**2
       if(d2>radius*radius)continue
       const h=data[i+3],id=data[i+6]
       const bush=id>=MODELS
       const solid=bush?0:common.uSolid.value*clamp(.68+h*.024,.86,1.22)
       const reach=bush?common.uSolid.value*.95:common.uNear.value*clamp(.42+h*.084,.87,2.04)
       for(let l=0;l<2;l++){
         if(l===0?bush||d2>(solid+8)**2:d2>(reach+8)**2||(!bush&&d2<(solid*.73-8)**2))continue
         let s=near[l].get(id)
         if(!s){
           s=stream(scene,materials[l],shape(id,l),l===0?412:1900)
           near[l].set(id,s)
         }
         s.push(data,i)
       }
     }
   }
   for(const map of near)for(const stream of map.values())stream.publish()
   previous.copy(camera.position)
 }
 return {
   async prepare(t,camera,quality,progress){
     // Fill the whole initial ring and build the shared tree prototypes
     // in short batches. Turning around after spawn won't restart the ring.
     this.update(t,camera,quality)
     const tiles=queue.length,total=tiles+MODELS*2
     let model=0
     do{
       const start=performance.now()
       do{
         if(model<MODELS*2){
           shape(model%MODELS,Math.floor(model/MODELS))
           model++
         }else if(queue.length)plant()
         else break
       }while(performance.now()-start<13)
       progress((tiles-queue.length+model)/total)
       await new Promise(done=>requestAnimationFrame(done))
     }while(model<MODELS*2||queue.length)
     visible(camera)
   },
   update(t,camera,quality){
     const {x,z}=camera.position
     common.uTime.value=t
     common.uFar.value=[2440,3920,4820][quality]
     common.uNear.value=[77,149,191][quality]
     common.uSolid.value=[23,47,63][quality]
     const change=q!==quality;q=quality
     camera.getWorldDirection(gaze)
     const turned=queue.length&&Math.abs(axis.x-gaze.x)+Math.abs(axis.y-gaze.z)>.71
     if(turned||Math.hypot(x-front.x,z-front.y)>104||change)schedule(x,z)
     plant()
     if(change||previous.distanceToSquared(camera.position)>36)visible(camera)
   },
   dispose(){
     for(const tile of cache.values())tile.draw?.dispose()
     for(const map of near)for(const s of map.values())s.dispose()
     card.dispose();atlas.dispose();leaves.dispose()
     for(const m of materials)m.dispose()
     for(const map of models){for(const g of map.values())g.dispose();map.clear()}
   cache.clear();queue.length=0
   }
 }
}
