import {clamp} from './world.js'
import {across,along,bearing,deck,nearby,pavilion,platform} from './crossing.js'

// The bridge has half-metre blocks, a level pavilion and seven lower steps.
// Use the continuous profile for the centre of mass and actual treads for
// the boots. The bank at either end may already be above the paving.
function paving(u,tread){
 if(u<21){
   const x=tread?Math.floor(2*u)*.5+.25:u
   return deck(x)-.0245
 }
 if(u<32.99){
   const n=(u-pavilion-4.54)/.46
   if(tread)return n<-.45?platform-.0115:platform-.151-.183*clamp(Math.round(n),0,6)
   return platform-.0115-.183*clamp(n+.76,0,6.76)
 }
 return 0
}
export function bridgePath(x,z){
 if(!nearby(x,z))return false
 const u=across(x,z),v=Math.abs(along(x,z))
 return u>=-32&&u<=32.99&&v<=(u<21?2.92:2.72)
}

export function footSurface(world){
 // Spatial queries use the renderer's deterministic scatters. Only the
 // small neighbourhood around each walker needs collision information.
 const height=world.height||world.ground
 const cells=new Map()
 function local(x,z){
   const a=Math.floor(x/6),b=Math.floor(z/6),id=a+':'+b
   let group=cells.get(id)
   const version=world.solidRevision||0
   if(group&&group.version===version)return group.items
   if(cells.size>70)cells.clear()
   const items=[]
   const cx=6*a+3,cz=6*b+3
   function add(px,pz,rx,rz,angle,base,top){
     const margin=Math.max(rx,rz)+5.9
     if(Math.abs(px-cx)>margin||Math.abs(pz-cz)>margin)return
     items.push({x:px,z:pz,rx,rz,c:Math.cos(angle),s:Math.sin(angle),base,top})
   }
   world.trunks?.(cx,cz,add)
   world.stones?.(cx,cz,add)
   cells.set(id,{version,items})
   return items
 }
 function ground(x,z,tread=false){
   const h=height(x,z)
   return bridgePath(x,z)?Math.max(h,paving(across(x,z),tread)):h
 }
 function valid(x,z,radius=.27,grade=.72){
   const y=ground(x,z)
   if(y<.215)return false
   if(nearby(x,z)){
     const u=across(x,z),v=Math.abs(along(x,z))
     if(u>-32-radius&&u<32.99+radius){
       const limit=u<21?2.15:2.40
       if(v>limit-radius*.65&&v<3.36+radius)return false
       if(Math.abs(u-pavilion)<4.61+radius&&v>2.13-radius*.65&&v<4.56+radius)return false
       if(u>28&&v>2.2&&v<3.1)return false
     }
   }
   if(!bridgePath(x,z)){
     const dx=height(x+.37,z)-height(x-.37,z)
     const dz=height(x,z+.37)-height(x,z-.37)
     if(dx*dx+dz*dz>(grade*.74)**2)return false
   }
   for(const item of local(x,z)){
     if(y>item.top-.127||y+1.89<item.base)continue
     const a=x-item.x,b=z-item.z
     const u=(a*item.c+b*item.s)/(item.rx+radius)
     const v=(b*item.c-a*item.s)/(item.rz+radius)
     if(u*u+v*v<1)return false
   }
   return true
 }
 function room(x,z,r=.43){
   if(!valid(x,z,r,.615))return false
   if(nearby(x,z)&&Math.abs(across(x,z)-pavilion)<6.4&&Math.abs(along(x,z))<6.8)return false
   const y=ground(x,z)
   for(let i=0;i<4;i++){
     const a=x+(i===0?r:i===2?-r:0),b=z+(i===1?r:i===3?-r:0)
     if(Math.abs(ground(a,b)-y)>.33||ground(a,b)<.24)return false
   }
   return true
 }
 // A deliberate descent can start over a river or a cliff. Search near
 // the projected stopping point first and prefer open slopes over scrub.
 function find(x,z,yaw,max=468,space=.45){
   if(room(x,z,space))return {x,z,y:ground(x,z)}
   let best=null,cost=Infinity
   for(let r=.86;r<=max&&r<cost;r+=Math.max(.89,r*.116)){
     const count=Math.min(68,Math.ceil(7+r*2))
     for(let i=0;i<count;i++){
       const a=(i+(r%1)*.42)*Math.PI*2/count
       const px=x+r*Math.sin(yaw+a),pz=z-r*Math.cos(yaw+a)
       if(!room(px,pz,space))continue
       const tree=world.forest?.(px,pz)||0
       const factor=r*(1+.22*(1-Math.cos(a)))+tree*Math.min(20,2+r*.33)
       if(factor>=cost)continue
       cost=factor;best={x:px,y:ground(px,pz),z:pz}
     }
   }
   return best
 }
 // Try the desired step, then tangent directions. Walking into a tree or
 // railing can still slide along it. Neither gravity nor wave height can
 // force the player across a cliff, into deep water or through masonry.
 function stride(p,dx,dz){
   const len=Math.hypot(dx,dz)
   if(len<1e-8)return true
   const test=(x,z)=>{
     const y=ground(x,z)
     if(Math.abs(y-p.y)>.034+len*.92||!valid(x,z))return false
     p.set(x,y,z)
     return true
   }
   if(test(p.x+dx,p.z+dz))return true
   for(const a of [.51,-.51,.99,-.99,1.34,-1.34]){
     const c=Math.cos(a),s=Math.sin(a)
     if(test(p.x+c*(dx*c-dz*s),p.z+c*(dx*s+dz*c)))return true
   }
   return false
 }
 // Project footfall markers onto the same surface as the terrain pass.
 function contact(x,z,yaw){
   if(bridgePath(x,z)){
     const u=across(x,z)
     const s=Math.sin(yaw),c=Math.cos(yaw)
     const stone=d=>{
       const px=x+s*d,pz=z-c*d
       return paving(across(px,pz),true)>height(px,pz)+.015
     }
     // Where the earth rises over the last step a boot may already
     // stand on soil while its heel still reaches the edge of the stone.
     if((u<21.217||u>29.46)&&(stone(0)||stone(-.069)||stone(.176))){
       // Keep the whole sole on one block, including the overhanging toe.
       const width=u<21.217?.5:.46,origin=u<21.217?0:pavilion+4.31
       const mid=u+.055*Math.sin(yaw-bearing)
       const centre=(Math.floor((mid-origin)/width)+.5)*width+origin
       const shift=clamp(mid,centre-.077,centre+.077)-mid
       x+=Math.cos(bearing)*shift;z+=Math.sin(bearing)*shift
     }
   }
   const y=ground(x,z,true),s=Math.sin(yaw),c=Math.cos(yaw)
   const tread=bridgePath(x,z)&&y>height(x,z)+.02
   const pitch=tread?0:Math.atan2(height(x+.101*s,z-.101*c)-height(x-.101*s,z+.101*c),.202)
   const roll=tread?0:Math.atan2((height(x+.09*c,z+.09*s)-height(x-.09*c,z-.09*s))*Math.cos(pitch),.18)
   return {x,y,z,yaw,pitch:clamp(pitch,-.58,.58),roll:clamp(roll,-.56,.56),stone:tread}
 }
 function stairs(x,z){
   if(!bridgePath(x,z)||ground(x,z)<height(x,z)+.025)return false
   const u=across(x,z)
   return u<22.482||u>28.095
 }
 return {ground,find,room,contact,stride,valid,stairs}
}
