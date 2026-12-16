import {Vector4,Vector3,MathUtils} from 'three'

// Dynamic range adaptation for a climb through the cloud roof. The crest
// catches the key light before the whole image adapts. A short gather
// through the actual cloud mask lays shafts along gaps in its silhouette.
export const sunbreak=/*glsl*/`
uniform vec4 emergence;
uniform vec3 lightFan;
uniform sampler2D cloudMask;
vec3 breakLight(vec3 color,vec2 uv,float aspect,float depth){
  float shade=emergence.x,energy=emergence.y,core=emergence.z;
  if(shade>.001){
    vec3 inner=vec3(.735,.825,.93)*color;
    inner*=.77+.23*smoothstep(.34,2.,dot(color,vec3(.27,.61,.12)));
    color=mix(color,inner,shade*(1.-energy));
  }
  if(energy<.001)return color;
  vec2 to=lightFan.xy-uv;
  vec2 ray=to*vec2(aspect,1.);
  float radius=length(ray);
  float direction=atan(ray.y,ray.x);
  float hot=lightFan.z;
  vec3 gold=mix(vec3(1.,.661,.297),vec3(1.,.416,.109),warmth);
  vec3 shine=mix(vec3(1.,.89,.665),gold,.24+.58*warmth);
  float thin=.0,open=.0;
  for(int i=0;i<13;i++){
    float s=(float(i)+.42)/13.;
    vec2 p=uv+to*(s*.591);
    float humidity=textureLod(cloudMask,clamp(p,.0,1.),0.).a;
    float w=1.-s*.53;
    thin+=humidity*(1.-humidity)*w;
    open+=(1.-humidity)*w;
  }
  float light=open*.102;
  float beams=.37+.63*light;
  float angle=direction+.019*sin(direction*13.+emergence.w*1.2);
  float needles=pow(max(0.,.5+.5*cos(angle*19.+1.63*cos(angle*7.))),6.);
  needles+=.43*pow(max(.0,sin(angle*57.+cos(angle*13.))),11.);
  float flare=exp(-2.27*radius)*(.48+.52*hot);
  float bloom=exp(-7.91*radius)*(.33+.67*hot);
  float local=textureLod(cloudMask,uv,0.).a;
  float rim=local*(1.-local)*(.43+.57*light)+thin*.059;
  float exposure=energy*.36+core*.22;
  float edge=length((uv-.5)*vec2(aspect,1.));
  float streak=exp(-abs(ray.y)*141.)*exp(-abs(ray.x)*2.2);
  float scene=smoothstep(.232,.398,depth);
  float lens=.061+.94*scene;
  float arc=exp(-68.*abs(radius-.286-emergence.w*1.13));
  float shafts=flare*(.037+.437*needles)*beams+bloom*.71+rim*.68;
  light*=lens;
  vec3 warm=vec3(1.09,.714,.337);
  vec3 luma=vec3(.26,.65,.09);
  // The same sunlight can expose blue sky or light the upper cloud
  // cumuliform edges. Compress highlights before adding a narrow core,
  // so the figure and the shadows on the cloud side remain readable.
  vec3 lit=color*(1.+exposure*(.183+.43*light+.443*flare)*warm);
  vec3 beam=(gold*(shafts+.261*hot*streak)+shine*(.048+.151*rim))*energy;
  lit+=beam*lens+gold*core*(.063+.017*edge+.064*light+.052*arc)*lens;
  float level=dot(lit,luma);
  vec3 compressed=lit/(1.+max(0.,level-.427)*.687);
  color=mix(color,compressed,min(1.,energy*1.63));
  color+=core*shine*(bloom*.39+.071*flare+.056*rim)*lens;
  return color;
}
`
const direction=new Vector3()
export function breakUniforms(){
 return {emergence:{value:new Vector4()},lightFan:{value:new Vector3()}}
}
export function setBreak(u,state,day,camera){
 const air=state?.cloud,params=u.emergence.value
 if(!air||state.film!=null){params.set(0,0,0,0);return}
 const sun=day.sunward.value
 const daylight=MathUtils.smoothstep(sun.y,-.007,.096)
 const strength=Math.min(1,daylight*1.45)*(1-MathUtils.smoothstep(day.weatherFront?.value.y||0,.54,.99))
 params.set(air.inside*(.63+.37*daylight),air.light*strength,air.edge*strength,air.age)
 if(params.y<.001)return
 direction.copy(sun).transformDirection(camera.matrixWorldInverse)
 const distance=.5*camera.projectionMatrix.elements[5]/Math.max(.3,-direction.z)
 let x=direction.x*distance/camera.aspect,y=direction.y*distance
 const max=Math.max(1,Math.abs(x)/.78,Math.abs(y)/.749)
 x/=max;y/=max
 const forward=MathUtils.smoothstep(-direction.z,-.12,.97)
 u.lightFan.value.set(.5+x,.5+y*forward+.764*(1-forward),forward)
}
