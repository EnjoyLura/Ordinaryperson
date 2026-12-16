import {Vector3,Vector4} from 'three'
import {ease} from './world.js'

export const startHour=14+10/60
export const hoursPerSecond=1/75
export const skies=[
  [5.57,'破晓'],[6.42,'朝霞'],[7.45,'清晨'],[12,'正午'],
  [startHour,'晴昼'],[17.63,'落日'],[18.37,'暮色'],[22.5,'星夜']
]
export const wrapHour=t=>((t%24)+24)%24
export function clockFace(t){
  const minutes=Math.round(wrapHour(t)*60)%1440
  return String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0')
}
export const timeName=t=>['子','丑','寅','卯','辰','巳','午','未','申','酉','戌','亥'][Math.floor(wrapHour(t+1)/2)]+'时'
export function nextHour(t){
 // Compare the displayed minute, so a nearby preset isn't skipped.
 const minute=Math.round(wrapHour(t)*60)
 return (skies.find(([h])=>Math.round(h*60)>minute)||skies[0])[0]
}
// Coordinates use x east and -z north. The orbital plane keeps the
// afternoon sun near the baked light direction of the original valley.
export function sunPath(t,v=new Vector3()){
 const a=(wrapHour(t)-12)*Math.PI/12
 return v.set(-Math.sin(a),.792*Math.cos(a),-.6105*Math.cos(a)).normalize()
}
export function createDaylight(){
 const sunward=new Vector3(),moonward=new Vector3(),direct=new Vector3()
 const key=new Vector3(),fill=new Vector3(),local=new Vector3()
 const weatherSurface=new Vector4(),weatherFront=new Vector4(),climate=new Vector4(),meridian=new Vector3()
 const uniforms=Object.fromEntries(Object.entries({sunward,moonward,keyLight:key,skyFill:fill,surfaceLight:local,uSun:direct,climate,meridian,weatherFront,weatherSurface}).map(([name,value])=>[name,{value}]))
 const a=new Vector3(),b=new Vector3()
 let hour=NaN
 function update(t,sky){
   const cover=sky?.cover||0,shade=sky?.shade||0,rain=sky?.rain||0,snow=sky?.snow||0
   weatherSurface.set(sky?.wet||0,sky?.frost||0,sky?.wind||0,sky?.time||0)
   if(t===hour&&cover===weatherFront.x&&shade===weatherFront.y&&rain===weatherFront.z&&snow===weatherFront.w)return
   weatherFront.set(cover,shade,rain,snow)
   hour=t
   sunPath(t,sunward)
   const h=sunward.y
   moonward.copy(sunward).negate()
   // The solar and lunar lobes meet at the horizon where the intensity
   // of the directional term is negligible. Keep shadow frusta bounded.
   // Rotate the vanishing key across the horizon instead of flipping
   // the shadow camera in a single frame as moonlight takes over.
   const exchange=1-ease(-.129,-.053,h),theta=exchange*Math.PI
   const x=sunward.x,z=sunward.z,c=Math.cos(theta),s=Math.sin(theta)
   direct.set(c*x-s*z,0,s*x+c*z)
   direct.y=Math.sqrt(h*h+.0159)
   direct.normalize()
   const daylight=ease(-.23,.346,h)
   const high=ease(.021,.457,h)
   const afterglow=ease(-.267,-.012,h)*(1-ease(.001,.39,h))
   const night=1-ease(-.31,-.054,h)
   climate.set(h,daylight,afterglow,night)
   const az=t*Math.PI/12
   meridian.set(Math.sin(az),Math.cos(az),ease(-.044,.003,h))
   const evening=ease(-.54,.54,-sunward.x)
   key.set(1.18,.473,.235).lerp(a.set(1.077,.833,.581),ease(-.043,.177,h)).lerp(b.set(1.,1.,1.),high)
   key.addScaledVector(a.set(.159,.043,-.037),afterglow*evening)
   key.multiplyScalar(ease(-.109,.097,h)*(.91+.09*high))
   key.addScaledVector(a.set(.095,.186,.341),night)
   key.multiplyScalar(.062+.938*Math.abs(2*exchange-1))
   fill.set(.095,.158,.282).lerp(a.set(.415,.41,.527),ease(-.255,-.045,h))
   fill.lerp(b.set(.863,.744,.736),ease(-.091,.13,h)).lerp(a.set(1.,1.,1.),high)
   fill.addScaledVector(a.set(.058,.033,-.023),afterglow*evening)
   fill.addScaledVector(a.set(-.036,.032,.079),afterglow*(1-evening))
   if(shade){
     // Clouds scatter the key into a cooler skylight. Leave night dark
     // and bring back a brighter diffuse lobe under falling snow.
     key.multiplyScalar((1-.93*shade)*(1-.46*rain))
     fill.multiply(a.set(1-.175*shade-.135*rain,1-.105*shade-.09*rain,1-.044*shade-.046*rain))
     fill.addScaledVector(b.set(.105,.133,.161),snow*daylight)
   }
   local.copy(fill).multiplyScalar(.57).addScaledVector(key,.43)
 }
 update(startHour)
 return {uniforms,update,get hour(){return hour}}
}

export const solarUniforms=/*glsl*/`
#ifndef JIANYOU_SUN
#define JIANYOU_SUN
uniform vec3 uSun,sunward,moonward;
uniform vec3 keyLight,skyFill,surfaceLight,meridian;
uniform vec4 climate,weatherFront,weatherSurface;
#endif
`
