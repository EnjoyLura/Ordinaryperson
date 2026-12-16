import * as THREE from 'three'
import {pageSize,plotPool} from './plot-pool.js'
import {visibleRows} from './visibility.js'
import {contact,contactUniforms} from './shadows.js'
import {aerial,brokenLight} from './air.js'
import {pressureWave,plantWind} from './aerodynamics.js'
import {canopy} from './flora-shadow.js'
import {createForest} from './forest.js'
import {pasture} from './meadow.js'
import {wildflowers,bladeRanges} from './wildflowers.js'
import { seed } from './flora-shapes.js'

// All color ramps below are specified in display space. Atlas alpha is
// premultiplied before downsampling to preserve the colors of thin foliage.
const vert = /*glsl*/`
${aerial}
${brokenLight}
${pressureWave}
${contact}
uniform float uTime, uField, uBlades;
uniform sampler2D treeCover,relief;
${plantWind}
uniform highp sampler2D fieldPoints;
attribute vec2 page;
varying vec2 vUv;
varying vec3 vColor;
varying vec4 vFx;
varying float vDist;
varying vec3 vAtmosphere;
void main(){
  int index=gl_InstanceID % ${pageSize};
  if(index>=int(page.y)){gl_Position=vec4(2.,2.,2.,1.);return;}
  int at=2*(int(page.x)*${pageSize}+index),width=textureSize(fieldPoints,0).x;
  ivec2 slot=ivec2(at%width,at/width);
  vec4 root=texelFetch(fieldPoints,slot,0),variant=texelFetch(fieldPoints,slot+ivec2(1,0),0);
  vec3 origin = root.xyz;
  vec3 toward = cameraPosition - origin;
  float dist = length(toward);
  vec2 away = normalize(toward.xz + vec2(0.0002,0.0003));
  vec3 right = vec3(away.y, 0., -away.x);
  vec3 up = vec3(0.,1.,0.);
  float slope = clamp(toward.y / max(dist,.01),0.,1.);
  float phase = variant.x*6.2831853;
  vec2 sc=vec2(sin(phase),cos(phase));
  float spec = variant.z;
  float size = root.w;
  float sun = variant.y*sqrt(sunVisibility(root.xyz));

  float wind = sin(dot(origin.xz,vec2(.39,.28)) - uTime*1.97)
    * .62 + .31*sin(origin.z*.76 + uTime*3.4 + phase*.53);
  vUv=uv;
  vFx=vec4(spec,1.,0.,0.);
  vec3 p;
  vColor=vec3(1.);
  #ifdef HERBS
    float density = variant.w;
    float bloom = (spec==0. || spec==3.) ? 0. : 1.;
    float distant = step(2.5,spec);
    float bed = step(4.5,spec);
    float fade = mix(mix(33.,42.,bloom),mix(103.,202.,bloom),distant);
    fade = mix(fade,350.,bed)*uField;
    float start = mix(0., mix(14.,19.,bloom),distant);
    start = mix(start,108.,bed)*uField;
    float enter = smoothstep(start-.002,start*1.85,dist);
    float visibility = enter * (1.-smoothstep(.52*fade,fade,dist));
    if(uBlades>.1&&distant<.5){
      float begin=uBlades*mix(.66,.44,bloom)*(.78+.34*variant.x);
      visibility*=mix(.06+.07*sc.y,1.,smoothstep(.44*begin,1.3*begin,dist));
    }
    // Even the most favourable view can only reduce this visibility.
    if(visibility<.092){gl_Position=vec4(2.,2.,2.,1.);return;}
    // Near/middle grass is geometric. Reserve silhouette cutouts for
    // grazing angles where they add density between real blades.
    float forwardH=textureLod(relief,(origin.xz+3.5*away+4610.)/9216.,0.).r;
    float tangent=(forwardH-origin.y)/3.5;
    float face=clamp((toward.y-length(toward.xz)*tangent)*inversesqrt(1.+tangent*tangent)/max(.01,dist),0.,1.);
    float aerialView=smoothstep(.068,.373,max(.82*slope,face));
    float cutoff=mix(1.,1.-smoothstep(16.+6.*sc.x,49.+7.*sc.y,dist),aerialView);
    float drift=3.7*sc.x+2.2*sc.y;
    float incline=smoothstep(.043,.231,max(.77*slope,face)+density*.08);
    float tufts=1.-smoothstep(31.+drift,81.+drift*2.,dist)*incline;
    float edgeTufts=tufts*(1.-smoothstep(.23,.611,max(slope,face)))*mix(.54,1.,distant);
    visibility*=mix(edgeTufts,cutoff,bloom);
    if(visibility<.092){gl_Position=vec4(2.,2.,2.,1.);return;}
    float thick = mix(1.,1.27,distant);
    float above=smoothstep(.34,.85,slope);
    float a = mix(slope*slope*1.21,1.57079,above);
    if(bloom<.5)visibility*=1.-.125*above;
    vec3 lift = vec3(-away.x*sin(a),cos(a),-away.y*sin(a));
    float w=size*mix(1.,.84,bloom)*mix(1.,1.85,distant)*(1.+.12*above);
    float h=size*(.91+.22*sc.y);
    if (spec==0. || spec==3.) {
      w=size*mix(1.43,1.115,above)*thick;
      h=size*mix(.72,1.06,above)*thick;
    }
    float ground = h*mix(.29+.22*slope,.144,above*(1.-bloom));
    if(bloom<.5){
      float settle=smoothstep(8.,41.,dist)*(.62+.38*incline);
      ground-=h*settle*(.136+.065*sc.x)*(1.-.87*above);
      w*=1.+.24*settle;
    }
    float skew=.18*sc.y*slope+above*atan(sc.x*away.y-sc.y*away.x,dot(sc,away));
    vec2 leafCard=mat2(cos(skew),sin(skew),-sin(skew),cos(skew))*position.xy;
    // Far aerial flowers turn into a tightly packed bed of blossoms.
    if (bed>.5) {
      lift = normalize(cross(normalize(toward),right));
      h=size*mix(.37,.97,slope)*(.9+.29*sc.x);
      w=size*(1.09+.18*sc.y);
      ground=.38+variant.x*.174;
    }
    if (variant.x>.5) vUv.x=1.-uv.x;
    if(bed>.5&&sc.y<.0)vUv.y=1.-uv.y;
    p=origin + right*w*leafCard.x + up*ground + lift*h*leafCard.y;
    float terrain=texture2D(relief,(p.xz+4610.)/9216.).r;
    p.y+=clamp(terrain-origin.y,-.7,.7)*mix(.63,1.,above);
    p.y+=above*.023;
    wind+=weatherSurface.z*(.84+.97*wind);
    p.x += h*uv.y*uv.y*(.21*wind+.18*sc.x)*(1.-bed);
    p.z += h*uv.y*uv.y*(.06*wind+.09*sc.y)*(1.-bed);
    vFx.x = 4. + (spec==0. || spec==3. ? 0.: (bed>.5?3.:(density<.28?2.:1.)));
    vFx.y = visibility;
    vFx.z = density;
    vFx.w = above;
    vColor = mix(vec3(.83,.9,1.),vec3(1.14,1.06,.86),variant.x)*
      mix(vec3(.39,.62,.85),vec3(1.06,1.03,1.04),sun);
    if (dist<65.) {
      vec3 gust=partGrass(origin,6);
      vec3 wave=surge(origin);
      vec4 touch=stemContact(origin.xz);
      float moved=max(gust.z,wave.z);
      p.xz+=(gust.xy*1.15+wave.xy*.91)*h*uv.y;
      p.y-=moved*h*.623*uv.y;
      float press=mix(touch.z,touch.w,.54*bloom);
      p.xz+=touch.xy*h*uv.y*(.39+.56*uv.y);
      p.y-=press*(.19+.32*press)*h*uv.y;
      vColor*=1.-moved*.27-press*.13;
      vec3 riderDelta=origin-uWake[0].xyz;
      vec2 occluded=riderDelta.xz-riderDelta.y*uSun.xz/uSun.y;
      vColor*=1.-.38*exp(-dot(occluded,occluded)/1.73-abs(riderDelta.y)*.38);
    }
    float canopyShade=texture2D(treeCover,(origin.xz+4610.)/9216.).r;
    vColor*=mix(vec3(1.),vec3(.49,.62,.79),max(canopyShade*.7,1.-contactShadow(p,.00013)));
    vColor*=.875+.086*sc.y+.14*uv.y+.036*wind;
    if(weatherSurface.y>0.){
      float ambient=.58+.32*dot(vColor,vec3(.24,.54,.22));
      vColor=mix(vColor,ambient*vec3(.85,.914,.99),weatherSurface.y*.86);
    }
  #endif
  vec4 mv=viewMatrix*vec4(p,1.);
  vDist=max(0.,-mv.z);
  vec4 fog=airPath(-normalize(toward),dist,p.y);
  vAtmosphere=fog.rgb*fog.a;
  vColor*=pow(surfaceLight,vec3(.45455))*sqrt(1.-fog.a);
  gl_Position=projectionMatrix*mv;
}
`

