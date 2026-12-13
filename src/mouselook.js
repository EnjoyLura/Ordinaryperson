// Browsers only grant pointer lock during a user gesture. Try when the
// player first takes control, retain drag as a fallback and respect Esc.
export function mouseLook(canvas,pref,available,refresh,onLockChange=()=>{}){
 let pending=false,manual=false,resume=false,observed=false
 const locked=()=>document.pointerLockElement===canvas
 const fine=()=>matchMedia('(pointer:fine)').matches
 function failed(){
   // A rejected lock may be a browser permission or rate limit. Leave
   // keyboard flight alone until the player clicks or explicitly retries.
   manual=true
   pending=false
   resume=false
   refresh()
 }
 function acquire(direct=false){
   if(direct)manual=false
   if(!direct&&(!pref.autoLock||manual))return
   if(!available()||!fine()||!canvas.requestPointerLock||locked()||pending)return
   pending=true
   try{
     canvas.requestPointerLock()?.then(()=>{pending=false},failed)
   }catch{failed()}
 }
 function release(){
   if(!locked())return
   observed=false
   // A programmatic release suppresses the duplicate change event below.
   // Discard the old relative-mode drag before absolute coordinates resume.
   onLockChange(false)
   document.exitPointerLock()
 }
 function suspend(){
   resume=resume||locked()||pending
   release()
 }
 function restore(){
   if(!available())return
   if(resume)acquire(true)
   resume=false
 }
 function toggle(){
   if(locked()){manual=true;resume=false;release()}
   else acquire(true)
 }
 document.addEventListener('pointerlockchange',()=>{
   // Changes are queued. A grant and a release may both be delivered
   // after the browser has already cleared pointerLockElement.
   const live=locked()
   if(live===observed){refresh();return}
   observed=live
   onLockChange(live)
   if(live){
     pending=false
     manual=false
     if(!available())suspend()
   }else{
     manual=true;resume=false
   }
   refresh()
 })
 document.addEventListener('pointerlockerror',failed)
 return {
   locked,toggle,suspend,restore,
   key:()=>acquire(),
   click(){if(pref.autoLock)acquire(true)},
   preference(){manual=false;resume=pref.autoLock},
   get hint(){
     if(locked())return '鼠标转向　Esc 释放'
     return pref.autoLock&&canvas.requestPointerLock?'点击锁定鼠标':'左键拖动转向'
   }
 }
}

// A pointer packet is displacement, not angular velocity. Integrate all
// the packets, then advance the view on the render clock. In particular
// do not replay a queued right-button orbit as steering on button-up.
export function cameraInput(f){
 let pendingX=0,pendingY=0,kind='',last=0,lastX=0,lastY=0
 const clear=()=>{pendingX=pendingY=last=lastX=lastY=0;kind=''}
 function move(x,y,side=false){
   if(!Number.isFinite(x+y)||(!x&&!y))return
   const tag=f.photo?'photo':side?'orbit':'aim'
   if(kind!==tag){pendingX=pendingY=0;kind=tag}
   pendingX+=x;pendingY+=y
   // Avoid seconds of residual motion if the driver coalesces a burst
   // of fast input while the GPU is busy. Preserve the direction.
   const backlog=Math.hypot(pendingX,pendingY)
   if(backlog>1.04){pendingX*=1.04/backlog;pendingY*=1.04/backlog}
 }
 function locked(x,y,time,width,height){
   if(!Number.isFinite(x+y)||(!x&&!y))return
   const length=Math.hypot(x,y)
   const gap=time-last
   const prev=gap<40?Math.hypot(lastX,lastY):0
   // Some mouse drivers send a single position warp to the centre of
   // the monitor when the lock engages or crosses a desktop boundary.
   // Filter a discontinuity, while retaining a fast continuous swipe.
   const outlier=length>Math.max(183,prev*5+67)&&
       (!last||gap>93||length>317||Math.abs(x)>width*.29||Math.abs(y)>height*.31)
   if(outlier||length>Math.max(812,width*.9))return
   lastX=x;lastY=y;last=time
   move(x*(f.watch?.0048:.0026),-y*(f.watch?.0039:.0021),f.watch)
 }
 function tick(dt){
   if(dt<=0||!kind)return
   if((kind==='photo')!==!!f.photo||f.film!==null){clear();return}
   const dist=Math.hypot(pendingX,pendingY)
   if(dist<.000007){pendingX=pendingY=0;return}
   const budget=Math.min(.233,dt*(kind==='orbit'?8.25:7.16))
   const part=Math.min(1-Math.exp(-dt*37),budget/dist)
   const x=pendingX*part,y=pendingY*part
   pendingX-=x;pendingY-=y
   if(kind==='orbit')f.swivel(x,y)
   else f.aim(x,y)
 }
 return {move,locked,tick,clear}
}
