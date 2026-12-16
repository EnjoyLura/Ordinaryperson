// Play the delivered game, download a local recording and decode its frames.
// No access to the flight state or the renderer is required.
import assert from 'node:assert/strict'
import {mkdirSync,statSync,readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright-core'

const url=process.argv.find(x=>/^(file:|https?:)/.test(x))||pathToFileURL('outputs/Jianyou.html').href
const offline=url.startsWith('file:')
const dir='work/weather/'+(offline?'file-':'web-')+Date.now()
mkdirSync(dir,{recursive:true})
const errors=[]
console.log('Checks',dir)
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--ignore-gpu-blocklist',
 '--disable-background-timer-throttling','--disable-renderer-backgrounding']})
async function open(touch=false){
 const page=await browser.newPage({offline,acceptDownloads:true,hasTouch:touch,isMobile:touch,
   viewport:touch?{width:390,height:844}:{width:1920,height:1080}})
 page.setDefaultTimeout(15000)
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{
   if(m.type()==='error'||/GL_INVALID|lost context|feedback loop/.test(m.text()))errors.push(m.text().slice(0,600))
 })
 page.on('response',r=>{if(r.status()>=400)errors.push(r.url().slice(0,240))})
 await page.goto(url,{timeout:90000})
 await page.locator('#splash').waitFor({state:'hidden',timeout:90000})
 const click=sel=>touch?page.locator(sel).tap():page.locator(sel).click()
 const key=k=>page.keyboard.press(k)
 const txt=sel=>page.locator(sel).textContent()
 const shot=name=>page.screenshot({path:dir+'/'+name+'.jpg',quality:94})
 const sleep=ms=>page.waitForTimeout(ms)
 const settle=()=>page.waitForFunction(()=>!document.querySelector('#clock.changing,#weather.changing'),null,{timeout:22000})
 async function checkPlacement(selectors){
   const clipped=await page.evaluate(selectors=>{
     const bad=[],boxes=[]
     for(const sel of selectors){
       const r=document.querySelector(sel).getBoundingClientRect()
       if(r.width<1||r.left<-.1||r.top<-.1||r.right>innerWidth+.1||r.bottom>innerHeight+.1)bad.push(sel)
       for(const [name,a]of boxes){
         if(r.left<a.right-1&&a.left<r.right-1&&r.top<a.bottom-1&&a.top<r.bottom-1)bad.push(name+' × '+sel)
       }
       boxes.push([sel,r])
     }
     return bad
   },selectors)
   assert.deepEqual(clipped,[])
 }
 async function clip(trigger,label){
   const waiting=page.waitForEvent('download',{timeout:22000})
   await trigger()
   const download=await waiting
   const filename=download.suggestedFilename()
   assert.match(filename,/^剑游-\d{8}-\d{6}\.(mp4|webm)$/)
   const path=dir+'/'+label+'.'+filename.split('.').at(-1)
   await download.saveAs(path)
   assert(statSync(path).size>8192)
   const result=await page.evaluate(async()=>{
     const v=document.createElement('video')
     v.muted=true;v.playsInline=true
     v.src=document.querySelector('#downloadClip').href
     const c=document.createElement('canvas')
     c.width=80;c.height=45
     const ctx=c.getContext('2d',{willReadFrequently:true})
     const read=()=>{
       ctx.drawImage(v,0,0,80,45)
       const pixels=ctx.getImageData(0,0,80,45).data
       let lit=0
       for(let i=1;i<pixels.length;i+=4)if(pixels[i]>8)lit++
       return lit
     }
     await v.play()
     const first=read()
     if(Number.isFinite(v.duration)){
       const seek=new Promise(resolve=>v.onseeked=resolve)
       v.currentTime=v.duration*.71
       await seek
     }
     const last=read()
     v.pause()
     return {width:v.videoWidth,height:v.videoHeight,duration:v.duration,first,last,
       sound:typeof v.webkitAudioDecodedByteCount==='number'?v.webkitAudioDecodedByteCount:null}
   })
   console.log(label,filename,statSync(path).size,result)
   assert(result.first>370&&result.last>370)
   if(result.sound!==null)assert(result.sound>0)
   assert(result.duration>1.06)
   assert(!await page.locator('#recordTimer').isVisible())
   assert.equal(await page.locator('#record').getAttribute('aria-pressed'),'false')
   return {...result,path}
 }
 return {page,key,click,txt,shot,sleep,settle,clip,checkPlacement}
}
async function desktop(){
 const {page,key,click,txt,shot,sleep,settle,clip,checkPlacement}=await open()
 await click('[data-act=menu]');await click('#setHours');await click('#flow');await click('#hours .done')
 assert.equal(await txt('#weatherName'),'晴天')
 const start=await txt('#hour')
 await key('n');await key('n')
 assert.equal(await txt('#weatherName'),'山雨')
 assert(await page.locator('#weather.changing').count())
 await key('y')
 assert(!await page.locator('#panel').isVisible())
 await key('F9')
 await page.locator('#recordTimer').waitFor()
 await sleep(1290)
 assert.notEqual(await txt('#hour'),start)
 assert.notEqual(await txt('#hour'),'17:38')
 await checkPlacement(['#clock','#weather','#record','#recordTimer'])
 await shot('recording')
 await key('g')
 await key('Escape')
 await page.locator('#recordTimer.paused').waitFor()
 assert(await page.locator('#captureQuality').isDisabled())
 const at=await txt('#recordTimer b')
 await sleep(1150)
 assert.equal(at,await txt('#recordTimer b'))
 await shot('held')
 await key('Escape')
 await page.waitForFunction(()=>!document.querySelector('#recordTimer').classList.contains('paused'))
 await page.setViewportSize({width:1320,height:820})
 await key('h')
 await settle()
 assert.equal(await txt('#hour'),'18:22')
 assert(!(await page.locator('#hud').isVisible()))
 await shot('evening')
 await key('h')
 await sleep(780)
 const video=await clip(()=>key('F9'),'desktop')
 assert.equal(video.width,1920);assert.equal(video.height,1080)
 await shot('saved')
 await key('Escape')
 assert(await page.locator('#lastClip').isVisible())
 const repeat=page.waitForEvent('download')
 await click('#downloadClip')
 const retry=await repeat
 assert(readFileSync(await retry.path()).equals(readFileSync(video.path)))
 assert(await page.locator('#captureQuality').isEnabled())
 await click('#captureQuality')
 assert.match(await txt('#captureQuality'),/4K/)
 await shot('menu')
 await click('#setHours')
 await click('[data-weather="3"]')
 await click('[data-moment="7"]')
 await sleep(2300)
 await shot('preview')
 assert.equal(await page.locator('[data-weather="3"]').getAttribute('aria-pressed'),'true')
 await settle()
 assert.equal(await txt('#dial'),'22:30')
 await click('#hours .done')
 await key('g')
 await page.waitForFunction(()=>document.querySelector('#hour').textContent.startsWith('00:'))
 await settle()
 assert.equal(await txt('#hour'),'05:34')
 await shot('dawn')
 await page.reload({timeout:90000})
 await page.locator('#splash').waitFor({state:'hidden',timeout:90000})
 assert.equal(await txt('#weatherName'),'飞雪')
 assert.equal(await txt('#hour'),'05:34')
 assert.equal(await page.locator('#weatherIcon').innerHTML(),await page.locator('[data-weather="3"] i').innerHTML())
 const uhd=process.argv.includes('--uhd')
 if(uhd){
   await page.setViewportSize({width:3840,height:2160})
   await page.waitForFunction(()=>document.getElementById('sky').width===3840)
 }
 await key('t');await click('#filmRecord')
 await page.locator('#recordTimer').waitFor()
 await key('n');await key('g')
 await sleep(uhd?4350:2270)
 await shot('tour')
 const tour=await clip(()=>click('#recordTimer'),'tour')
 if(uhd){assert.equal(tour.width,3840);assert.equal(tour.height,2160)}
 await page.close()
}
async function mobile(){
 const {page,click,txt,shot,sleep,settle,clip,checkPlacement}=await open(true)
 await click('#weather')
 assert.equal(await txt('#weatherName'),'多云')
 await click('#record')
 await page.locator('#recordTimer').waitFor()
 for(const [width,height]of [[390,844],[320,620],[852,393],[667,375]]){
   await page.setViewportSize({width,height});await sleep(350)
   await shot('touch-'+width)
   await checkPlacement(['#clock','#weather','#record','#recordTimer'])
 }
 await click('#clock')
 await click('#weather')
 assert(!await page.locator('#panel').isVisible())
 assert.equal(await txt('#weatherName'),'山雨')
 assert.equal(await page.locator('#clock').getAttribute('aria-busy'),'true')
 await shot('touch-preview')
 await settle()
 assert.match(await txt('#hour'),/^17:3[89]$/)
 await shot('touch-wet')
 const result=await clip(()=>click('#record'),'touch')
 assert(result.height>result.width)
 await page.setViewportSize({width:320,height:620})
 await checkPlacement(['#clipNote'])
 assert(await page.locator('#clipNote').evaluate(note=>note.offsetHeight<41))
 const retry=page.waitForEvent('download')
 await click('#clipNote a')
 const saved=await retry
 assert(readFileSync(await saved.path()).equals(readFileSync(result.path)))
 await click('[data-act=menu]');await click('#setHours')
 assert(!await page.locator('#rainbow').isVisible())
 await click('[data-weather="0"]')
 await settle()
 await page.locator('#rainbow').waitFor()
 await checkPlacement(['#look','#rainbow','.hourSeal','#scrub'])
 await shot('touch-rainbow')
 await click('#rainbow')
 await sleep(1230)
 assert(!await page.locator('#hours').isVisible())
 await shot('touch-facing')
 await page.close()
}
try{
 if(!process.argv.includes('--touch'))await desktop()
 if(!process.argv.includes('--desktop'))await mobile()
 assert.deepEqual(errors,[])
 console.log('Verified transitions, clock wrap, recording, playback, settings and touch controls.')
}finally{
 if(errors.length)console.error(errors.slice(0,3))
 await browser.close()
}
