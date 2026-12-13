// End-to-end checks against the actual production bundle, offline or on Pages.
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {mkdirSync} from 'node:fs'
import sharp from 'sharp'

const url=process.argv[2]||pathToFileURL('outputs/Jianyou.html').href
const offline=url.startsWith('file:')
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--ignore-gpu-blocklist']})
const errors=[],dir='work/input-'+(offline?'local':'web')+'/'+Date.now()
console.log('Screenshots',dir)
mkdirSync(dir,{recursive:true})
async function open(touch=false){
 const page=await browser.newPage({offline,viewport:touch?{width:390,height:844}:{width:1440,height:810},
    hasTouch:touch,isMobile:touch,acceptDownloads:true})
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{
   if(m.type()==='error'||/INVALID_|feedback loop|GL_INVALID/i.test(m.text()))errors.push(m.text().slice(0,400))
 })
 page.on('response',r=>{if(r.status()>=400)errors.push(r.url().slice(0,139))})
 await page.goto(url,{timeout:90000})
 await page.locator('#splash').waitFor({state:'hidden',timeout:60000})
 const shot=label=>page.screenshot({path:dir+'/'+label+'.jpg',quality:96})
 const pause=ms=>page.waitForTimeout(ms)
 const key=k=>page.keyboard.press(k)
 const txt=sel=>page.locator(sel).textContent()
 return {page,pause,key,shot,txt}
}
async function mouse(){
 const {page,pause,key,shot,txt}=await open()
 const compass=()=>page.locator('#ticks').evaluate(el=>el.style.transform)
 await page.mouse.move(820,440)
 await key('q')
 await page.waitForFunction(()=>document.pointerLockElement===document.querySelector('#sky'))
 assert.equal(await txt('#styleName'),'遁光')
 const initial=await compass()
 await pause(1150)
 await page.mouse.down({button:'right'})
 await page.mouse.move(574,430,{steps:9});await pause(130)
 await shot('orbit')
 await page.keyboard.down('Shift')
 await pause(184);await shot('pressure')
 await page.waitForFunction(()=>+document.querySelector('#velocity').innerText>131)
 assert.equal(await compass(),initial)
 await page.mouse.up({button:'right'});await pause(945)
 assert.equal(await compass(),initial)
 await shot('forward')
 await page.keyboard.up('Shift')
 await page.waitForFunction(()=>Number(document.querySelector('#velocity').innerText)===0)
 await pause(490)
 await shot('stop')
 await page.mouse.down();await page.mouse.move(634,435,{steps:4});await page.mouse.up()
 await pause(410);assert.notEqual(await compass(),initial)
 await key('p');await key('q');await pause(280)
 assert.equal(await txt('#portrait'),'全景')
 await shot('portrait')
 const [photo]=await Promise.all([page.waitForEvent('download'),key('Enter')])
 const dest=dir+'/portrait.png'
 await photo.saveAs(dest)
 const size=await page.locator('#sky').evaluate(e=>[e.width,e.height])
 const meta=await sharp(dest).metadata()
 assert.deepEqual([meta.width,meta.height],size)
 const stats=await sharp(dest).stats()
 assert(stats.channels[1].stdev>21)
 await key('v');await pause(180);await shot('behind')
 await key('v');await key('q')
 assert.equal(await txt('#portrait'),'人像')
 await key('p');await key('q')
 assert.equal(await txt('#styleName'),'御剑')
 for(const quality of ['极致','流畅','精细']){
   await key('Escape');await page.locator('#quality').click()
   assert((await txt('#quality')).startsWith(quality))
   await key('Escape');await pause(280)
 }
 await key('m')
 await page.locator('#list button').nth(6).click()
 await page.locator('[data-act=go]').click()
 await pause(790)
 await shot('stream')
 assert.equal(await txt('#loc'),'桃溪渡')
 await page.keyboard.down('w')
 await pause(2910);await shot('approach')
 await pause(1050);await shot('under')
 await pause(722);await shot('emerge')
 await page.keyboard.up('w')
 assert(Number(await txt('#elevation'))<6)
 assert(Number(await txt('#velocity'))>=10)
 console.log('Verified creek approach, low flight under the arch and exit on the water.')
 await page.close()
 console.log('Verified course, braking, mouse orbit, face close-up and full-resolution PNG, and three quality levels.')
}
async function mobile(){
 const {page,shot,txt,pause}=await open(true)
 const touch=async sel=>page.locator(sel).tap()
 await touch('#mode')
 assert.equal(await txt('#styleName'),'遁光')
 await pause(800);await shot('mobile')
 await touch('[data-act=menu]');await pause(115)
 assert.match(await txt('#controls'),/双指同向拖动/)
 await shot('mobile-help')
 await touch('#menu [data-act=back]')
 const cdp=await page.context().newCDPSession(page)
 const frame=async()=>sharp(await page.screenshot({type:'png'})).resize(96,180).removeAlpha().raw().toBuffer()
 const mean=(a,b)=>a.reduce((s,x,i)=>s+Math.abs(x-b[i]),0)/a.length
 const two=(type,x)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:x?[{x,y:296,id:1},{x:x+19,y:412,id:2}]:[]})
 const reference=await frame()
 const heading=()=>page.locator('#ticks').evaluate(el=>el.style.transform)
 const direction=await heading()
 await two('touchStart',246)
 for(let x=234;x>=54;x-=15)await two('touchMove',x)
 await two('touchEnd',0);await pause(252)
 assert.equal(await heading(),direction)
 assert(mean(await frame(),reference)>12)
 await shot('mobile-orbit')
 await touch('[data-act=photo]');await touch('#portrait')
 await pause(385);await shot('mobile-face')
 const prior=await frame()
 const pinch=(type,r)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:r?[{x:194-r,y:320,id:1},{x:194+r,y:320,id:2}]:[]})
 await pinch('touchStart',68)
 for(let d=71;d<=137;d+=6)await pinch('touchMove',d)
 await pinch('touchEnd',0)
 await pause(220)
 const after=await frame()
 assert(mean(after,prior)>8,'Pinch should change the frozen field of view')
 await shot('mobile-zoom')
 for(const width of [390,360,320]){
   await page.setViewportSize({width,height:760})
   const good=await page.locator('#photo button').evaluateAll(list=>list.every(el=>{
     const rect=el.getBoundingClientRect()
     return rect.x>=0&&rect.right<=innerWidth&&rect.top>0&&rect.bottom<=innerHeight
   }))
   assert(good,'Photo controls should fit at '+width)
 }
 await touch('#photo [data-act=back]')
 await page.setViewportSize({width:846,height:390});await pause(500);await shot('mobile-horizontal')
 console.log('Verified narrow touch layouts, dual drag, pinch zoom and portrait mode, including rotation.')
}
try{await mouse();await mobile();assert.deepEqual(errors,[])}
finally{
 await browser.close()
 if(errors.length)console.error(errors.slice(0,3))
}
