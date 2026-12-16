import * as T from 'three'
import {createDaylight,solarUniforms,startHour} from './daylight.js'
import {firmament} from './firmament.js'
import {towers} from './cloudbanks.js'
import {cloudSampler} from './cloudprofile.js'
import {cloudMotion} from './cloudflow.js'
import {vortex} from './cloudvortex.js'

// Shared, seamless noise volume. The four channels encode cloud bodies, billows,
// large-scale weather and fine turbulent erosion. The seed keeps landmarks stable.
export function noiseVolume() {
  const n = 96, count = n*n*n
  let seed = 231
  const rand = () => ((seed = Math.imul(1664525,seed)+1013904223>>>0) / 4294967296)
  const data = new Uint8Array(count*4)
  function octave(m){
    const out = new Float32Array(count), lattice = Float32Array.from({length:m*m*m},rand)
    const step = new Int32Array(n), next = new Int32Array(n), weight = new Float32Array(n)
    for(let i=0;i<n;i++){
      const t=i*m/n
      step[i]=Math.floor(t)
      next[i]=(step[i]+1)%m
      const f=t-step[i]
      weight[i]=f*f*(3-2*f)
    }
    let i=0
    for(let z=0;z<n;z++) for(let y=0;y<n;y++){
      const j=(step[z]*m+step[y])*m, k=(step[z]*m+next[y])*m
      const l=(next[z]*m+step[y])*m, o=(next[z]*m+next[y])*m
      const w=weight[z], v=weight[y]
      for(let x=0;x<n;x++){
        const a=step[x],b=next[x],u=weight[x]
        out[i++]= ((lattice[j+a]*(1-u)+lattice[j+b]*u)*(1-v)+(lattice[k+a]*(1-u)+lattice[k+b]*u)*v)*(1-w)
                   +((lattice[l+a]*(1-u)+lattice[l+b]*u)*(1-v)+(lattice[o+a]*(1-u)+lattice[o+b]*u)*v)*w
      }
    }
    return out
  }
  const a=octave(6),b=octave(12),c=octave(24),d=octave(48)
  // Carve the domes from overlapping spheres, including images across the seam.
  const domes = new Float32Array(count)
  for(let j=0;j<950;j++){
    const x=rand()*n,y=rand()*n,z=rand()*n,r=6+rand()*6,ir=1/(r*r)
    for(let k=Math.ceil(z-r);k<=z+r;k++){
      const dz=(k-z)**2
      for(let v=Math.ceil(y-r);v<=y+r;v++){
        const dy=dz+(v-y)**2
        if(dy>r*r)continue
        const offset=(((k+n)%n)*n+(v+n)%n)*n
        for(let u=Math.ceil(x-r);u<=x+r;u++){
          const f=1-(dy+(u-x)**2)*ir
          const i=offset+(u+n)%n
          if(f>domes[i])domes[i]=f
        }
      }
    }
  }
  for(let i=0;i<count;i++){
    data[i*4]=255*(.58*a[i]+.25*b[i]+.12*c[i]+.05*d[i])
    data[i*4+1]=255*(.64*domes[i]+.22*c[i]+.14*d[i])
    data[i*4+2]=255*a[i]
    data[i*4+3]=255*(.55*b[i]+.3*c[i]+.15*d[i])
  }
  const volume = new T.Data3DTexture(data,n,n,n)
  volume.minFilter=volume.magFilter=T.LinearFilter
  volume.wrapS=volume.wrapT=volume.wrapR=T.RepeatWrapping
  volume.needsUpdate=true
  return volume
}

// Project terrain toward the sun so mist can be illuminated or shadowed by
// surrounding summits. The projected horizon is continuous along the NW axis.
function sunlightCeiling(world){
  const n=768, level=new Float32Array(n*n), bytes=new Uint8Array(n*n)
  if(world?.heights){
    for(let z=0;z<n;z++)for(let x=0;x<n;x++){
      const i=z*n+x
      const surface=world.heights[z*3*(n*3)+x*3]
      const previous=x&&z?level[i-n-1]-12*.63/.52:0
      level[i]=Math.max(surface,previous)
      bytes[i]=Math.max(0,Math.min(255,Math.round(level[i]/8)))
    }
  }
  const tex=new T.DataTexture(bytes,n,n,T.RedFormat)
  tex.minFilter=tex.magFilter=T.LinearFilter
  tex.needsUpdate=true
  return tex
}

