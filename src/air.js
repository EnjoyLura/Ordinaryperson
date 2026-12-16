import {solarUniforms} from './daylight.js'
// Shared by terrain, scattered rocks and every vegetation LOD, including
// the reflected camera. Zero extinction over the first hundred metres.
export const aerial=/*glsl*/`
${solarUniforms}
vec4 airPath(vec3 direction,float range,float altitude){
  float height=max(abs(cameraPosition.y)+altitude-240.,0.);
  float density=exp(-height*.00054);
  float travel=max(.0,range-123.);
  float amount=1.-exp(-pow(travel*.000214,1.61)*(.195+.805*density));
  vec3 color=mix(vec3(.147,.297,.488),vec3(.492,.698,.891),smoothstep(460.,7090.,range));
  float alignment=max(.0,dot(direction,sunward));
  float haze=pow(alignment,4.);
  color*=skyFill;
  color=mix(color,mix(vec3(.256,.171,.296),vec3(.821,.474,.273),haze),.78*climate.z);
  color+=pow(max(.0,dot(direction,uSun)),5.)*vec3(.243,.206,.15)*keyLight;
  amount=1.-pow(1.-amount,1.+climate.z*.406+climate.w*.141);
  if(weatherFront.y>0.){
    vec3 mist=vec3(.443,.556,.667)*skyFill;
    mist+=vec3(.135,.049,.024)*climate.z*haze;
    color=mix(color,mist,weatherFront.y*.81);
    float rain=weatherFront.z,snow=weatherFront.w;
    float veil=(.000071*weatherFront.y+.000266*rain+.000219*snow)*max(0.,range-36.);
    amount=1.-(1.-amount)*exp(-veil);
  }
  return vec4(color,max(amount,smoothstep(6900.,13200.,range)));
}
vec3 atmosphere(vec3 base,vec3 point){
  vec3 ray=point-cameraPosition;
  vec4 fog=airPath(normalize(ray),length(ray),point.y);
  return mix(base,fog.rgb,fog.a);
}
`

// Project into the cloud volume along the sunlight ray. The cache covers
// twelve kilometres and drifts between refreshes at the wind velocity.
export const brokenLight=/*glsl*/`
${solarUniforms}
uniform sampler2D cloudShade;
uniform vec3 cloudOrigin;
float sunVisibility(vec3 p){
 if(cloudOrigin.z<=0.)return 1.;
 vec2 drift=uSun.xz/uSun.y;
 vec2 uv=(p.xz-p.y*drift-cloudOrigin.xy)*cloudOrigin.z+.5;
 float edge=smoothstep(.0,.124,min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y)));
 float shadow=textureLod(cloudShade,uv,0.).r;
 vec2 coord=(p.xz-cloudOrigin.xy)*cloudOrigin.z+.5;
 float relief=textureLod(cloudShade,coord,0.).g*2670.;
 float visible=smoothstep(-46.,8.,p.y-relief+9.);
 float projected=1.-.371*edge*shadow*(1.-smoothstep(756.,1320.,p.y));
 return projected*mix(.139,1.,visible);
}
`