const frag = /*glsl*/`
uniform vec4 weatherSurface;
varying vec3 vAtmosphere;
uniform sampler2D uAtlas;
varying vec2 vUv;
varying vec3 vColor;
varying vec4 vFx;
varying float vDist;
vec4 pigment(float cell){
  vec2 ij = vec2(mod(cell,4.),1.-floor(cell*.25));
  return texture2D(uAtlas,(ij+vUv*.97+.015)*vec2(.25,.5),-.32);
}
void main(){
    vec3 outColor;
      vec4 tex=pigment(vFx.x);
      if(vFx.w>.002){
        vec4 top=pigment(vFx.x-4.);
        if(vFx.x>4.5&&vFx.x<6.9)top=mix(top,pigment(3.),smoothstep(21.,48.,vDist));
        tex=mix(tex,top,vFx.w);
      }
      vec3 rgb=tex.rgb / max(.001,tex.a);
      #ifdef HERBS
        float cutoff = mix(.25,.095,smoothstep(6.,40.,vDist));
        float carpet=step(4.9,vFx.x)*vFx.w*smoothstep(17.,48.,vDist);
        if(vFx.x<4.5){
          vec2 edges=abs(vUv-.5);
          float tip=min(1.,2.75*vUv.y);
          float taper=1.-smoothstep(.18,.50,edges.x)*(.8-.31*tip);
          tex.a*=mix(1.,taper*(.29+.71*tip),smoothstep(5.,23.,vDist)*(1.-vFx.w));
          rgb=rgb*mix(vec3(1.),vec3(.906,.881,1.12),vFx.w)+vFx.w*vec3(.184,.182,.093);
        }
        if (tex.a*vFx.y<cutoff+.108-.078*carpet) discard;
        if(vFx.x>4.5) {
          float flower = smoothstep(-.03,.083,rgb.b-rgb.g);
          float h=vFx.z;
          vec3 hue= h<.28 ? vec3(.81,.59,1.04) :
             (h<.59 ? vec3(1.19,.46,.63) : (h<.75 ? vec3(1.12,1.13,1.) : vec3(1.18,.76,.2)));
          rgb*=mix(vec3(1.),hue,flower);
          if(carpet>.01){
            float edge=smoothstep(.02,.5,tex.a*vFx.y);
            vec3 meadow=mix(vec3(.408,.529,.246),hue,.213);
            float cloud=smoothstep(30.,103.,vDist);
            rgb=mix(rgb,mix(meadow,rgb,.377+.46*edge-.21*cloud),carpet);
          }
        }
      #endif
      if(weatherSurface.y>0.){
        float dust=mix(.31+.69*smoothstep(.113,.76,vUv.y),.85,vFx.w);
        float green=smoothstep(-.094,.16,rgb.g-rgb.b);
        rgb=mix(rgb,vec3(.815,.929,1.)*(.70+.37*rgb.g),weatherSurface.y*dust*(.47+.46*green));
      }
      outColor=rgb*vColor*(1.-weatherSurface.x*.054);
    gl_FragColor=vec4(pow(max(vec3(.0),outColor),vec3(2.2))+vAtmosphere,1.);
  #include <colorspace_fragment>
}
`