// A small progressive, periodic blue-noise rank texture keeps each jittered
// primary ray independent without introducing a diagonal Bayer pattern.
function jitterMap(){
  const n=32, size=n*n, order=new Uint8Array(size), energy=new Float32Array(size)
  const kernel=[]
  for(let x=-5;x<=5;x++)for(let y=-5;y<=5;y++)kernel.push([x,y,Math.exp(-(x*x+y*y)/3.5)])
  let seed=427
  for(let i=0;i<size;i++)energy[i]=.007*((seed=Math.imul(196314165,seed)+907633515>>>0)/4294967296)
  for(let rank=0;rank<size;rank++){
    let min=0
    for(let j=1;j<size;j++)if(energy[j]<energy[min])min=j
    const a=min%n,b=min>>5
    order[min]=rank>>2
    energy[min]=1e3
    for(const [x,y,w] of kernel)energy[((b+y)&31)*n+((a+x)&31)]+=w
  }
  const tex=new T.DataTexture(order,n,n,T.RedFormat)
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.needsUpdate=true
  return tex
}

const common = /* glsl */`
precision highp sampler3D;
uniform sampler3D uNoise;
uniform float uTime;
${solarUniforms}
uniform float uHeight;
varying vec2 vUv;
varying vec3 vRay;
`
const skyFragment = /* glsl */`
${common}
${firmament}
void main(){
  vec3 sky=upperAir(normalize(vRay));
  gl_FragColor=vec4(sky,1.);
  #include <colorspace_fragment>
}
`

