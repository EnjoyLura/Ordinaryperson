// Browser-level contract for the shipped bundle. Use only visible controls
// and real inputs so the same checks can run against an uploaded release.
import {chromium} from 'playwright-core'
import {mkdirSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import sharp from 'sharp'

const url=process.argv[2]||pathToFileURL('outputs/Jianyou.html').href
const offline=url.startsWith('file:')
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--ignore-gpu-blocklist']})
const dir='work/daybreak/'+(offline?'local-':'web-')+Date.now()
const errors=[]
mkdirSync(dir,{recursive:true})
console.log('Screenshots',dir)

const settled=page=>page.waitForFunction(()=>document.querySelector('#clock').getAttribute('aria-busy')==='false',null,{timeout:17500})

async function open(mobile=false){
 const page=await browser.newPage({offline,viewport:mobile?{width:390,height:844}:{width:1520,height:855},isMobile:mobile,hasTouch:mobile})
 page.on('console',m=>{if(m.type()==='error'||/INVALID_|feedback loop|GL_INVALID/i.test(m.text()))errors.push(m.text().slice(0,550))})
 page.on('pageerror',e=>errors.push(e.message))
 page.on('response',r=>{if(r.status()>=400)errors.push(r.url().slice(0,164))})
 page.setDefaultTimeout(8000)
 await page.goto(url,{timeout:90000})
 await page.locator('#splash').waitFor({state:'hidden',timeout:60000})
 const pause=ms=>page.waitForTimeout(ms)
 const key=k=>page.keyboard.press(k)
 const txt=sel=>page.locator(sel).textContent()
 const tap=sel=>mobile?page.locator(sel).tap():page.locator(sel).click()
 const shot=async(label,wait=155)=>{
   await pause(wait)
   return page.screenshot({path:dir+'/'+label+'.jpg',quality:95})
 }
 const lock=required=>page.waitForFunction(want=>(document.pointerLockElement===document.getElementById('sky'))===want,required,{timeout:2900})
 const go=async(i,name)=>{
   await key('m')
   await lock(false)
   await tap('#list [data-index="'+i+'"]')
   await tap('[data-act=go]')
   await page.locator('#arrival').waitFor()
   assert.equal(await txt('#zoneName'),name)
   assert.equal(await txt('#loc'),name)
 }
 const clip=async sel=>page.locator(sel).evaluateAll(list=>list.every(e=>{
   const box=e.getBoundingClientRect()
   return box.x>=0&&box.right<=innerWidth&&box.y>=0&&box.bottom<=innerHeight
 }))
 return {page,pause,key,txt,tap,shot,lock,go,clip}
}

async function desktop(){
 const {page,pause,key,txt,tap,shot,lock,go,clip}=await open()
 const angle=()=>page.locator('#ticks').evaluate(t=>t.style.transform)
 const active=k=>page.locator(k).getAttribute('aria-pressed')
 const heading=await angle()
 assert.equal(await txt('#mana'),'100')
 await shot('start')
 await page.mouse.click(685,382);await lock(true)
 await page.mouse.move(816,362,{steps:9});await pause(650)
 assert.notEqual(heading,await angle())
 const changed=await angle()
 await page.mouse.down({button:'right'})
 await page.mouse.move(549,380,{steps:8});await pause(420)
 await shot('mouse-orbit')
 await page.mouse.up({button:'right'})
 await pause(480)
 const degrees=s=>parseFloat(s.match(/-?[0-9.]+/)[0])
 assert(Math.abs(degrees(await angle())-degrees(changed))<2)
 await go(5,'天外天');await lock(true);await shot('cloud-entry',420)
 console.log('Verified default click lock, unlocked map navigation, relock and independent orbit.')
 await key('y');await lock(false)
 assert(await clip('#hours button'))
 assert.equal(await active('#flow'),'true')
 const luminance=async buffer=>{
   const s=await sharp(buffer).extract({left:0,top:0,width:1520,height:440}).stats()
   return s.channels[1].mean
 }
 let light,dark
 for(let i=0;i<8;i++){
   const sel='[data-moment="'+i+'"]'
   await tap(sel)
   assert.equal(await active(sel),'true')
   await settled(page)
   await tap('#look')
   const b=await shot('sky-'+i,1290)
   if(i===3)light=await luminance(b)
   if(i===7)dark=await luminance(b)
 }
 assert(light>dark+57)
 await tap('#rate');assert.match(await txt('#rate'),/10/)
 await tap('#flow')
 assert.equal(await active('#flow'),'false')
 const bar=page.locator('#scrub')
 const b=await bar.boundingBox()
 await page.mouse.move(b.x+b.width*.7,b.y+11)
 await page.mouse.down()
 await page.mouse.move(b.x+b.width*.33,b.y+11,{steps:12});await page.mouse.up()
 assert.match(await txt('#dial'),/^0[78]:/)
 await bar.press('ArrowRight')
 await tap('[data-moment="5"]')
 await tap('#look')
 await tap('#hours .done')
 await settled(page)
 await lock(true)
 const fixed=await txt('#hour')
 await pause(1650);assert.equal(await txt('#hour'),fixed)
 await shot('sunlight')
 await key('g')
 assert.equal(await page.locator('#clock').getAttribute('aria-busy'),'true')
 await pause(1320)
 assert((await txt('#hour'))>'17:38'&&(await txt('#hour'))<'18:22')
 await settled(page);assert.equal(await txt('#hour'),'18:22')
 await key('g')
 await settled(page);assert.equal(await txt('#hour'),'22:30')
 await key('y')
 await tap('[data-moment="4"]');await settled(page);await tap('#flow')
 await tap('#rate');await tap('#rate');await tap('#rate')
 assert.match(await txt('#rate'),/30/)
 await key('y');await lock(true)
 await page.waitForFunction(()=>document.querySelector('#hour').textContent!=='14:10')
 console.log('Verified eight sun and moon presets, live scrubbing, day rate, freeze, quick cycle and resume.',Math.round(light),Math.round(dark))
 await key('q')
 await go(1,'照花原');await lock(true)
 await shot('entry-flowers',380)
 await page.keyboard.down('Shift')
 await page.waitForFunction(()=>Number(document.querySelector('#velocity').innerText)>189)
 await shot('blue',42);await shot('petals',542)
 await page.waitForFunction(()=>Number(document.querySelector('#elevation').innerText)<4)
 await shot('spray',795)
 await page.keyboard.up('Shift')
 await go(5,'天外天');await lock(true)
 await page.waitForFunction(()=>document.querySelector('#mana').textContent==='100')
 await page.keyboard.down('c');await page.keyboard.down('Shift')
 await page.waitForFunction(()=>document.querySelector('#loc').innerText==='流云间')
 assert.equal(await txt('#zoneName'),'流云间')
 await shot('crossing',345)
 await page.keyboard.up('c')
 await page.waitForFunction(()=>+document.querySelector('#mana').innerText<49,{},{timeout:16000})
 assert(Math.abs(Number(await txt('#velocity'))-96.53)<3)
 await shot('continuous')
 await page.waitForFunction(()=>+document.querySelector('#mana').innerText===0,{},{timeout:19000})
 await shot('spent',58)
 await page.waitForFunction(()=>+document.querySelector('#velocity').innerText<63)
 await page.waitForFunction(()=>+document.querySelector('#velocity').innerText>89)
 await page.keyboard.up('Shift')
 await page.waitForFunction(()=>+document.querySelector('#mana').innerText>42)
 await shot('restored')
 await page.keyboard.down('Shift')
 await page.waitForFunction(()=>+document.querySelector('#velocity').innerText>183)
 await page.keyboard.up('Shift')
 console.log('Verified sustained boost, smooth recharge, automatic continuation, new launch, flower-to-water crossing and altitude regions.')
 await key('p');await lock(false);await key('p');await lock(true)
 await key('l');await lock(false)
 await key('w');await pause(370)
 assert(!await page.evaluate(()=>!!document.pointerLockElement))
 await key('l');await lock(true)
 await key('m');await lock(false);await key('m');await lock(true)
 await key('l');await lock(false)
 await key('Escape');await tap('#lock');assert.equal(await txt('#lock'),'关')
 await tap('#menu [data-act=back]')
 await page.mouse.click(640,312);await pause(130);await lock(false)
 await key('Escape');await tap('#lock');await tap('#menu [data-act=back]');await lock(true)
 await page.close()
}

async function keyboard(){
 const {page,lock}=await open()
 await page.keyboard.down('w')
 await lock(true);await page.keyboard.up('w')
 await page.close()
 const direct=await open()
 await direct.go(2,'明镜湖');await direct.lock(true)
 await direct.key('l');await direct.lock(false)
 await direct.go(1,'照花原');await direct.pause(120)
 assert(!await direct.page.evaluate(()=>!!document.pointerLockElement))
 await direct.page.close()
 console.log('Verified initial keyboard and map lock and manual opt-out across travel.')
}
async function mobile(){
 const {page,shot,tap,txt,clip}=await open(true)
 await tap('#clock');await tap('#flow');await tap('[data-moment="5"]')
 await tap('#look')
 for(const [width,height] of [[390,844],[320,620],[852,393],[667,375]]){
   await page.setViewportSize({width,height});await shot('hours-'+width)
   assert(await clip('#hours button, #scrub'),'Time buttons at '+width)
 }
 await tap('#hours .done')
 await settled(page)
 assert.equal(await txt('#hour'),'17:38')
 await tap('#mode')
 const cdp=await page.context().newCDPSession(page)
 const b=await page.locator('[data-hold=Boost]').boundingBox()
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:b.x+17,y:b.y+21,id:1}]})
 await page.waitForFunction(()=>Number(document.getElementById('mana').innerText)<95)
 await shot('mobile-dash')
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
 assert(await clip('#spirit, #mode, #clock, #joy, [data-hold]'))
 assert(!await page.evaluate(()=>!!document.pointerLockElement))
 await page.close()
 console.log('Verified touch spirit and time controls at four portrait and landscape sizes.')
}

try{
 await desktop()
 await keyboard()
 await mobile()
 assert.deepEqual(errors,[])
}finally{
 if(errors.length)console.error(errors.slice(0,3))
 await browser.close()
}
