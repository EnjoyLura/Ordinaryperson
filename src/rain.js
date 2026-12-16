import * as T from 'three'
import {cx,cz,bearing,pavilion,platform,span,rise,spring} from './crossing.js'

// The same open arch, deck and pavilion shelter people, rain and the creek.
export const shelter=/*glsl*/`
float exposedToSky(vec3 p){
  vec2 offset=p.xz-vec2(${cx},${cz});
  if(dot(offset,offset)>1200.)return 1.;
  vec2 across=vec2(${Math.cos(bearing)},${Math.sin(bearing)});
  float u=dot(offset,across),v=abs(dot(offset,vec2(-across.y,across.x)));
  float arch=${spring}+${rise}*sqrt(max(0.,1.-u*u/${span*span}));
  float shade=(1.-smoothstep(3.04,3.52,v))*(1.-smoothstep(arch,arch+.19,p.y));
  float roof=1.-smoothstep(4.13,4.73,max(abs(u-${pavilion}),v));
  return 1.-max(shade,roof*(1.-smoothstep(${platform+6.79},${platform+7.13},p.y)));
}`

// Water normals and ballistic droplets use the same world-space impacts.
// A new strike in a patch gets a new offset and energy. Time and position
// never depend on the camera, so passing back over the lake is continuous.
export const strikes=/*glsl*/`
${shelter}
vec3 scramble(vec3 p){
  p=fract(p*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yzx+33.33);
  return fract((p.xxy+p.yzz)*p.zyx);
}
vec4 impactSite(vec2 tile,float t){
  vec3 seed=scramble(vec3(tile,6.27));
  float phase=t*(.81+.64*seed.y)+seed.x;
  vec3 hit=scramble(vec3(tile,floor(phase)+.731));
  return vec4(tile+.5+(hit.xy-.5)*.61,fract(phase),hit.z);
}
`
export const rippleImpact=/*glsl*/`
${strikes}
vec3 rainRing(vec2 p,float time){
  vec4 strike=impactSite(floor(p),time);
  vec2 gap=p-strike.xy;
  float age=strike.z,energy=strike.w;
  float r=length(gap);
  float radius=(.048+.146*energy)*age*(1.47-.47*age);
  float fade=smoothstep(.0,.052,age)*(1.-smoothstep(.073,.95,age))*(.13+.87*energy);
  // Opposing slopes refract different parts of the reflected scene.
  float x=(r-radius)*(67.-26.*age);
  float slope=x*exp(-x*x)*2.18-(x+1.81)*exp(-(x+1.81)*(x+1.81))*.89;
  vec2 dir=gap/max(.012,r);
  float spark=max(0.,slope*dot(dir,vec2(.358,-.85)));
  return vec3(dir*slope,spark)*fade;
}`

const beads=/*glsl*/`
${strikes}
uniform float tick,viewportHeight,intensity;
uniform sampler2D heights;
varying float brightness;
varying vec2 uvBead;
void main(){
  int cell=gl_InstanceID/3;
  vec2 tile=floor(cameraPosition.xz*1.63)+vec2(float(cell%60),float(cell/60))-30.;
  vec4 hit=impactSite(tile,tick*1.42);
  float piece=float(gl_InstanceID%3);
  float age=hit.z*(3.06+.73*piece);
  vec2 center=hit.xy/1.63;
  if(age>=1.||hit.w<.23||textureLod(heights,(center+4610.)/9216.,0.).r>-.06){
    gl_Position=vec4(2.,2.,2.,1.);return;
  }
  float a=hit.w*79.82+2.094*piece;
  vec2 spread=vec2(cos(a),sin(a))*(.015+.042*piece)*age;
  vec3 site=vec3(center.x,.0,center.y);
  float open=exposedToSky(site);
  site.xz+=spread+vec2(.017,.008)*age;
  site.y+=.002+4.*age*(1.-age)*(.039+.115*hit.w)*(1.-.218*piece);
  vec4 eye=viewMatrix*vec4(site,1.);
  if(eye.z>=-.1){gl_Position=vec4(2.,2.,2.,1.);return;}
  float pixel=-2.*eye.z/(viewportHeight*projectionMatrix[1][1]);
  float size=.004+.005*hit.w;
  float radius=max(size,pixel*.97);
  eye.xy+=position.xy*vec2(radius,radius+.008*abs(2.*age-1.));
  gl_Position=projectionMatrix*eye;
  uvBead=position.xy;
  brightness=intensity*open*hit.w*(1.-age*age)*min(1.,size/radius)*(1.-smoothstep(8.,17.,-eye.z));
}
`
export function lakeSpray(fx){
 const quad=new T.PlaneGeometry(2,2)
 const geometry=new T.InstancedBufferGeometry()
 geometry.setAttribute('position',quad.attributes.position);geometry.setIndex(quad.index)
 geometry.instanceCount=60*60*3
 const uniforms={intensity:{value:0},heights:{value:null},tick:{value:0},tint:{value:new T.Vector3()},viewportHeight:{value:1}}
 const mesh=new T.Mesh(geometry,new T.ShaderMaterial({
   uniforms,vertexShader:beads,depthWrite:false,transparent:true,
   fragmentShader:/*glsl*/`
   varying float brightness;
   varying vec2 uvBead;
   uniform vec3 tint;
   void main(){
     float r=dot(uvBead,uvBead);
     gl_FragColor=vec4(tint,brightness*(1.-smoothstep(.03,1.,r)));
   }`
 }))
 mesh.name='雨落清川';mesh.frustumCulled=false;mesh.visible=false;mesh.renderOrder=259
 fx.add(mesh)
 return (weather,altitude,height,day,heights)=>{
   mesh.visible=!!heights&&weather?.rain>.001&&altitude<20
   if(!mesh.visible)return
   uniforms.heights.value=heights;uniforms.tick.value=weather.time
   uniforms.intensity.value=weather.rain*Math.min(1,(20-altitude)*.25)
   uniforms.viewportHeight.value=height
   uniforms.tint.value.copy(day.skyFill.value).multiplyScalar(.84).addScaledVector(day.keyLight.value,.33)
 }
}