const shape = /* glsl */`
${common}
uniform sampler2D uDepth;
uniform sampler2D uCeiling;
uniform vec2 uClip;
uniform float uQuality;

uniform sampler2D uJitter;
uniform float uShift;
float body(vec3 p, bool detail){
  float h=(p.y-674.)*(1./889.);
  if(h<-.11||h>1.)return 0.;
  vec3 q=(p-vec3(1060.,0.,500.))*vec3(.000138,.000206,.000138);
  vec4 n=textureLod(uNoise,q,0.);
  // Anchor weather to the landmarks while advecting the turbulence.
  vec2 region=p.xz+vec2(1.65,-.482)*uTime;
  vec2 loc=region-vec2(1500.,-2550.);
  float overcast=1.-smoothstep(1480.*1480.,3890.*3890.,dot(loc,loc));
  // Keep the southern edge of the great cloud bank scalloped. The main
  // valley looks into the blue gaps, with the deeper shelf to the north.
  float boundary=region.y+1147.*(n.b-.493)-436.*smoothstep(-70.,1441.,region.x);
  overcast*=1.-smoothstep(-2940.,-1009.,boundary);
  // A lower blanket of cloud extends to the high northern ridges.
  float stratus=(1.-smoothstep(-4420.,-2910.,region.y))*(1.-smoothstep(.2,.71,h));
  float h0 = h+(n.a-.47)*.27+(.5-n.r)*.115;
  float valley=1.-smoothstep(840.,2200.,length(region-vec2(380.,-420.)));
  float edgeSea=smoothstep(-3390.,-1480.,region.y);
  float profile = valley*.157+.361*(1.-smoothstep(0.,.222,h0)) + .359*h*h;
  float shelf=overcast*(1.-smoothstep(.213,.68,h));
  float dune=smoothstep(-.03,.308,h0+(.191*n.b+.151*n.a-.182));
  shelf*=mix(.25,1.,dune);
  profile+=.152*edgeSea*(1.-dune);
  profile+=.064*smoothstep(-3130.,-1420.,region.y)*(1.-smoothstep(-710.,406.,region.y));
  float f=n.r+.131*(n.b-.5)+.331*overcast+.411*stratus+.316*shelf-profile-.657-.043*smoothstep(-1570.,821.,region.y);
  // The updraft over the starting bend feeds a detached cottony bank.
  // It is high and compact enough to leave the river vista unobstructed.
  vec2 thermal=(region-vec2(112.,2617.))/vec2(571.,467.);
  float thermalY=(h-.49+.171*(n.a-.5))/.195;
  float cap=.459+.411*(n.b-.5)+.255*(n.g-.54)-.536*dot(thermal,thermal)-.51*thermalY*thermalY;
  f=max(f,cap);
  // The north-west ridge holds an orographic bank. A saddle on its
  // windward side leaves a vista before the first wall of cloud.
  vec2 passXZ=region-vec2(2450.,-3250.);
  float along=-.707107*(passXZ.x+passXZ.y),side=.707107*(passXZ.x-passXZ.y);
  float skirt=smoothstep(32.,234.,along)*(1.-smoothstep(1310.,2080.,along))
        *(1.-smoothstep(109.,564.,abs(side)+148.*(n.b-.48)));
  float bank=.17+.21*(n.g-.48)+.11*(n.a-.47)+.0049*(1208.-p.y);
  f=mix(f,clamp(f,bank-.045,bank+.147),skirt*smoothstep(824.,1039.,p.y));
  vec2 saddle=vec2((along+84.)/242.,side/320.);
  f=min(f,.0062*(1066.-p.y)+.584*dot(saddle,saddle)+.513*(n.g-.47));
  // Grow a low, broken shelf into a continuous rain deck. Match the
  // density probe in cloudprofile.js so the wake finds the new cloud.
  if(weatherFront.x>0.){
    float sheet=.384+.83*(n.r-.5)+.27*(n.g-.43)-2.54*(h0-.411)*(h0-.411);
    f=mix(f,max(f,sheet),weatherFront.x);
  }
  if(f<-.27) return 0.;
  vec4 cell = textureLod(uNoise,p*.00069+n.a*.057,0.);
  f += .338*(cell.g-.486)+.182*(cell.r-.5);
  // The remaining [0,1] noise taps can add at most .094652 + .036268.
  // Skip taps only if the full sum is already outside the density ramp.
  if(detail && f<.22){
    if(f<-.124)return 0.;
    vec4 edge = textureLod(uNoise,p*.00236+vec3(.1,uTime*.00072,.4)+cell.r*.11,0.);
    f+=.124*(edge.g-.527)+.072*(edge.r-.5);
    if(f<-.029)return 0.;
    if (uQuality>.5 && f<.189) {
      vec4 turbulence=textureLod(uNoise,p*.00671+edge.r*.09+vec3(0.,uTime*.001,.1),0.);
      f+=.044*(turbulence.g-.528)+.031*(turbulence.a-.5);
    }
  }
  return smoothstep(.008,.149,f)*smoothstep(0.,.13,h0)*(1.-smoothstep(.83,1.,h));
}
`
const shadeFragment = /*glsl*/`
${shape}
uniform vec3 cloudOrigin;
uniform sampler2D groundHeight;
void main(){
  vec2 foot=cloudOrigin.xy+(vUv-.5)/cloudOrigin.z;
  vec3 p=vec3(foot.x,0.,foot.y);
  vec3 wind=vec3(-1.65,0.,.482)*uTime;
  float sum=0.;
  for(int i=0;i<14;i++){
    vec3 place=p+uSun*((666.+float(i)*63.)/uSun.y)+wind;
    sum+=body(place,false);
  }
  float shade=1.-exp(-.47*sum);
  // Project mountain horizons in the actual direction of daylight.
  // A spare channel carries the lowest unobstructed elevation. Receivers
  // above a ridge (trees, spray) therefore do not inherit its whole shadow.
  float ceiling=0.;
  float range=16.;
  for(int j=0;j<34;j++){
    float ground=textureLod(groundHeight,(foot+range*uSun.xz+4610.)/9216.,0.).r;
    ceiling=max(ceiling,ground-range*uSun.y);
    range=range*1.13+12.;
  }
  gl_FragColor=vec4(shade,ceiling/2670.,0.,1.);
}
`
const cloudFragment=/*glsl*/`
${shape}
${vortex}
float cloudAngle(vec3 dir){
  return max(.0,dot(dir,sunward)*(1.-2.*climate.w));
}
vec3 cloudColour(float top,float mu,float shadow,float farFog){
  float sun=exp(-shadow*1.894);
  float scatter=exp(-shadow*.637);
  float forward=pow(mu,7.)*.204+pow(mu,35.)*.822;
  float warm=climate.z;
  float evening=smoothstep(-.54,.54,-sunward.x);
  float elevation=smoothstep(-.139,.027,climate.x);
  vec3 diffuse=mix(vec3(.186,.278,.407),vec3(.327,.429,.575),top);
  diffuse*=.728+.27*scatter;
  vec3 direct=vec3(1.,.934,.809)*keyLight;
  vec3 ambient=diffuse*skyFill;
  vec3 grazing=mix(vec3(.948,.452,.411),vec3(1.33,.682,.402),elevation);
  // Single scattering lights the rim. Two softer lobes preserve light
  // inside a deep bank without flattening the folds of its upper surface.
  vec3 bounced=mix(vec3(.218,.256,.316),vec3(.235,.123,.223),warm);
  ambient+=bounced*skyFill*(.144+.291*scatter+.195*top);
  ambient+=warm*(.282+.663*mu)*vec3(.244,.101,.111)*(.73+.29*top);
  vec3 lit=ambient+direct*((.592+forward)*sun+.128*scatter);
  lit+=grazing*warm*(.142+.286*mu)*(sun+.113*scatter);
  lit*=mix(vec3(1.),mix(vec3(.943,1.013,1.119),vec3(1.141,.948,.778),evening),warm);
  lit+=vec3(.024,.063,.089)*climate.w*(.2+.73*mu)*sun;
  vec3 horizon=mix(vec3(.553,.71,.919),mix(vec3(.666,.385,.517),vec3(.978,.374,.231),evening),warm);
  horizon*=mix(vec3(.247,.217,.385),vec3(1.),smoothstep(-.182,.001,climate.x));
  horizon=mix(horizon,vec3(.053,.112,.217),climate.w);
  if(weatherFront.y>0.){
    float grey=dot(lit,vec3(.22,.61,.17));
    lit=mix(lit,grey*vec3(.83,.952,1.093),weatherFront.y*.44);
    lit*=1.-weatherFront.z*(.10+.24*(1.-top));
    horizon=mix(horizon,vec3(.455,.592,.718)*skyFill,weatherFront.y);
  }
  return mix(lit,horizon+keyLight*.097*mu,farFog*.861);
}
vec3 illuminate(vec3 p, float density,float mu,float farFog) {
  float top=clamp((p.y-682.)/842.,0.,1.);
  float shadow=.185*density + .76*body(p+uSun*38.,true)
                         + .83*body(p+uSun*91.,false)
                         + 1.18*body(p+uSun*226.,false);
  if(uQuality>1.5) shadow+=1.4*body(p+uSun*448.,false);
  vec3 col=cloudColour(top,mu,shadow,farFog);
  float bottom=(1.-smoothstep(.155,.54,top))*smoothstep(.66,2.,shadow);
  if(bottom>.0){
    vec4 dep=textureLod(uNoise,p*vec3(.00054,.00024,.00054),0.);
    col+=bottom*skyFill*(vec3(.069,.084,.091)+vec3(.138,.153,.163)*
        smoothstep(.184,.85,.57*dep.g+.43*dep.a));
  }
  return col;
}
vec2 slab(float y,float direction, float floorY, float ceiling, float limit){
  float inv = 1./(abs(direction)<.00001?.00001:direction);
  vec2 q=(vec2(floorY,ceiling)-y)*inv;
  return vec2(max(15.,min(q.x,q.y)),min(limit,max(q.x,q.y)));
}
${towers}
vec4 cumulus(vec3 ro,vec3 rd, float farPoint,float xi) {
  vec2 span=slab(ro.y,rd.y,578.,1563.,min(13800.,farPoint));
  vec2 nearWake=wakeRange(ro,rd);
  bool within=nearWake.x<15.&&nearWake.y>1.&&ro.y>580.&&ro.y<1560.;
  if(within)span.x=1.16;
  if(span.y<=span.x) return vec4(0.);
  vec4 sum=vec4(0.);
  float mu=cloudAngle(rd);
  float grain=uQuality<.5?.83:(uQuality<1.5?.435:.293);
  float distanceAlong=span.x;
  float stepSize=0.;
  vec3 wind=vec3(-1.65,0.,.482)*uTime;
  for(int i=0;i<276;i++){
    if(distanceAlong>=span.y || sum.a>.992)break;
    bool local=distanceAlong+10.>nearWake.x&&distanceAlong<nearWake.y;
    float stepDist=min(134.,15.8+distanceAlong*.036)*grain;
    if(local)stepDist=min(stepDist,(.269+distanceAlong*.063)*(.64+grain));
    stepSize=min(span.y-distanceAlong,stepDist);
    float d=distanceAlong+stepSize*mix(.5,xi,local?mix(.77,1.,smoothstep(0.,70.,distanceAlong)):1.);
    vec3 p=ro+rd*d;
    vec4 wake=vec4(1.,0.,0.,0.);
    if(local)p=turnCloud(p,wake);
    p+=wind;
    float den=wake.x>.001?body(p,true)*wake.x:0.;
    den=max(den,wake.w);
    if(den>.002){
      float farFog=1.-exp(-d*(.000088+weatherFront.y*(.000035+.000182*weatherFront.z+.000137*weatherFront.w)));
      vec3 color=cloudRim(illuminate(p,den,mu,farFog),wake,den);
      float coverage=1.-exp(-den*stepSize*(.042+.181*wake.z));
      coverage *= mix(smoothstep(0.,85.,d),smoothstep(1.14,4.61,d),smoothstep(.0,.51,wake.z))*(1.-smoothstep(8200.,13800.,d));
      sum+=vec4(color,1.)*(coverage*(1.-sum.a));
    }
    distanceAlong+=stepSize;
  }
  return sum;
}
// Distant slanting rain drifts in and out between the ridges. In broken
// cloud, instead sample the actual projected gaps for shafts of sunlight.
// Restrict this to the lower air beyond the playable foreground.
uniform sampler2D cloudShade;
uniform vec3 cloudOrigin;
vec4 valleyWeather(vec3 ro,vec3 rd,float endT,float xi){
  float exposure=weatherFront.y;
  if(exposure<.001||endT<120.)return vec4(0.);
  vec2 span=slab(ro.y,rd.y,8.,809.,min(endT,3480.));
  span.x=max(span.x,120.);
  if(span.y<=span.x)return vec4(0.);
  float curtain=weatherFront.z+.53*weatherFront.w;
  float rays=smoothstep(.045,.24,exposure)*(1.-smoothstep(.26,.58,exposure));
  rays*=smoothstep(.008,.136,climate.x)*step(.000001,cloudOrigin.z);
  if(curtain+rays<.001)return vec4(0.);
  float stride=(span.y-span.x)/12.;
  vec2 offset=uSun.xz/max(.09,uSun.y);
  float drops=0.,beams=0.;
  for(int j=0;j<12;j++){
    float travel=span.x+stride*(float(j)+mix(.5,xi,.59));
    vec3 p=ro+rd*travel;
    float edge=smoothstep(120.,498.,travel)*(1.-smoothstep(2330.,3480.,travel));
    edge*=smoothstep(8.,106.,p.y)*(1.-smoothstep(581.,809.,p.y));
    if(curtain>.001){
      vec2 drift=p.xz+vec2(.18,.068)*p.y-vec2(6.33,2.16)*weatherSurface.w;
      vec3 cell=vec3(drift*.000269,p.y*.000032);
      vec4 pattern=textureLod(uNoise,cell,0.);
      float veil=textureLod(uNoise,cell*3.71+pattern.g*.041,0.).r;
      drops+=edge*smoothstep(.475,.683,pattern.r*.78+veil*.22);
    }
    if(rays>.001){
      vec2 uv=(p.xz-p.y*offset-cloudOrigin.xy)*cloudOrigin.z+.5;
      float cloud=textureLod(cloudShade,uv,0.).r;
      float gap=1.-smoothstep(.064,.43,cloud);
      float wall=textureLod(uCeiling,p.xz/9216.+.50065,0.).r*2040.;
      beams+=edge*gap*smoothstep(-4.,38.,p.y-wall);
    }
  }
  float alpha=1.-exp(-drops*stride*curtain*.000209);
  float forward=max(0.,dot(rd,uSun));
  float lit=beams*rays*stride*(.000017+.000087*forward*forward);
  return vec4(skyFill*vec3(.433,.501,.578)*alpha+keyLight*vec3(1.,.921,.772)*lit,alpha);
}
// Sunlight returned by droplets after a passing shower. Evaluate the
// primary bow around the antisolar direction on the same rays (including
// reflections) as the cloud layer. A short path through rain cannot light
// the foreground, and a ridge in shadow dims its section of the arc.
uniform float uBow;
vec3 afterRain(vec3 ro,vec3 rd,float endT){
  float axis=-dot(rd,sunward);
  if(axis<.704||axis>.799||endT<121.)return vec3(0.);
  vec2 span=slab(ro.y,rd.y,0.,1080.,min(1990.,endT));
  float path=span.y-span.x;
  if(path<120.)return vec3(0.);
  vec3 site=ro+rd*mix(span.x,span.y,.48);
  float wall=textureLod(uCeiling,site.xz/9216.+.50065,0.).r*2040.;
  float lit=mix(.35,1.,smoothstep(-75.,81.,site.y-wall));
  vec3 cell=site*.00034-vec3(.0019,.0,.00071)*weatherSurface.w;
  float veil=textureLod(uNoise,cell,0.).r;
  float light=smoothstep(.009,.154,sunward.y)*smoothstep(120.,1240.,path)*lit;
  // Disperse the outer red caustic through the inner blue-violet edge.
  vec3 band=(axis-vec3(.7419,.7523,.7634))*vec3(102.,94.,95.);
  vec3 spectrum=exp(-band*band)+.16*exp(-.2*band*band);
  return spectrum*(.137+.123*veil)*light*uBow;
}
vec4 mountainMist(vec3 ro,vec3 rd,float endT,float xi){
  vec2 span=slab(ro.y,rd.y,45.,687.,min(endT,4100.));
  if(span.y<=span.x)return vec4(0.);
  vec2 a=ro.xz-vec2(0.,-1450.);
  float nearest=clamp(-dot(a,rd.xz)/max(.001,dot(rd.xz,rd.xz)),span.x,span.y);
  if(length(a+rd.xz*nearest)>2040.)return vec4(0.);
  float stepSize=(span.y-span.x)/23.;
  vec4 mist=vec4(0.);
  float forward=pow(max(dot(uSun,rd),.0),3.);
  for(int i=0;i<23;i++){
    float k=span.x+(float(i)+xi)*stepSize;
    vec3 p=ro+rd*k;
    if(k<=235.||k>=3720.||p.y<117.||p.y>499.)continue;
    float edge=1.-smoothstep(490.,2020.,length(p.xz-vec2(0.,-1450.)));
    if(edge<.003)continue;
    vec3 q=p*vec3(.00029,.00113,.00029)+vec3(-.00056,0.,.00018)*uTime;
    vec4 n=textureLod(uNoise,q,0.);
    float f=textureLod(uNoise,q*3.92,0.).r;
    float dy=abs(p.y-308.-143.*(n.a-.5));
    float den=smoothstep(.509,.79,.65*n.r+.35*f)*(1.-smoothstep(0.,119.,dy));
    float gateY=textureLod(uCeiling,p.xz/9216.+.50065,0.).r*2040.;
    float lit=smoothstep(-21.,27.,p.y-gateY);
    float extinction=den*.00146*edge*smoothstep(235.,721.,k)*(1.-smoothstep(2240.,3720.,k));
    float alpha=1.-exp(-extinction*stepSize);
    vec3 color=mix(vec3(.208,.328,.445),vec3(.678,.785,.88),lit)*surfaceLight+vec3(.337,.28,.204)*forward*lit*keyLight;
    mist+=vec4(color,1.)*(alpha*(1.-mist.a));
  }
  return mist;
}
void main(){
  float z=texture2D(uDepth,vUv).r;
  float viewDepth=(uClip.x*uClip.y)/(uClip.y-z*(uClip.y-uClip.x));
  vec3 rd=normalize(vRay);
  float farPoint=viewDepth<15.?24000.:viewDepth*length(vRay);
  float xi=mix(.5,fract(texture2D(uJitter,gl_FragCoord.xy/32.).r+uShift),.867);
  vec4 cloud=cumulus(cameraPosition,rd,farPoint,xi);
  // Upper towers are sorted by height. Skip the extra march when
  // lower cumulus, terrain or a mountain already blocks the whole ray.
  if(cameraPosition.y>1510.||cloud.a<.985){
    vec4 tower=highCumulus(cameraPosition,rd,farPoint,xi);
    cloud=rd.y<.0?tower+cloud*(1.-tower.a):cloud+tower*(1.-cloud.a);
  }
  vec4 mist=mountainMist(cameraPosition,rd,farPoint,xi);
  if(weatherFront.y>0.){
    vec4 air=valleyWeather(cameraPosition,rd,farPoint,xi);
    mist+=air*(1.-mist.a);
  }
  if(uBow>.0001&&sunward.y>.009)mist.rgb+=afterRain(cameraPosition,rd,farPoint);
  gl_FragColor=rd.y>0.?mist+cloud*(1.-mist.a):cloud+mist*(1.-cloud.a);
}
`

