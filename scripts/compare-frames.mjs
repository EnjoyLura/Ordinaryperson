// Compare two self-contained builds in one browser, with identical input,
// frame deltas and graphics options. Run separately from timing benchmarks:
// draining the vegetation queue and reading pixels both perturb frame time.
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {accessSync} from 'node:fs'
import assert from 'node:assert/strict'

const [before,after='outputs/Jianyou.html']=process.argv.slice(2)
assert(before,'Usage: node scripts/compare-frames.mjs old.html [new.html]')
for(const file of [before,after])accessSync(file)
const viewport={width:Number(process.env.JIANYOU_WIDTH||1280),height:Number(process.env.JIANYOU_HEIGHT||720)}
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--ignore-gpu-blocklist','--disable-renderer-backgrounding']})
async function capture(file,quality){
 const page=await browser.newPage({offline:true,viewport})
 try{
   const issues=[]
   page.on('pageerror',e=>issues.push(e.message))
   page.on('console',m=>{if(m.type()==='error'||/WebGL:.*INVALID_|lost context/.test(m.text()))issues.push(m.text().slice(0,220))})
   await page.addInitScript(q=>{
     localStorage.setItem('jianyou-sky-1',JSON.stringify({quality:q,autoLock:false,music:false,muted:true}))
     const raf=requestAnimationFrame,queue=[]
     let time=0
     // Let real animation frames drive loading, compilation and warm-up.
     // Take control only when the game has rendered the opening frame.
     window.requestAnimationFrame=fn=>{
       if(document.getElementById('splash')?.style.opacity==='0')return queue.push(fn)
       // Anchor the first simulated delta on an integer millisecond:
       // fractional browser timestamps can round differently across runs.
       return raf(t=>{time=Math.round(t);fn(time)})
     }
     window.stepFrame=()=>{
       if(!queue.length)throw Error('The game did not request the next frame')
       time+=16
       // A fixed clock inside the callback completes the same area of
       // streamed forest regardless of machine load and shader link time.
       performance.now=()=>time
       try{for(const fn of queue.splice(0))fn(time)}finally{delete performance.now}
     }
   },quality)
   await page.goto(pathToFileURL(file).href,{timeout:90000})
   await page.locator('#splash').waitFor({state:'hidden',timeout:85000})
   const result=await page.evaluate(async()=>{
     const canvas=document.querySelector('#sky'),gl=canvas.getContext('webgl2')
     const {width,height}=canvas,rgba=new Uint8Array(width*height*4)
     const digests={}
     const step=n=>{for(let i=0;i<n;i++)window.stepFrame()}
     const snap=async(name,n=10)=>{
       step(n)
       gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,rgba)
       if(gl.isContextLost()||gl.getError()!==gl.NO_ERROR)throw Error('WebGL failure at '+name)
       const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',rgba))
       digests[name]=Array.from(hash,n=>n.toString(16).padStart(2,'0')).join('')
     }
     const key=(code,down)=>dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code}))
     const press=code=>{key(code,true);key(code,false)}
     const go=(id,action='go')=>{
       press('KeyM')
       document.querySelector('#list [data-index="'+id+'"]').click()
       step(2)
       document.querySelector('[data-act="'+action+'"]').click()
     }
     await snap('valley')
     go(1);await snap('meadow')
     press('KeyE');press('KeyQ');await snap('change',18)
     key('ShiftLeft',true);await snap('burst',6);await snap('petals',19)
     key('ShiftLeft',false)
     go(2);key('ShiftLeft',true);await snap('spray',18)
     key('ShiftLeft',false)
     go(3);await snap('forest')
     go(5,'skim');key('ShiftLeft',true);await snap('clouds',62)
     key('ShiftLeft',false)
     go(6,'stroll');key('KeyW',true);await snap('bridge',23)
     key('ShiftLeft',true);await snap('run',22)
     key('ShiftLeft',false);key('KeyW',false)
     go(4,'stroll');press('ControlLeft');key('KeyW',true);await snap('snow',35)
     key('KeyW',false)
     go(0);press('KeyG');await snap('evening',28)
     return {version:window.JIANYOU.version,width,height,digests}
   })
   assert.deepEqual(issues,[])
   assert.equal(new Set(Object.values(result.digests)).size,Object.keys(result.digests).length,'Repeated or blank frames')
   return result
 }finally{await page.close()}
}
try{
 for(const q of [0,1,2]){
   const a=await capture(before,q),b=await capture(after,q)
   const mismatch=Object.keys(a.digests).filter(k=>a.digests[k]!==b.digests[k])
   console.log(a.version,'→',b.version,'quality',q,b.width+'×'+b.height,Object.keys(b.digests).length,'frames, mismatched:',mismatch)
   assert.equal(b.width,a.width);assert.equal(b.height,a.height)
   if(mismatch.length)process.exitCode=1
 }
}finally{await browser.close()}
