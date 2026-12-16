// End-to-end refresh interval measurements in the shipping Chrome build.
// An animation callback is armed before Shift to include the first dash.
// Frame pacing depends on the display, browser, GPU and background load.
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const url=process.argv.find(x=>/^(https?:|file:)/.test(x))||pathToFileURL('outputs/Jianyou.html').href
const viewport={width:Number(process.env.JIANYOU_WIDTH||3813),height:Number(process.env.JIANYOU_HEIGHT||1850)}
const offline=url.startsWith('file:')
const dir='work/benchmark/'+(offline?'file-':'web-')+Date.now()
mkdirSync(dir,{recursive:true})
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--disable-background-timer-throttling','--disable-renderer-backgrounding','--ignore-gpu-blocklist']})
const issues=[],stats=[]
try{
 const page=await browser.newPage({offline,viewport})
 page.on('console',m=>{
   if(m.type()==='error'||/WebGL:.*INVALID_|lost context|Unexpected/.test(m.text()))issues.push(m.text().slice(0,255))
 })
 page.on('pageerror',e=>issues.push(e.message.slice(0,200)))
 const begin=Date.now()
 await page.goto(url,{timeout:90000})
 await page.locator('#splash').waitFor({state:'hidden',timeout:62000})
 const loadingMs=Date.now()-begin
 const device=await page.evaluate(()=>{
   const e=document.getElementById('sky'),gl=e.getContext('webgl2')
   const detail=gl.getExtension('WEBGL_debug_renderer_info')
   const gpu=gl.getParameter(detail?.UNMASKED_RENDERER_WEBGL??gl.RENDERER)
   return {width:e.width,height:e.height,gpu,version:window.JIANYOU.version}
 })
 console.log('Recording',dir,{loadingMs,viewport,device})
 async function sample(label,duration=2600,dash=false){
   await page.evaluate(([ms,dash])=>new Promise(armed=>{
     const speed=document.getElementById('velocity'),y=document.getElementById('elevation')
     let first,last,record=!dash
     if(dash)window.addEventListener('keydown',()=>{record=true},{once:true})
     window.pacing=new Promise(done=>{
       const frames=[]
       function frame(t){
         if(last===undefined)armed()
         else if(record){
           first??=last
           frames.push([t-last,+speed.textContent,+y.textContent])
           if(t-first>=ms){done(frames);return}
         }
         last=t
         requestAnimationFrame(frame)
       }
       requestAnimationFrame(frame)
     })
   }),[duration,dash])
   if(dash)await page.keyboard.down('Shift')
   const samples=await page.evaluate(()=>window.pacing)
   if(dash)await page.keyboard.up('Shift')
   const n=samples.length,dt=samples.map(a=>a[0]).sort((a,b)=>a-b)
   const percentile=u=>+dt[Math.min(n-1,Math.floor(n*u))].toFixed(1)
   const fps=+(1000*n/dt.reduce((a,b)=>a+b,0)).toFixed(1)
   const peakSpeed=Math.max(...samples.map(a=>a[1]))
   const summary={label,fps,p50:percentile(.5),p95:percentile(.95),p99:percentile(.99),max:percentile(1),peakSpeed}
   console.log(JSON.stringify(summary))
   stats.push({summary,samples})
 }
 async function go(i,entry='go'){
   await page.keyboard.press('m')
   await page.locator('#list [data-index="'+i+'"]').click()
   await page.locator('[data-act="'+entry+'"]').click()
   await page.waitForTimeout(850)
 }
 await sample('overview')
 await page.screenshot({path:dir+'/initial.jpg',quality:98})
 await page.keyboard.press('q')
 await go(1)
 await sample('meadow')
 await sample('flower to lake',4650,true)
 await go(2);await sample('spray',1670,true)
 await go(3);await sample('trees')
 await go(5);await sample('clouds')
 await page.keyboard.press('Escape');await page.locator('#setHours').click()
 await page.locator('[data-moment="2"]').click()
 await page.waitForFunction(()=>document.querySelector('#clock').getAttribute('aria-busy')==='false',null,{timeout:17500})
 await page.locator('#look').click()
 await page.locator('#hours .done').click()
 await sample('sun')
 await page.screenshot({path:dir+'/sun.jpg',quality:98})
 await page.keyboard.press('e')
 await go(1);await sample('paired petals',1580,true)
 await go(2);await sample('paired spray',1690,true)
 await go(5,'skim');await sample('paired cloud passage',5800,true)
 await sample('closing vortex',6000)
 await go(5,'rise')
 await page.keyboard.down('Space')
 await sample('emergence',6560,true)
 await page.keyboard.up('Space')
 for(const [i,label,mode]of [[1,'paired meadow stroll','slow'],[1,'paired meadow walk','walk'],
   [1,'paired meadow run','run'],[6,'bridge run','run'],[4,'snow tracks','walk']]){
   await go(i,'stroll')
   if(mode==='slow')await page.keyboard.press('Control')
   await page.keyboard.down('w')
   await sample(label,2570,mode==='run')
   await page.keyboard.up('w')
 }
 if(process.argv.includes('--weather')){
   const settled=()=>page.waitForFunction(()=>!document.querySelector('#weather.changing'),null,{timeout:23000})
   await go(0)
   await page.keyboard.press('n');await settled()
   await sample('cloud cover')
   await page.keyboard.press('n')
   await sample('rain arriving',5750)
   await settled()
   await go(2)
   await sample('lake rain')
   await sample('rain flight',2850,true)
   await page.keyboard.press('n');await settled()
   await go(1,'stroll')
   await sample('snow meadow')
   await go(3);await sample('snow forest')
   await go(5);await sample('clear above snow')
 }
 const columns=['intervalMs','speed','altitude']
 writeFileSync(dir+'/perf.json',JSON.stringify({viewport,loadingMs,device,columns,stats,issues}))
 assert.deepEqual(issues,[])
}finally{await browser.close()}