const resolveFragment = /* glsl */`
uniform sampler2D uLayer;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec2 d=uTexel*.503;
  vec4 c=texture2D(uLayer,vUv)*.176;
  c+=.086*(texture2D(uLayer,vUv+vec2(0.,d.y))+texture2D(uLayer,vUv-vec2(0.,d.y))+texture2D(uLayer,vUv+vec2(d.x,0.))+texture2D(uLayer,vUv-vec2(d.x,0.)));
  c+=.12*(texture2D(uLayer,vUv+d)+texture2D(uLayer,vUv-d)
           +texture2D(uLayer,vUv+vec2(d.x,-d.y))+texture2D(uLayer,vUv+vec2(-d.x,d.y)));
  gl_FragColor=c;
}
`
function pass(uniforms,fragmentShader,depth=1,blend=false){
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3))
  const mat=new T.ShaderMaterial({
    uniforms, depthWrite:false, depthTest:true, transparent:blend, premultipliedAlpha:blend,
    vertexShader: /* glsl */`
      varying vec2 vUv;
      varying vec3 vRay;
      void main(){
        vUv=position.xy*.5+.5;
        vRay=vec3((position.x+projectionMatrix[2].x)/projectionMatrix[0][0],(position.y+projectionMatrix[2].y)/projectionMatrix[1][1],-1.) *mat3(viewMatrix);
        gl_Position=vec4(position.xy,${depth===1?'1.':'-projectionMatrix[2][2]+projectionMatrix[3][2]/15.'},1.);
      }
    `,fragmentShader
  })
  const mesh=new T.Mesh(g,mat)
  mesh.frustumCulled=false
  mesh.renderOrder=9998
  return mesh
}

