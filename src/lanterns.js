import * as T from 'three'
import {site,cx,cz,deck,platform,pavilion} from './crossing.js'

// Use the same six hanging positions for the brass fittings, glow and
// illumination. The glass is centred 0.915 local units below the hook.
export const approach=-23.02
export const rim=4.264
export const hooks=[
 ...[-1,1].flatMap(s=>[-1,1].map(d=>[pavilion+s*rim,platform+5.226,d*rim,1.28])),
 ...[-1,1].map(s=>[approach,deck(approach)+4.57,s*4.089,1.226])
]
const points=hooks.map(([u,h,v,scale])=>{
 const [x,z]=site(u,v)
 return [x,h-.915*scale,z]
})
const positions=points.map(p=>'vec3('+p.map(x=>x.toFixed(4)).join(',')+')').join(',')
const nearBridge=`vec2(${cx.toFixed(2)},${cz.toFixed(2)})`
export const lanternLight=/*glsl*/`
const vec3 coals[6]=vec3[6](${positions});
float lampPower(float t){
  return (1.-smoothstep(-.193,.162,climate.x))*(.946+.031*cos(t*3.1)+.022*sin(t*7.17));
}
vec3 warmStone(vec3 pos,vec3 n,float t){
  float lit=lampPower(t);
  if(lit<.001||distance(pos.xz,${nearBridge})>51.)return vec3(0.);
  float sum=0.;
  for(int i=0;i<6;i++){
    vec3 ray=coals[i]-pos;
    float d=dot(ray,ray);
    float cosine=max(dot(normalize(ray),n),0.);
    sum+=(.26+.74*cosine)*(1.-smoothstep(51.,367.,d))/(3.26+d);
  }
  return vec3(1.,.375,.089)*sum*lit*22.;
}
vec3 lampReflection(vec3 pos,vec3 view,vec3 n,float t){
  float lit=lampPower(t);
  if(lit<.001||distance(pos.xz,${nearBridge})>55.)return vec3(0.);
  vec3 dir=reflect(-view,n);
  float value=.0;
  for(int i=0;i<6;i++){
    vec3 gap=coals[i]-pos;
    float d=dot(gap,gap);
    float k=max(.0,dot(normalize(gap),dir));
    value+=(.014+1.23*pow(k,232.)+4.15*pow(k,1576.))*178./(87.+d);
  }
  value*=1.-smoothstep(36.,54.,distance(pos.xz,${nearBridge}));
  return vec3(1.,.331,.046)*lit*value;
}
`

export function createLanternGlow(scene,u){
 const g=new T.InstancedBufferGeometry()
 const plane=new T.PlaneGeometry(2,2)
 g.setAttribute('position',plane.attributes.position);g.setIndex(plane.index)
 g.setAttribute('wick',new T.InstancedBufferAttribute(new Float32Array(points.flat()),3))
 g.instanceCount=points.length
 const mat=new T.ShaderMaterial({uniforms:{tm:u.tm,climate:u.climate},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
   vertexShader:/*glsl*/`
    attribute vec3 wick;
    varying vec2 coord;
    varying float glow;
    uniform vec4 climate;
    uniform float tm;
    void main(){
      coord=position.xy;
      vec4 p=viewMatrix*vec4(wick,1.);
      float d=length(p.xyz);
      float night=1.-smoothstep(-.186,.139,climate.x);
      glow=night*(.973+.028*sin(1.72*wick.x+tm*5.336))*(1.-smoothstep(170.,520.,d))*smoothstep(.65,2.61,d);
      p.xyz-=normalize(p.xyz)*.518;
      p.xy+=coord*3.23;
      gl_Position=projectionMatrix*p;
    }`,
   fragmentShader:/*glsl*/`
    varying vec2 coord;
    varying float glow;
    void main(){
      float r=length(coord);
      float halo=exp(-6.62*r)+.069*exp(-2.8*r);
      float core=exp(-88.*r*r);
      gl_FragColor=vec4((halo*vec3(.941,.247,.03)+core*vec3(3.62,1.43,.219))*(1.-smoothstep(.62,1.,r)),glow);
    }`})
 const mesh=new T.Mesh(g,mat)
 mesh.frustumCulled=false;mesh.renderOrder=9;mesh.name='桃溪灯火'
 scene.add(mesh)
 return mesh
}