function batch(scene,material,count){
  const model=new THREE.PlaneGeometry()
  const g=new THREE.InstancedBufferGeometry()
  g.setIndex(model.getIndex())
  for (const name in model.attributes) g.setAttribute(name,model.attributes[name])
  const maxPlots=ground.reduce((n,[width,,radius])=>n+(2*Math.ceil(radius*Math.max(...fieldRanges)/width)+3)**2,0)
  const pool=plotPool(count,maxPlots)
  material.uniforms.fieldPoints={value:pool.texture}
  const buffer=new THREE.InstancedInterleavedBuffer(new Float32Array(pool.pages*2),2,pageSize)
  buffer.setUsage(THREE.StreamDrawUsage)
  g.setAttribute('page',new THREE.InterleavedBufferAttribute(buffer,2,0))
  g.instanceCount=0
  const mesh=new THREE.Mesh(g,material)
  mesh.name='草甸'
  mesh.frustumCulled=false
  scene.add(mesh)
  const visibility=visibleRows(scene,mesh,buffer)
  return {
    capacity:count*8,
    publish:pool.publish,
    reset:visibility.reset,
    dispose(){pool.dispose();visibility.dispose();scene.remove(mesh);g.dispose()}
  }
}

const fieldRanges=[.69,.94,1.11]
const ground=[ // tile width, samples per side, radius, shader type
  [12,30,33,0], [12,25,42,1], [24,14,103,3], [24,18,202,4], [48,19,350,5]
]