export function createSky(scene,world){
  const layers=Array.from({length:2},()=>new T.WebGLRenderTarget(2,2,{depthBuffer:false,type:T.HalfFloatType}))
  for(const l of layers)l.texture.name='Cloud radiance and coverage'
  const light=createDaylight()
  const u={...light.uniforms,uHeight:{value:1080},
    uJitter:{value:jitterMap()},uShift:{value:0}, uCeiling:{value:sunlightCeiling(world)}, uNoise:{value:noiseVolume()}, uTime:{value:0},
    uBow:{value:0},uQuality:{value:1}, uClip:{value:new T.Vector2()},uDepth:{value:null},
    uTexel:{value:new T.Vector2()},uLayer:{value:layers[0].texture}
  }
  const projected=new T.WebGLRenderTarget(512,512,{depthBuffer:false,format:T.RGFormat})
  const flow=cloudMotion(cloudSampler(u.uNoise.value))
  if(world)world.cloudMotion=flow
  Object.assign(u,flow.uniforms)
  const origin=new T.Vector3()
  const weather=scene.userData.weather={...light.uniforms,billows:u.uNoise,cloudShade:{value:projected.texture},cloudOrigin:{value:origin}}
  const shade=pass({...u,...weather,groundHeight:{value:null}},shadeFragment)
  shade.material.depthTest=false
  const center=new T.Vector3(1e6,1e6,0)
  const prior=new T.Vector3()
  let drawn=-1e6,cover=-1e6
  scene.userData.cloudShadows=(renderer,camera,quality,t)=>{
    if(!quality){origin.z=0;drawn=-1e6;return}
    const {x,z}=camera.position
    if(Math.hypot(x-center.x,z-center.y)>1760||Math.abs(t-drawn)>4.6||Math.abs(u.weatherFront.value.x-cover)>.037||prior.distanceToSquared(u.uSun.value)>.000072){
      prior.copy(u.uSun.value)
      shade.material.uniforms.groundHeight.value=scene.userData.relief
      center.set(24*Math.round(x/24),24*Math.round(z/24),1/12288)
      origin.copy(center)
      renderer.autoClear=true
      renderer.setRenderTarget(projected)
      renderer.render(shade,camera)
      drawn=t;cover=u.weatherFront.value.x
    }
    origin.set(center.x+1.65*(t-drawn),center.y-.482*(t-drawn),center.z)
  }
  const sky=pass(u,skyFragment)
  scene.add(sky)
  const march=pass({...u,cloudShade:weather.cloudShade,cloudOrigin:weather.cloudOrigin},cloudFragment), resolve=pass(u,resolveFragment,15,true)
  march.material.depthTest=false
  return {
    light,flow,passes:[shade,march,resolve],
    coverage:layers[0].texture,
    setHour(hour=startHour,h=1080,weather){
      light.update(hour,weather)
      u.uHeight.value=h;u.uBow.value=weather?.bow||0
    },
    jitter(frame){u.uShift.value=(frame*.61803398875)%1},
    update(t,dt,camera,quality=1){u.uTime.value=t;u.uQuality.value=quality},
    composite(renderer,camera,target,mirror=false){
      const cloudLayer=layers[+mirror]
      u.uLayer.value=cloudLayer.texture
      if(!target.depthTexture)return
      const q=Math.min(2,Math.max(0,Math.round(u.uQuality.value)))
      const scale=Math.min([.39,.652,.793][q],Math.sqrt([218000,1070000,1890000][q]/(target.width*target.height)))
      const w=Math.max(1,Math.ceil(target.width*scale)),h=Math.max(1,Math.ceil(target.height*scale))
      if(cloudLayer.texture.type!==target.texture.type){
        cloudLayer.dispose()
        cloudLayer.texture.type=target.texture.type
      }
      cloudLayer.setSize(w,h)
      u.uDepth.value=target.depthTexture
      u.uClip.value.set(camera.near,camera.far)
      u.uTexel.value.set(1/w,1/h)
      const previous=renderer.getRenderTarget(),clear=renderer.autoClear
      renderer.autoClear=false
      renderer.setRenderTarget(cloudLayer)
      renderer.render(march,camera)
      renderer.setRenderTarget(target)
      renderer.render(resolve,camera)
      renderer.setRenderTarget(previous)
      renderer.autoClear=clear
    }
  }
}
