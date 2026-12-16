import * as T from 'three'
import {aerial,brokenLight} from './air.js'
import {trailsInSnow} from './footprints.js'
import {footShade,contact,contactUniforms,grassShadows,grassShadow} from './shadows.js'
import {crossing} from './crossing-art.js'
import {strata} from './strata.js'
import {cascades} from './cascades.js'
import {N} from './world.js'
import {groundLOD} from './terrain-lod.js'
import {meadowWind} from './flora-wind.js'
import {lanternLight} from './lanterns.js'
import {shortTurf,shortCover} from './sward.js'
import {bloomBed} from './blossom-bed.js'
import {waterVertex,waterShader,attachLake} from './water.js'
import {depthPrime} from './visibility.js'
import {canopy} from './flora-shadow.js'

const common=/*glsl*/`
uniform sampler2D petalMap,relief,treeCover,biome,basin,weather,cliff,stone,farmland,meadow,grass,pebble;
uniform vec3 rider;
uniform float tm,power,uTreeRange;
varying vec3 wp;
#define sun uSun
vec2 uvAt(vec2 x){return (x+4610.)/9216.;}
float high(vec2 p){return texture2D(relief,uvAt(p)).r;}
float waterline(vec2 p,float h){
  // Sculpt the last few centimetres with the same profile on both sides of
  // the contact line. Fade out before the fine clipmap runs out of samples.
  float reach=length(vec3(p-cameraPosition.xz,cameraPosition.y));
  float influence=(1.-smoothstep(.11,.59,abs(h)))*(1.-smoothstep(18.,76.,reach));
  if(influence<.001)return h;
  float sand=textureLod(farmland,p*.077,1.).g-.41;
  float wave=.034*sin(dot(p,vec2(1.484,1.38)))+.028*cos(dot(p,vec2(.64,-2.31)));
  float drift=.015*sin(dot(p,vec2(-5.77,5.31)))+.012*cos(dot(p,vec2(3.25,.101)));
  return h+(sand*.213+wave+drift)*influence;
}
${aerial}
${brokenLight}
vec3 air(vec3 c,vec3 rd,float d){
  vec4 fog=airPath(rd,d,wp.y);
  return mix(c,fog.rgb,fog.a);
}
float shadow(){
  vec3 q=wp-rider;
  vec2 u=(q.xz-q.y*uSun.xz/uSun.y)*vec2(1.5,1.);
  return 1.-.55*exp(-dot(u,u)/(1.+abs(q.y)*.24)-abs(q.y)*.23);
}
`
const groundVS=common+/*glsl*/`
${groundLOD}
invariant gl_Position;
uniform float baseScale;
void main(){
  float grid=position.y*.25*(position.y<1.5?baseScale:1.);
  vec2 c=cameraPosition.xz,cell=position.xz*grid;
  vec2 v=floor((c+cell)/grid+.5)*grid;
  float k=max(abs(cell.x),abs(cell.y))/grid;
  // Maintain a stationary tessellation until the last strip. The strip
  // already lies on the coarse surface, so only its seam needs stitching.
  vec2 p=v;
  float y;
  if(k>120.){
    vec2 seam=floor((c+cell)/(2.*grid)+.5)*(2.*grid);
    p=mix(v,seam,smoothstep(120.,127.,k));
    y=terrainFace(p,2.*grid);
  }else y=terrainNode(p,grid,c);
  wp=vec3(p.x,waterline(p,y),p.y);
  gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
}
`
const groundFS=common+contact+footShade+trailsInSnow+grassShadow+shortCover+lanternLight+/*glsl*/`
#ifdef OUTCROP
 uniform float uCaster;
#endif
void main(){
  #ifdef OUTCROP
    if(uCaster>.5){gl_FragColor=vec4(1.);return;}
  #endif
  if(cameraPosition.y<0. && wp.y<.0)discard;
  vec3 ray=wp-cameraPosition;
  float dist=length(ray);
  vec2 p=wp.xz,uv=uvAt(p); float h=wp.y;
  vec3 mask=texture2D(biome,uv).rgb, occ=texture2D(weather,uv).rgb;
  vec3 land=texture2D(basin,uv).rgb;
  float k=2.44+smoothstep(1240.,5900.,dist)*3.36;
  vec2 s=vec2(k,0.);
  vec3 n=normalize(vec3(high(p-s)-high(p+s),k*2.,high(p-s.yx)-high(p+s.yx)));
  #ifdef OUTCROP
    vec3 facetN=normalize(cross(dFdx(wp),dFdy(wp)));
    n=normalize(mix(n,facetN,.496-.269*smoothstep(-.6,-.17,-dot(n,facetN))));
  #endif
  vec2 puv=p*.021+vec2(.38,-.053)*h*.018;
  vec3 rough=texture2D(farmland,puv,-.31).rgb;
  float turf=texture2D(farmland,p*.0058+vec2(.62,.47)).g;
  float fine=texture2D(meadow,p*.181).g;
  float fadeDetail=1.-smoothstep(1460.,4640.,dist);
  float l=((rough.g-.42)*.96+(fine-.526)*.54)*fadeDetail;
  float riparian=1.-smoothstep(3.,35.,h);
  float wet=land.r,convex=land.g,silt=land.b;
  float channel=smoothstep(.44,.89,wet);
  float drainage=smoothstep(.235,.71,wet);
  float m=clamp(occ.b*1.04-.016+(turf-.39)*.54+l*.158+.32*(convex-.5),0.,1.);
  // Wide tracts of green on the open plateau, cool grass in the folds and
  // reeds at the water's edge. The fine relief follows the drainage map.
  vec3 c=mix(vec3(.265,.463,.232),vec3(.669,.741,.277),m);
  c=mix(c,vec3(.246,.473,.272),drainage*.45);
  c=mix(c,vec3(.353,.569,.234)+vec3(.21,.145,.025)*silt,riparian*.44);
  c*=.982+l*.49+(turf-.38)*.18;
  // The meadow breaks up into long leeward grass beds, stony washes
  // and dry climbs. Follow the folds of the valley, not the texture axes.
  vec2 lee=mat2(.877,-.481,.481,.877)*p;
  vec2 bend=vec2(h*.31+convex*7.2,wet*7.1+h*.53-silt*11.5);
  vec3 thatch=texture2D(farmland,(lee+bend)*vec2(.00315,.0093)).rgb;
  vec3 scree=texture2D(farmland,p*.00218+bend*.00233).rgb;
  float striation=thatch.g-.383+.45*(rough.g-.39);
  float dry=smoothstep(.005,.081,thatch.r-thatch.g+.033*convex-.022*wet);
  float bars=smoothstep(.016,.148,scree.b-.25+.23*(convex-.42)+.13*dry);
  float ravine=smoothstep(.46,.87,wet+.071*(dry-.5));
  float shortGrass=clamp((.17+.59*bars)*(.24+.88*dry)+.16*convex-.11*ravine,0.,.85);
  vec3 straw=mix(vec3(.553,.563,.241),vec3(.867,.781,.413),clamp(m+striation,0.,1.));
  vec3 stubble=mix(c,straw,.57*shortGrass);
  float gully=smoothstep(.65,.99,wet+.53*striation);
  vec3 moss=mix(vec3(.285,.435,.177),vec3(.67,.618,.473),.16+.47*dry+.17*convex);
  stubble=mix(stubble,moss,.53*gully);
  stubble*=.99+.69*striation+.41*(scree.g-.393);
  c=mix(c,stubble,.24+.68*smoothstep(41.,227.,dist));
  c=turfTint(c,wp,n,dist);
  float trees=mask.r;
  c=mix(c,mix(vec3(.17,.308,.151),vec3(.282,.433,.183),m)*(.91+occ.b*.19+l*.31),trees);
  c*=1.-.184*channel+.14*(convex-.5);
  // The view from the sky integrates many thousands of individual
  // flowers. Root both the colour runs and petal cover in ground space.
  vec2 bedUV=mat2(.6,-.8,.8,.6)*(p+vec2(h*.514,h*.357));
  vec2 swale=vec2(h*.064+silt*1.47,wet*1.83+convex*.95);
  vec3 field=texture2D(farmland,p*.0081+.032*swale+vec2(.173,.62)).rgb;
  float drifts=texture2D(farmland,bedUV*vec2(.0131,.042)+field.rg*.15).g;
  float fold=1.4*(field.g-.387)+.71*(drifts-.39)+.17*(silt-.35)-.33*(wet-.37);
  vec2 sweep=mat2(.894,-.448,.448,.894)*p;
  vec2 swell=vec2(h*.61+wet*13.02,h*.347+convex*3.9);
  vec3 patches=texture2D(farmland,(sweep+swell+21.*field.rg)*vec2(.00419,.0147)).rgb;
  float lobe=(patches.b-.14)*.89+(field.b-.141)*.91+(drifts-.38)*.81;
  float ridge=wet+.394*(patches.r-.415)-.64*(convex-.46);
  float greenLine=smoothstep(.187,.44,lobe+.35*(ridge-.37));
  float hue=mask.b+.234*fold+.26*(rough.r-.428)+.377*lobe+.117*(silt-.4);
  // Grass grows up the drainage lines while drier terraces expose warm
  // mineral deposits. Keep both scales visible below a high camera.
  float travel=smoothstep(15.,197.,dist);
  float strip=smoothstep(.108,.36,.81*(field.b-.132)+.53*(patches.b-.158)-.44*striation+.136*(.5-wet));
  float sunlit=clamp(.4+1.71*striation+2.16*(drifts-.39)+.364*convex,0.,1.);
  vec3 earth=mix(vec3(.378,.401,.204),vec3(.813,.699,.413),sunlit);
  float bare=clamp(.74*strip+.39*smoothstep(.165,.44,lobe),.0,1.);
  c=mix(c,earth,travel*(1.-.923*trees)*bare*(1.-.83*mask.g));
  c*=1.+travel*(.59*(patches.g-.382)+.91*(drifts-.38)+.65*(field.g-.38));
  c=mix(c,vec3(.219,.436,.262),travel*smoothstep(.6,.914,ridge)*.25);
  vec3 flowers=mix(vec3(.639,.404,.968),vec3(1.11,.312,.522),smoothstep(.204,.354,hue));
  flowers=mix(flowers,vec3(1.081,.916,.865),smoothstep(.506,.682,hue));
  flowers=mix(flowers,vec3(1.055,.736,.198),smoothstep(.70,.844,hue));
  vec4 heads=texture2D(petalMap,(p+.71*swale)/12.);
  vec4 beds=texture2D(petalMap,bedUV*.111+swale*.053);
  float petalGroup=smoothstep(-.184,.123,fold+.39*(thatch.g-.36)-.242*lobe);
  float above=smoothstep(.11,.67,-ray.y/dist);
  float meadowMix=smoothstep(11.,mix(81.,32.,above),dist);
  float lift=smoothstep(42.,235.,dist);
  float occupancy=mix(heads.r,max(heads.r,beds.r),.51+.22*petalGroup);
  float bloom=mix(.171,min(.971,.172+.76*occupancy+.185*petalGroup),meadowMix);
  float coverage=bloom*(.32+.67*petalGroup)*mask.g*(1.-.217*smoothstep(390.,1978.,dist));
  coverage*=1.-meadowMix*(.698*greenLine+.18*strip);
  vec3 flecks=mix(flowers,vec3(1.,.935,.796),.69*heads.b);
  flecks*=.884+.29*(heads.g-.281)+.37*(drifts-.373)+.21*striation;
  c*=1.+mask.g*meadowMix*(heads.a+beds.a-1.01)*(.44-.16*lift);
  c=mix(c,flecks,coverage);
  vec2 st=vec2(p.x+p.y*.39,p.y-h*.81)*.035;
  vec3 axis=pow(abs(n),vec3(4.));
  axis/=max(.001,axis.x+axis.y+axis.z);
  vec2 wall=vec2(p.x+p.y*.29,h*.74+p.y*.033);
  vec3 fracture=texture2D(cliff,wall*.0078).rgb;
  vec3 rc=texture2D(cliff,p*.031,-.43).rgb*axis.y
      +texture2D(cliff,wp.zy*vec2(.027,.018),-.43).rgb*axis.x
      +texture2D(cliff,wp.xy*vec2(.027,.018),-.43).rgb*axis.z;
  rc=rc*.83+fracture*.42-.078;
  float grain=texture2D(cliff,st*5.1).r*1.78-.5;
  float layer=h*.113+dot(p,vec2(.036,-.038))+fracture.g*13.8+rc.r*4.1;
  float band=sin(layer)+.66*sin(layer*2.41+fracture.g*4.7)+.29*sin(layer*6.51+grain*2.1);
  float fissure=abs(sin(wall.x*.337+h*.067+6.*rc.r+2.*fracture.g));
  float fractureShade=mix(.777,1.,smoothstep(.0,.37,fissure));
  float edge=1.-n.y+(occ.b-.5)*.112+(rc.r-.283)*.19+max(h-473.,0.)*.00059;
  float split=mix(.16,.7,smoothstep(.17,.44,edge));
  float face=smoothstep(.116,.324,edge+split*(.044*band+.177*(convex-.5)));
  float growth=trees*clamp(.5+1.13*(.368-rc.r)+wet*.259,0.,1.);
  float seep=smoothstep(.43,.806,.56*wet+.44*(1.-convex)+.38*(scree.g-.39)+.62*(.4-rc.g));
  float bank=smoothstep(2.,47.,h)*(1.-smoothstep(530.,870.,h));
  float rootMoss=texture2D(treeCover,uv).r;
  // Damp seams and tree roots stain pocketed ledges below the treeline.
  float mat=clamp(.32*trees+.22*seep+.47*rootMoss+.182*(1.-convex)+.29*(rough.g-.4),0.,1.);
  float shelf=smoothstep(.159,.805,n.y+.38*mat+.3*(.44-rc.r)+.211*(turf-.39));
  float garden=bank*smoothstep(.09,.59,mat)*shelf;
  face*=1.-.57*growth*(1.-smoothstep(.12,.44,edge));
  float bedding=clamp(.45+(rc.r-.31)*1.34+(grain-.23)*.348+(convex-.45)*.31+band*.012,0.,1.);
  vec3 rock=mix(vec3(.213,.239,.278),vec3(.65,.618,.553),bedding);
  rock*=.951+.036*band+.121*fracture.r;
  rock*=mix(1.,fractureShade,(1.-smoothstep(221.,893.,dist))*face);
  rock*=mix(vec3(.633,.692,.739),vec3(1.),smoothstep(2.,86.,h+18.*(fracture.r-.41)));
  rock=mix(rock,vec3(.212,.313,.172)*(.74+rc.g),.49*growth*(1.-smoothstep(372.,799.,h)));
  vec3 lichens=mix(vec3(.155,.244,.145),vec3(.469,.551,.243),smoothstep(.18,.612,rc.r+field.g-.392));
  lichens*=.91+.62*(rough.g-.39)+.344*convex;
  rock=mix(rock,lichens,.793*garden);
  rock*=1.-.184*seep*bank*(1.-shelf)+.153*bank*striation;
  #ifdef OUTCROP
    float ledge=smoothstep(.76,.97,n.y)*smoothstep(.29,.56,rc.g+wet*.13)*smoothstep(7.,39.,h);
    rock=mix(rock,c*.722,ledge*.813);
    face=1.;
  #endif
  float talus=smoothstep(.12,.65,channel)*(1.-smoothstep(.02,.51,convex))*smoothstep(95.,340.,h);
  float exposed=smoothstep(.68,1.14,bars*.62+.54*dry-.31*wet+.34*convex+.13*band+.64*(scree.b-.25));
  float crag=exposed*smoothstep(.004,.046,1.-n.y)*smoothstep(5.,46.,h)*(1.-trees*.815)*(1.-mask.g);
  c=mix(c,rock,max(face,max(.45*crag,.71*talus)));
  float beach=(1.-smoothstep(.06,1.4+silt*2.98,h+(m-.45)*1.67+l*3.75+travel*.94*lobe))*(1.-.87*face);
  vec3 gravel=mix(vec3(.411,.384,.312),vec3(.874,.786,.612),clamp(.204+.78*silt+.58*l,0.,1.));
  float tidemark=h-.324*(rough.r-.317)+.229*(fine-.5)+.045*sin(p.x*4.+p.y*1.12);
  float washed=1.-smoothstep(.027,.313,tidemark);
  float dampness=washed*mix(1.,.26,smoothstep(26.,474.,dist));
  float fleck=texture2D(cliff,p*.61).r;
  gravel*=(.888+.126*smoothstep(.014,1.,tidemark))*(1.+travel*(.38*lobe+.51*striation));
  gravel*=mix(vec3(1.),vec3(.719,.788,.821),dampness)*(.917+.29*fleck);
  c=mix(c,gravel,beach);
  float snow=smoothstep(725.,909.,h-(1.-n.y)*786.+(occ.b-.5)*361.+(rc.r-.3)*343.);
  if(weatherSurface.y>0.){
    // Build up on ledges and in the meadow first. Preserve the existing
    // snow lighting, branch shadows and the walkers' compressed tracks.
    float fresh=smoothstep(.49,.953,n.y)*(.75+.34*rough.g+.116*(occ.b-.54));
    fresh*=smoothstep(.018,.39,tidemark)*(1.-.51*trees);
    snow=max(snow,weatherSurface.y*clamp(fresh,.0,.96));
  }
  c=mix(c,vec3(.96,.99,1.)*(1.01+grain*.19),snow);
  #ifndef OUTCROP
    if(tracks>0&&dist<18.&&max(beach,snow)>.17){
      float depth=impression(wp.xz)*(1.-smoothstep(10.,18.,dist));
      c*=1.-depth*(snow*vec3(.331,.268,.19)+beach*vec3(.31,.32,.33));
    }
  #endif
  vec2 dn=mix(texture2D(grass,p*.187).rg-.5,texture2D(stone,st*3.73).rg-.5,face);
  dn+=.55*(texture2D(pebble,puv).rg-.5);
  n=normalize(n+vec3(dn.x,0.,dn.y)*(.46+face*.66)*fadeDetail);
  float diff=max(dot(n,sun),0.);
  float rim=pow(max(dot(n,vec3(.7,.32,.63)),0.),2.);
  float sh=(.55+.45*occ.r)*(.61+.39*occ.g)*sqrt(sunVisibility(wp));
  vec3 light=vec3(.24,.36,.58)*skyFill*(.57+.43*n.y)+keyLight*vec3(1.42,1.24,.92)*diff*sh*sh;
  light*=(.598+.402*occ.g)*(.702+.501*convex);
  light+=skyFill*vec3(.085,.113,.172)*rim*face;
  vec3 snowLight=vec3(.259,.388,.624)*skyFill*(.66+.39*n.y)+vec3(.981,.912,.831)*keyLight*diff*sh;
  light=mix(light,snowLight,snow*.84);
  float forestDist=length(ray*vec3(1.,.44,1.));
  float cover=rootMoss*(1.-smoothstep(.65,1.,forestDist/uTreeRange));
  float local=contactShadow(wp,.00015);
  float farTrees=cover*(.29+.71*smoothstep(88.,175.,dist))*(.63+.37*sh);
  vec3 col=c*c*light*mix(shadow(),1.,solePoints[0].w*.63)*bootShade(wp)*mix(vec3(1.),vec3(.22,.31,.47),farTrees);
  col*=mix(mix(vec3(.234,.29,.45),vec3(.464,.526,.68),face*.87),vec3(1.),local);
  col*=mix(vec3(.427,.515,.663),vec3(1.),grassLight(wp));
  col+=surfaceLight*vec3(.014,.016,.006)*diff*(1.-face)*sh;
  float spec=pow(max(.0,dot(normalize(sun-normalize(ray)),n)),43.);
  col+=keyLight*vec3(.143,.166,.179)*washed*spec*sh*local*beach;
  if(weatherSurface.x>0.){
    float coat=weatherSurface.x*(1.-snow)*smoothstep(.23,.97,n.y);
    col*=1.-.151*coat;
    col+=skyFill*coat*(.024+.128*pow(1.-max(.0,dot(n,-normalize(ray))),4.))*(.43+.57*rough.g);
  }
  col+=c*c*warmStone(wp,n,tm);
  gl_FragColor=vec4(air(col,normalize(ray),dist),1.);
}
`
const waterFS=common+waterShader
// Concentric grids. The outer strip of each grid snaps to the next coarser grid.
function meshGrid(){
 const steps=[.25,128,64,32,16,8,4,2,1,.5],s=128,counts=[]
 // Use integer lattice coordinates and quarter-metre steps. All powers
 // of two reconstruct exactly, with no temporary multi-million-item arrays.
 const verts=new Int16Array(steps.length*(2*s+1)**2*3)
 const ids=new Uint32Array((4+3*(steps.length-1))*s*s*6)
 let point=0,offset=0
 // A complete centre followed by rings in *descending* order. One draw range
 // selects the narrowest useful ring, the centre scales to fill its hole.
 for(const step of steps){
   for(let k=-s;k<=s;k++)for(let i=-s;i<=s;i++){
     const idx=point/3
     verts[point++]=i;verts[point++]=step*4;verts[point++]=k
     if(k===s||i===s||step!==.25&&(i>=-s/2&&i<s/2&&k>=-s/2&&k<s/2))continue
     const b=idx+2*s+1
     ids[offset++]=idx;ids[offset++]=b;ids[offset++]=idx+1
     ids[offset++]=idx+1;ids[offset++]=b;ids[offset++]=b+1
   }
   if(step<=8&&step>.25)counts.unshift(offset)
 }
 const g=new T.BufferGeometry()
 g.userData.indices=counts
 g.setAttribute('position',new T.BufferAttribute(verts,3))
 g.setIndex(new T.BufferAttribute(ids,1))
 return g
}
export function groundMaps(){
 return {petalMap:bloomBed(),turfLayer:shortTurf()}
}
export function landscape(scene,world,detail=groundMaps()){
 const tex=(name,mirror=false)=>{
   const t=new T.Texture(world.assets[name+'.webp'])
   t.flipY=false;t.wrapS=t.wrapT=mirror?T.MirroredRepeatWrapping:T.RepeatWrapping
   t.anisotropy=8;t.needsUpdate=true; return t
 }
 const relief=new T.DataTexture(world.heights,N,N,T.RedFormat,T.FloatType)
 relief.magFilter=relief.minFilter=T.LinearFilter;relief.wrapS=relief.wrapT=T.MirroredRepeatWrapping;relief.needsUpdate=true
 scene.userData.relief=relief
 const maps={baseScale:1,uTreeRange:1,...detail,relief,treeCover:canopy(world).texture,weather:tex('sun',true),biome:tex('biomes',true),basin:tex('basin',true),cliff:tex('rock_face_04diff'),stone:tex('rock_face_04nor_gl'),farmland:tex('aerial_grass_rockdiff'),pebble:tex('aerial_grass_rocknor_gl'),meadow:tex('leafy_grassdiff'),grass:tex('leafy_grassnor_gl'),rider:canopy(world).rider,tm:0,power:0}
 const uniforms=Object.fromEntries(Object.entries(maps).map(([k,value])=>[k,{value}]))
 Object.assign(uniforms,contactUniforms(scene).uniforms,grassShadows(scene),scene.userData.weather)
 const wind=scene.userData.wind=meadowWind(scene,world,uniforms)
 const terrain=new T.Mesh(meshGrid(),new T.ShaderMaterial({uniforms,vertexShader:groundVS,fragmentShader:groundFS}))
 terrain.frustumCulled=false
 terrain.name='山川'
 depthPrime(scene,terrain,-3)
 const bridge=crossing(scene,uniforms)
 scene.userData.clipmap=(camera,q)=>{
   bridge(camera)
   const pos=camera.position
   const a=Math.min(Math.abs(pos.y),Math.abs(pos.y-world.ground(pos.x,pos.z)))
   const level=Math.max(q===0?2:0,a>143?4:a>72?3:a>36?2:a>16?1:0)
   uniforms.uTreeRange.value=[2440,3920,4820][q]
   uniforms.baseScale.value=1<<level
   terrain.geometry.setDrawRange(0,terrain.geometry.userData.indices[level])
 }
 const water=new T.Mesh(new T.PlaneGeometry(35000,35000,20,20).rotateX(-Math.PI/2),new T.ShaderMaterial({uniforms,vertexShader:common+waterVertex,fragmentShader:waterFS}))
 water.frustumCulled=false
 water.name='湖面'
 depthPrime(scene,water,-4,null)
 scene.add(terrain,water)
 const imprint=attachLake(scene,water,uniforms)
 cascades(scene,uniforms)
 strata(scene,world,uniforms,groundFS)
 return (t,p,boost,velocity,state)=>{
   wind.update(t,p,velocity,boost,state)
   imprint(t,p,velocity,boost,state)
   uniforms.tm.value=t;uniforms.rider.value.copy(p);uniforms.power.value=boost}
}