function tufts(world,level,i,j,staging){
  const [width,k,,type]=ground[level]
  const r=seed(Math.imul(i,0xc312f8d1)^Math.imul(j,0x9b23cc03)^Math.imul(type,998201))
  let used=0
  let low=Infinity,high=-Infinity,largest=0
  const grass=type===0 || type===3
  const spread=[.76,.75,0,1.14,1.31,3.68][type]
  const baseChance= type===1?.029 : type===4?.009 : 0
  for(let n=0;n<k*k;n++){
    const x=(i+((n%k)+r())/k)*width, z=(j+((n/k|0)+r())/k)*width
    const h=world.height(x,z)
    if (h<.27+r()*.53 || h>725) continue
    const amount=world.flower(x,z,h)
    if(!grass && r()>amount*.97+baseChance) continue
    const tree=world.forest(x,z,h)
    if(r()<tree*.69 || world.slope(x,z)>(type>=3?.52:.72)) continue
    const local=.85+.10*Math.sin(x*.41+z*.648)+.06*Math.cos(z*.143-x*.6)
    const size = spread * (.66+r()*.86)*local*(h<2.1?.31+.69*Math.min(1,h/1.72):1)
    const light=world.shade(x,z)*(1-.48*tree)
    const hue=grass?amount:r()<(type>=4?.091:.146)?r():world.flowerHue(x,z)+.146*(type>=4?1:.62)*(r()-.5)+.057*Math.cos(.18*x+.394*z+Math.sin(z*.119)*1.76)
    low=Math.min(low,h);high=Math.max(high,h);largest=Math.max(largest,size)
    staging[used++]=x;staging[used++]=h;staging[used++]=z;staging[used++]=size
    staging[used++]=r();staging[used++]=light;staging[used++]=type;staging[used++]=hue
  }
  // Bound the tilted quad, the local terrain correction and the combined
  // effects of both slipstreams, foot contact and the launch wave. The far
  // bed starts beyond 65 m, where those displacements are inactive.
  const pad=1.5+largest*(type===5?1.55:6.8)
  const box=new THREE.Box3(new THREE.Vector3(i*width-pad,low-pad,j*width-pad),
    new THREE.Vector3((i+1)*width+pad,high+pad,(j+1)*width+pad))
  return {i,j,box,plants:staging.slice(0,used),points:null,live:false}
}

