import {createPipeline} from './pipeline.js'
import {loadWorld} from './load.js'
import {createSky} from './sky.js'
import {createHero} from './hero.js'
import {createCranes} from './cranes.js'
import {groundMaps,landscape} from './landscape.js'
import {createFlora} from './flora.js'
import {createFlight} from './flight.js'
import {createTrail,createShock} from './trail.js'
import {flightRate} from './spirit.js'
import {initUI} from './ui.js'

const canvas=document.querySelector('#sky'),msg=document.querySelector('#load')
async function boot(){
 const assets=loadWorld(q=>msg.textContent='正在铺展山河　'+Math.round(60*q)+'%')
 const {scene,fx,camera,resize,render,prepare}=createPipeline(canvas)
 // Let image decoders start before the first large synchronous batch.
 await new Promise(requestAnimationFrame)
 // Both procedural maps and character meshes are independent of the
 // downloaded world. Build them while the browser fetches and decodes it.
 const hero=createHero(),companion=createHero(true),detail=groundMaps()
 const world=await assets
 msg.textContent='绘制花草与云层　62%'
 await new Promise(requestAnimationFrame)
 const sky=createSky(scene,world)
 scene.add(hero.root,companion.root)
 const land=landscape(scene,world,detail),flora=createFlora(scene,world),cranes=createCranes(scene,world)
 const f=createFlight(world,hero,companion,camera)
 const trail=createTrail(fx),trail2=createTrail(fx,true),shock=createShock(fx)
 const input=initUI(world,f,canvas,resize)
 f.step(0,new Set(),{x:0,y:0})
 // The first planting batch creates the materials needed for compilation.
 // Queue GPU work while the remaining tiles are being placed on the CPU.
 const planting=flora.prepare(0,camera,input.pref.quality,ratio=>{
   msg.textContent='铺展远山与林海　'+Math.round(65+30*ratio)+'%'
 }).then(()=>{msg.textContent='汇聚天光　96%'})
 const shaders=prepare(sky)
 input.prepareMap()
 await Promise.all([planting,shaders])
 await new Promise(requestAnimationFrame)
 let last=performance.now(),initial=true,oldWidth=0,oldHeight=0
 function frame(now){
   let dt=Math.min(.064,Math.max(0,(now-last)*.001))
   last=now
   const q=input.pref.quality
   if(!input.halt||input.preview||canvas.width!==oldWidth||canvas.height!==oldHeight){
     // Preview the atmosphere while keeping the rider and time dial still.
     if(!initial&&(input.preview||f.photo&&!input.halt))f.weather.advance(dt,f.p.y,!f.photo)
     if(!initial&&input.preview)f.timeShift.advance(f,dt,false)
     if(!initial&&(!input.halt||input.preview))input.focus(dt)
     if(input.halt||initial)dt=0
     input.pan.tick(dt)
     f.step(dt,input.keys,input.joy)
     const t=f.clock,speed=Math.min(1,f.speed/(96*(f.film!==null?1:flightRate)))
     land(t,f.p,f.boost,f.v,f)
     flora.update(t,dt,camera,q)
     cranes.update(t,dt,camera)
     sky.update(t,dt,camera,q)
     trail(t,dt,hero.root,camera,f.flight,speed,f.boost,hero.root.visible,f.gold,f)
     trail2(t,dt,companion.root,camera,f.flight,speed,f.boost,companion.root.visible,false,f)
     shock(f.p,hero.root.quaternion,hero.root.visible?f.burst:2,f,camera)
     render(sky,t,f.p,f.photo?0:f.boost,f.photo?0:f.pulse,f)
     if(initial){
       // Resolve still sub-pixel detail before removing the splash.
       for(let i=0;i<(q?5:2);i++)render(sky,t,f.p,0,0,f)
     }
     oldWidth=canvas.width;oldHeight=canvas.height
   }
   flora.preview(input.destination,q)
   input.ui(dt)
   if(initial){
     initial=false;msg.textContent='风起'
     document.getElementById('splash').style.opacity='0'
     setTimeout(()=>document.getElementById('splash').hidden=true,770)
   }
   requestAnimationFrame(frame)
 }
 requestAnimationFrame(frame)
}
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();msg.textContent='图形设备已断开，请刷新重试';const el=document.getElementById('splash');el.hidden=false;el.style.opacity=1})
boot().catch(e=>{console.error(e);msg.textContent='载入失败，请启用 WebGL 2 和硬件加速后重试'})
