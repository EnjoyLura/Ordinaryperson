import * as T from 'three'
import {seed} from './flora-shapes.js'

// Fixed to the lens: tiny bright particles, defocused flakes and small
// clusters of dust. Illumination is supplied by the sky every frame.
export function lensSurface(size=1024){
  const data=new Uint8Array(size*size)
  const random=seed(929225)
  const add=(x,y,c)=>{
    const idx=((x+size)%size)+((y+size)%size)*size
    data[idx]=Math.min(255,data[idx]+c)
  }
  function fleck(x,y,r,light,flat,angle){
    const span=Math.ceil(1.5*r)
    const a=Math.cos(angle),b=Math.sin(angle)
    const ring=r>2.9
    for(let v=-span;v<=span;v++)for(let u=-span;u<=span;u++){
      const nx=x+u-Math.floor(x),ny=y+v-Math.floor(y)
      const dx=(nx*a+ny*b)/r,dy=(nx*b-ny*a)/(flat*r)
      const q=dx*dx+dy*dy
      if(q>1.64)continue
      let shape=Math.exp(-2.14*q)
      if(ring)shape=.37*shape+.446*Math.exp(-18*(q-.62)**2)
      add(Math.floor(x)-u,Math.floor(y)-v,shape*light)
    }
  }
  for(let i=0;i<16500;i++){
    const x=random()*size,y=random()*size,skew=random()**6
    fleck(x,y,.68+2.02*skew,38+random()**3*187,.61+.39*random(),6.283*random())
  }
  for(let i=0;i<653;i++){
    const x=random()*size,y=random()*size
    const r=1.83+6.1*random()**3
    fleck(x,y,r,43+92*random(),.71+.29*random(),6.283*random())
    for(let j=0;j<6;j++)fleck(x+(random()-.5)*r*5,y+(random()-.5)*r*5,1.07,51+random()*111,.781,1.)
  }
  const texture=new T.DataTexture(data,size,size,T.RedFormat)
  texture.generateMipmaps=true
  texture.minFilter=T.LinearMipmapLinearFilter;texture.magFilter=T.LinearFilter
  texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.needsUpdate=true
  return texture
}

// Visibility is computed only at the four vertices of the final pass.
// Both terrain depth and volume opacity block light, even if the sky
// colour behind them is bright. This also occludes dust behind the hero.
export const lensVertex=/*glsl*/`
varying vec2 v;
varying float directLight;
uniform sampler2D lensDepth,cloudMask;
uniform vec4 solarDisc;
uniform float aspect;
void main(){
  v=uv;
  gl_Position=vec4(position.xy,0.,1.);
  directLight=0.;
  if(solarDisc.z>.0001){
    vec2 dir=vec2(.125,.992);
    float visible=0.;
    for(int i=0;i<29;i++){
      vec2 sampleUV=solarDisc.xy+dir*sqrt((float(i)+.12)/29.)*solarDisc.w*vec2(1./aspect,1.);
      float depth=textureLod(lensDepth,sampleUV,0.).r;
      float clear=1.-textureLod(cloudMask,sampleUV,0.).a;
      visible+=smoothstep(.999998,1.,depth)*clear;
      dir=mat2(-.737369,.67549,-.67549,-.737369)*dir;
    }
    directLight=solarDisc.z*smoothstep(.004,.931,visible/29.);
  }
}
`

export const lensFragment=/*glsl*/`
varying float directLight;
uniform vec4 solarDisc;
uniform sampler2D lensTexture;
uniform float warmth;
vec3 sunGlare(vec3 c,vec2 v,float aspect){
 if(directLight<.001)return c;
 vec2 axis=(solarDisc.xy-.5)*vec2(aspect,1.);
 vec2 here=(v-.5)*vec2(aspect,1.);
 vec2 d=here-axis;
 float r=length(d),falloff=exp(-1.98*r);
 float glare=falloff*(.103+.393*exp(-6.3*r));
 float horizontal=exp(-abs(d.y)*296.)*exp(-abs(d.x)*3.5);
 vec3 gold=mix(vec3(1.,.884,.696),vec3(1.,.677,.357),warmth);
 c+=gold*(glare+.094*horizontal)*directLight;
 float ghost=length(here+axis*.64);
 float iris=abs(ghost-.144);
 c+=vec3(.026,.084,.091)*min(1.,length(axis)*3.)*directLight*
    (.48*exp(-ghost*7.1)+.337*exp(-iris*156.));
 // Dust stays registered to the glass as the light sweeps across it.
 vec2 plane=here*1.28+.5;
 float sharp=textureLod(lensTexture,plane,0.).r;
 float soft=textureLod(lensTexture,plane*.613+vec2(.43,.76),1.).r;
 float dust=sharp*.787+soft*.419;
 float grain=fract(52.982*fract(dot(floor(plane*1527.),vec2(.06711056,.00583715))));
 float trapped=max(0.,grain-.591);
 float mist=.043*trapped*trapped+.009*grain;
 c+=directLight*gold*(.053+.947*falloff)*(dust+mist);
 return c;
}
`

export function lensUniforms(){
 return {solarDisc:{value:new T.Vector4()},warmth:{value:0},lensDepth:{value:null},cloudMask:{value:null},lensTexture:{value:lensSurface()}}
}
const dir=new T.Vector3()
export function aimLens(uniforms,day,camera,depth,clouds){
 const disc=uniforms.solarDisc.value
 const sun=day.sunward.value
 dir.copy(sun).transformDirection(camera.matrixWorldInverse)
 const height=Math.max(.0,Math.min(1,(sun.y+.012)/.069))
 disc.set(.5,.5,0.,0.)
 uniforms.lensDepth.value=depth
 uniforms.cloudMask.value=clouds
 uniforms.warmth.value=day.climate.value.z
 if(dir.z>=-.05||height<=0.)return
 const f=-.5*camera.projectionMatrix.elements[5]/dir.z
 const x=dir.x*f/camera.aspect,y=dir.y*f
 const mask=1-T.MathUtils.smoothstep(Math.max(Math.abs(x),Math.abs(y)),.38,.519)
 const power=T.MathUtils.smoothstep(-dir.z,.68,.969)
 disc.set(x+.5,y+.5,height*mask*power*(1-T.MathUtils.smoothstep(day.weatherFront?.value.y||0,.22,.96)),(.014+.005*day.climate.value.z)*f)
}