export function createFlora(scene,world){
  const cover=canopy(world)
  const wind=scene.userData.wind
  const atlas=new THREE.Texture(world.assets['flora.webp'])
  atlas.anisotropy=4
  atlas.premultiplyAlpha=true
  atlas.needsUpdate=true
  const uniforms={
    ...contactUniforms(scene).uniforms,...scene.userData.weather,
    uTime:{value:0},uAtlas:{value:atlas},uField:{value:1},uBlades:{value:0},
    treeCover:{value:cover.texture},relief:{value:scene.userData.relief},...wind.plants
  }
  const forest=createForest(scene,world,cover)
  const blossoms=wildflowers(scene,world,uniforms)
  const slopeGrass=pasture(scene,world,uniforms)
  const material=new THREE.ShaderMaterial({
    uniforms,defines:{HERBS:1},vertexShader:vert,fragmentShader:frag,
    side:THREE.DoubleSide
  })
  const fields=batch(scene,material,250000)
  const staging=new Float32Array(8*Math.max(...ground.map(([,side])=>side*side)))
  const plots=ground.map(()=>new Map())
  let lastX=1e8,lastZ=1e8,lastY=1e8,lastQ=-1
  // The map pauses the world. Spend a small part of each paused frame
  // seeding the highlighted destination without evicting the current view
  // or touching its GPU pages. Only one speculative set is kept at a time.
  let pending=null
  function* populatePreview([,x,z,h],quality,tiles){
    const y=h<0?world.ground(x,z)-h:h
    let used=0
    for(let level=0;level<ground.length;level++){
      const [size,,radius]=ground[level]
      const bound=radius*fieldRanges[quality]+size*.8+28
      const steps=Math.ceil(bound/size)
      const cx=Math.floor(x/size),cz=Math.floor(z/size)
      for(let i=cx-steps;i<=cx+steps;i++)for(let j=cz-steps;j<=cz+steps;j++){
        const key=i*100000+j
        if(plots[level].has(key))continue
        const wx=(i+.5)*size,wz=(j+.5)*size
        if((wx-x)**2+(wz-z)**2+(world.height(wx,wz)-y)**2>bound**2)continue
        const plot=tufts(world,level,i,j,staging)
        used+=plot.plants.length
        if(used>fields.capacity)return
        tiles[level].set(key,plot)
        yield
      }
    }
  }
  function preview(point,quality){
    if(!point){pending=null;return}
    if(point!==pending?.point||quality!==pending.quality){
      const tiles=ground.map(()=>new Map())
      pending={point,quality,tiles,batch:populatePreview(point,quality,tiles)}
    }
    const start=performance.now()
    while(pending.batch&&performance.now()-start<4){
      if(pending.batch.next().done)pending.batch=null
    }
  }
  function meadow(x,y,z){
    let used=0
    const rows=fields.reset()
    for(let level=0;level<ground.length;level++){
      const [size,,radius]=ground[level]
      const range=radius*uniforms.uField.value
      const steps=Math.ceil(range/size)+1
      const plotsHere=plots[level]
      const cx=Math.floor(x/size),cz=Math.floor(z/size)
      const bound=range+size*.8+10
      for(let i=cx-steps;i<=cx+steps;i++) for(let j=cz-steps;j<=cz+steps;j++){
        const wx=(i+.5)*size,wz=(j+.5)*size
        if((wx-x)**2+(wz-z)**2+(world.height(wx,wz)-y)**2>bound**2)continue
        const key=i*100000+j
        let plot=plotsHere.get(key)
        if(!plot) {
          plot=pending?.tiles[level].get(key)??tufts(world,level,i,j,staging)
          plotsHere.set(key,plot)
        }
        if(used+plot.plants.length>fields.capacity)break
        if(plot.plants.length)rows.push(plot)
        used+=plot.plants.length
      }
      for(const [k,p] of plotsHere) {
        if(Math.abs(cx-p.i)>steps+1 || Math.abs(cz-p.j)>steps+1) plotsHere.delete(k)
      }
    }
    fields.publish(rows)
  }
  function update(t,dt,camera,quality=2){
    uniforms.uTime.value=t
    forest.update(t,camera,quality)
    blossoms.update(camera,quality)
    uniforms.uBlades.value=bladeRanges[quality]
    uniforms.uField.value=fieldRanges[quality]
    slopeGrass.update(camera,quality)
    const {x,y,z}=camera.position
    if((x-lastX)**2+(z-lastZ)**2+(y-lastY)**2>64 || quality!==lastQ){
      meadow(x,y,z)
      lastX=x;lastY=y;lastZ=z;lastQ=quality
    }
  }
  function dispose(){
    pending=null
    forest.dispose()
    blossoms.dispose()
    slopeGrass.dispose()
    fields.dispose()
    wind.dispose()
    material.dispose()
    atlas.dispose()
    plots.forEach(set=>set.clear())
  }
  return {update,dispose,preview,prepare:forest.prepare.bind(forest)}
}
