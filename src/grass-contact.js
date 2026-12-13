import {DataTexture,DataUtils,HalfFloatType,LinearFilter,RepeatWrapping,RGBAFormat,Vector4} from 'three'
import {ease} from './world.js'

// A metre of meadow is eight cells. Address the texture in world space:
// the footprint stays where the grass grew as the camera and riders move.
// Only the small set of bent cells is simulated. No texture uploads in flight
// once the last stems have settled.
const n=192,scale=8,width=n/scale,limit=width*.5-.25
const wrap=i=>i-n*Math.floor(i/n)
const half=DataUtils.toHalfFloat
const source=()=>({x:0,z:0,s:0,c:0,r:0,force:0,drive:0})
const sources=()=>Array.from({length:6},source)
export function meadowContact(){
 const data=new Uint16Array(4*n*n)
 const texture=new DataTexture(data,n,n,RGBAFormat,HalfFloatType)
 texture.wrapS=texture.wrapT=RepeatWrapping
 texture.minFilter=texture.magFilter=LinearFilter
 texture.needsUpdate=true
 const area=new Vector4(0,0,1/width,0)
 const cells=new Array(n*n),live=[],pool=[]
 let old=sources(),now=sources(),last=-1,journey=-1,dirty=false
 function gather(rider,i){
   const g=rider?.gait,a=now[i]
   a.force=now[i+1].force=now[i+2].force=0
   if(!g?.weight||g.feet.every(f=>f.stone))return
   const load=g.weight*(1-ease(.051,.535,Math.abs(rider.p.y-g.y)))
   if(!load)return
   // The shins part the grass continuously, the boots add local pressure.
   // Softening contact throughout the swing avoids a switch at heel strike.
   a.s=Math.sin(g.yaw);a.c=-Math.cos(g.yaw)
   a.drive=.34*g.walk+.16*g.run
   a.x=g.x+.39*a.drive*a.s;a.z=g.z+.39*a.drive*a.c
   a.r=.61+.18*g.walk+.16*g.run
   a.force=load*(.43+.23*g.walk+.16*g.run)
   for(let j=0;j<2;j++){
     const b=now[i+j+1],foot=g.feet[j]
     if(foot.stone)continue
     b.s=Math.sin(foot.yaw);b.c=-Math.cos(foot.yaw)
     b.x=foot.x+.063*b.s;b.z=foot.z+.063*b.c
     b.r=.403+.053*g.walk
     b.force=load*.71*(1-ease(.014,.202,foot.lift))
     b.drive=a.drive*.66
   }
 }
 function press(a,b,u){
   if(!b.force&&!a.force)return
   const pressure=a.force+(b.force-a.force)*u
   if(!b.force)b=a
   else if(!a.force||Math.abs(a.x-b.x)+Math.abs(a.z-b.z)>3)a=b
   const x=a.x+(b.x-a.x)*u,z=a.z+(b.z-a.z)*u
   const radius=b.r
   for(let j=Math.floor((z-radius)*scale);j<=(z+radius)*scale;j++){
     const dz=(j+.5)/scale-z
     for(let i=Math.floor((x-radius)*scale);i<=(x+radius)*scale;i++){
       const dx=(i+.5)/scale-x,d2=dx*dx+dz*dz
       const q=d2/(radius*radius)
       if(q>=1)continue
       const k=wrap(i)+wrap(j)*n
       let cell=cells[k]
       if(!cell){
         cell=pool.pop()||{}
         cell.k=k;cell.x=(i+.5)/scale;cell.z=(j+.5)/scale
         cell.u=cell.v=cell.h=cell.tip=cell.vx=cell.vz=cell.vh=0
         cell.tx=cell.tz=cell.load=cell.drive=0
         live.push(cell);cells[k]=cell
       }
       // Blend simultaneous contacts rather than snapping to the nearest
       // boot. Across the path, retain lateral motion as the walker passes.
       const w=pressure*(1-q)**2*(1+1.17*q)
       const along=(b.s*dx+b.c*dz)*b.drive*1.63
       const r=.84/Math.sqrt(.031+d2)
       cell.tx+=w*((dx-b.s*along)*r+b.s*b.drive)
       cell.tz+=w*((dz-b.c*along)*r+b.c*b.drive)
       cell.load+=w
       cell.drive=Math.max(cell.drive,b.drive)
     }
   }
 }
 function relax(dt,write){
   const follow=1-Math.exp(-dt*11)
   for(let i=live.length-1;i>=0;i--){
     const a=live[i],k=a.k*4
     // Exact critically damped spring at a constant load. A released stem
     // keeps its velocity, then returns more slowly than it bent.
     const weight=Math.min(1,a.load)
     const rate=weight>a.h?11.4+6.2*a.drive:4.48
     const drag=Math.exp(-dt*rate)
     const norm=Math.max(1,a.load),tx=a.tx/norm,tz=a.tz/norm
     const x=a.u-tx,z=a.v-tz,h=a.h-weight
     const vx=a.vx+rate*x,vz=a.vz+rate*z,vh=a.vh+rate*h
     a.u=tx+(x+dt*vx)*drag;a.v=tz+(z+dt*vz)*drag
     a.h=weight+(h+dt*vh)*drag
     a.vx=(a.vx-rate*dt*vx)*drag;a.vz=(a.vz-rate*dt*vz)*drag
     a.vh=(a.vh-rate*dt*vh)*drag
     a.tip+=(a.h-a.tip)*follow
     a.tx=a.tz=a.load=a.drive=0
     if((weight===0&&a.tip<.0008&&a.h<.0008)||
        Math.abs(a.x-area.x)>limit||Math.abs(a.z-area.y)>limit){
       cells[a.k]=null
       live[i]=live[live.length-1];live.pop();pool.push(a)
       data.fill(0,k,k+4);dirty=true
     }else if(write){
       const u=half(a.u),v=half(a.v),h=half(a.h),tip=half(a.tip)
       if(data[k]!==u||data[k+1]!==v||data[k+2]!==h||data[k+3]!==tip){
         data[k]=u;data[k+1]=v;data[k+2]=h;data[k+3]=tip
         dirty=true
       }
     }
   }
 }
 function update(t,state){
   if(journey!==state?.transit||t<last||t-last>.5){
     for(const a of live){cells[a.k]=null;pool.push(a)}
     live.length=0;data.fill(0);area.w=0
     for(const a of old)a.force=0
     journey=state?.transit;last=t;dirty=true
   }
   const dt=t-last
   if(dt<=0)return
   last=t
   if(!live.length&&!state?.gait?.weight&&!state?.escort?.gait?.weight)return
   gather(state,0);gather(state?.escort?.active?state.escort:null,3)
   if(state?.gait?.weight){area.x=state.gait.x;area.y=state.gait.z}
   const steps=Math.max(1,Math.ceil(dt*90-1e-7))
   for(let j=1;j<=steps;j++){
     for(let i=0;i<now.length;i++)press(old[i],now[i],(j-.5)/steps)
     relax(dt/steps,j===steps)
   }
   const swap=old;old=now;now=swap
   area.w=live.length?limit:0
   if(live.length&&dirty){texture.needsUpdate=true;dirty=false}
 }
 return {update,uniforms:{meadowBend:{value:texture},meadowArea:{value:area}},dispose:()=>texture.dispose()}
}
