import {ease,clamp} from './world.js'

// Local bridge space. u follows the paving, v follows the creek downstream.
export const cx=358.5,cz=1766,bearing=.996
const c=Math.cos(bearing),s=Math.sin(bearing)
export const across=(x,z)=>(x-cx)*c+(z-cz)*s
export const along=(x,z)=>(z-cz)*c-(x-cx)*s
export const site=(u,v)=>[cx+c*u-s*v,cz+s*u+c*v]
export const span=15.8,rise=10.7,spring=-.72
export const soffit=u=>spring+rise*Math.sqrt(Math.max(0,1-(u/span)**2))
export const deck=u=>8.35+3.96*Math.cos(Math.PI*clamp(Math.abs(u)/32))
export const pavilion=25.4,platform=deck(21)
export const nearby=(x,z)=>Math.abs(x-cx)+Math.abs(z-cz)<83

export function plantedOut(x,z,pad=0){
 if(!nearby(x,z))return false
 const u=across(x,z),v=Math.abs(along(x,z))
 return Math.abs(u)<35+pad&&v<(u>18?5.6:3.64)+pad
}

// Approach from below and pass through the opening, or skim over the
// balustrade and roof. The two paths only join outside the bridge.
const clearance=k=>soffit(k+.6)-2.78
const lower=(k,y)=>k<13.53&&y<=clearance(k)+1.59
export function crossingFloor(x,z,y,base){
 if(!nearby(x,z))return base
 const u=across(x,z),v=Math.abs(along(x,z)),k=Math.abs(u)
 if(v>20||k>42)return base
 if(lower(k,y))return base
 const ext=Math.max(v-4.35,k-33.35)
 const paving=deck(u)+(k<22?2.52:1.62)
 const tip=Math.hypot(u-pavilion,v)
 const roof=platform+12.3-2.43*ease(.5,4.1,tip)
 const room=Math.max(Math.abs(u-pavilion),v)
 return Math.max(base,paving*(1-ease(0,9.4,ext)),roof*(1-ease(6.5,16.8,room)))
}

export function openingHeight(p){
 if(!nearby(p.x,p.z))return p.y
 const k=Math.abs(across(p.x,p.z)),v=Math.abs(along(p.x,p.z))
 if(v>=14.5||!lower(k,p.y))return p.y
 return Math.min(p.y,clearance(k)+1.61*ease(4.37,14.5,v))
}

// Lock to the lower opening while underneath. A vertical input cannot
// snap the pilot to the deck, and the velocity along the creek is retained.
export function vault(p,v,prev){
 if(!nearby(p.x,p.z))return
 const dist=Math.abs(along(p.x,p.z))
 if(dist>14.5)return
 const u=across(p.x,p.z)
 const before=across(prev.x,prev.z)
 const inside=Math.abs(along(prev.x,prev.z))<=4.37&&prev.y<=clearance(Math.abs(before))+.05
 if(!inside){
   // Let a slightly rising approach follow the vault instead of popping
   // to the upper lane at a single height threshold.
   const top=openingHeight(p)
   if(p.y>top){p.y=top;v.y=Math.min(0,v.y)}
   return
 }
 if(dist>4.37)return
 const h=(Math.max(1.05,Math.min(prev.y,p.y))+2.78-spring)/rise
 const m=Math.max(Math.abs(before),span*Math.sqrt(Math.max(0,1-h*h))-.6)
 const shift=clamp(u,-m,m)-u
 if(shift){
   p.x+=shift*c;p.z+=shift*s
   const inward=v.x*c+v.z*s
   if(inward*shift<0){v.x-=inward*c;v.z-=inward*s}
 }
 const ceil=clearance(Math.abs(u+shift))
 if(p.y>ceil){p.y=ceil;v.y=Math.min(0,v.y)}
}

export function blocksView(x,y,z,grounded=0){
 if(!nearby(x,z))return false
 const u=across(x,z),v=Math.abs(along(x,z))
 if(Math.abs(u-pavilion)<5.66&&v<5.66&&y>platform+3.64&&y<platform+9.7)return true
 if(grounded>.01){
   if(u>21&&u<30&&v<4.63)return y<platform-.143
   return Math.abs(u)<32&&v<3.4&&y>soffit(u)-.37&&y<deck(u)-.119
 }
 return Math.abs(u)<32&&v<3.4&&y>soffit(u)-.37&&y<deck(u)+1.34
}
