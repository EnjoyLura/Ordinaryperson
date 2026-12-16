// Verify the real single-file game or a deployed build without test hooks.
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright-core'

const url=process.argv.find(s=>/^(https?:|file:)/.test(s))||pathToFileURL('outputs/Jianyou.html').href
const offline=url.startsWith('file:')
const dir='work/footage/'+(offline?'file-':'web-')+Date.now()
mkdirSync(dir,{recursive:true})
console.log('Screenshots',dir)
const errors=[]
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--ignore-gpu-blocklist']})
async function open(touch=false){
 const page=await browser.newPage({offline,hasTouch:touch,isMobile:touch,
   viewport:touch?{width:390,height:844}:{width:1536,height:864}})
 page.setDefaultTimeout(12000)
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{
   if(m.type()==='error'||/INVALID_|lost context|feedback loop/i.test(m.text()))errors.push(m.text().slice(0,250))
 })
 page.on('response',r=>{if(r.status()>=400)errors.push(r.url().slice(0,170))})
 await page.goto(url,{timeout:90000})
 await page.locator('#splash').waitFor({state:'hidden',timeout:68000})
 const click=sel=>touch?page.locator(sel).tap():page.locator(sel).click()
 const press=k=>page.keyboard.press(k)
 const value=sel=>page.locator(sel).textContent()
 const shot=name=>page.screenshot({path:dir+'/'+name+'.jpg',quality:95})
 const mode=expected=>page.waitForFunction(s=>document.getElementById('styleName').textContent===s,expected)
 const speed=(lo,hi)=>page.waitForFunction(([lo,hi])=>{
   const v=+document.getElementById('velocity').textContent
   return lo<=v&&v<=hi
 },[lo,hi])
 const pause=ms=>page.waitForTimeout(ms)
 async function usable(selector){
   const boxes=await page.locator(selector).evaluateAll(btns=>btns.map(btn=>{
     const {x,y,width:w,height:h}=btn.getBoundingClientRect()
     const hit=document.elementFromPoint(x+w*.5,y+h*.5)
     return {label:btn.textContent,w,h,hit:btn===hit||btn.contains(hit),
       inside:x>=0&&y>=0&&x+w<=innerWidth+.1&&y+h<=innerHeight+.1}
   }))
   assert(boxes.length)
   for(const b of boxes)assert(b.inside&&b.hit&&b.w>=32&&b.h>=20,JSON.stringify(boxes))
   return boxes
 }
 async function select(i,walk=true,frame=''){
   if(touch)await click('#region')
   else await press('m')
   await click('#list [data-index="'+i+'"]')
   if(frame)await shot(frame+'-map')
   assert.equal(await page.locator('#stroll').isVisible(),i!==5)
   const buttons=await usable('#map .buttons button:visible')
   assert.equal(buttons.length,i===5?2:3)
   await click(walk?'#stroll':'#map [data-act="go"]')
   await page.locator('#map').waitFor({state:'hidden'})
   if(walk)await mode('步行')
   await pause(220)
 }
 return {page,press,click,mode,speed,pause,value,select,shot,usable}
}
async function desktop(){
 const {page,press,mode,speed,pause,value,select,shot}=await open()
 const {keyboard}=page
 await shot('desktop')
 await press('z');await mode('落地')
 await press('z');await mode('御剑')
 await select(1,true,'meadow')
 assert.equal(await value('#loc'),'照花原')
 await page.waitForFunction(()=>document.pointerLockElement===document.querySelector('#sky'))
 await shot('walk-start')
 await press('e')
 await keyboard.down('w');await speed(3.1,3.3)
 await pause(750);await shot('walk')
 // Holding a movement key must not interrupt or repeat the Ctrl toggle.
 await keyboard.down('ControlLeft');await keyboard.down('ControlLeft')
 await keyboard.up('ControlLeft')
 await mode('慢走');await speed(1.5,1.7)
 await pause(480);await shot('slow')
 await keyboard.down('Shift');await mode('奔跑');await speed(7.5,7.8)
 await pause(1100);await shot('run')
 assert.equal(+await value('#mana'),100)
 await keyboard.up('Shift');await mode('慢走');await speed(1.5,1.7)
 await press('ControlRight');await mode('步行');await speed(3.1,3.3)
 await keyboard.up('w');await speed(0,0)
 await press('Control');await mode('慢走')
 await press('r');await speed(1.5,1.7)
 await press('Control');await mode('步行');await speed(3.1,3.3)
 await press('r');await speed(0,0)
 await press('v');await pause(400);await shot('eyes');await press('v')
 await press('p');await press('q');await pause(450);await shot('portrait');await press('p')
 await press('Escape');await page.locator('#setHours').click()
 await page.locator('[data-moment="2"]').click()
 await page.waitForFunction(()=>document.querySelector('#clock').getAttribute('aria-busy')==='false',null,{timeout:17500})
 await page.locator('#look').click()
 await page.locator('#hours .done').click()
 await pause(430);await shot('walking-sun')
 await mode('步行')
 await press('q');await mode('步行')
 await press('Control');await mode('慢走')
 await press('Space');await mode('遁光')
 await keyboard.down('ControlLeft');await mode('步行')
 await keyboard.down('ControlLeft');await keyboard.up('ControlLeft')
 await pause(180);assert.equal(await value('#styleName'),'步行')
 await press('q');await press('z');await mode('御剑')
 await select(6,true,'bridge')
 await keyboard.down('w');await speed(2.5,2.7)
 await pause(1720);await shot('bridge')
 await keyboard.up('w')
 await select(4)
 assert(+await value('#elevation')>1250)
 await keyboard.down('w');await pause(2390);await shot('snow');await keyboard.up('w')
 await press('e')
 for(const i of [0,2,3,7]){await select(i);await speed(0,0);await shot('site-'+i)}
 assert.equal(await value('#score'),'7 / 8')
 await select(2,false);await press('z');await mode('落地')
 await mode('步行')
 assert(+await value('#elevation')>=0)
 await shot('shore')
 await select(5,false)
 assert.equal(await value('#score'),'8 / 8')
 for(const [modeName,limit] of [['御剑',74],['遁光',97]]){
   if(modeName==='遁光'){await press('q');await pause(1600)}
   await mode(modeName)
   await keyboard.down('Shift');await speed(limit,limit)
   await pause(970);await shot('speed-'+limit)
   assert.equal(+await value('#velocity'),limit)
   await keyboard.up('Shift');await speed(0,0)
 }
 console.log('Desktop landing, cancelling, Ctrl, slow/walk/run, camera, auto, escort, portrait, takeoff, shore and long boosts passed.')
 await page.close()
}
async function mobile(){
 const {page,click,mode,speed,pause,value,select,shot,usable}=await open(true)
 const session=await page.context().newCDPSession(page)
 async function finger(selector,id){
   const box=await page.locator(selector).boundingBox()
   return {x:box.x+box.width*.5,y:box.y+box.height*.5,id}
 }
 const fingers=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints})
 for(const [width,height] of [[390,844],[844,390],[360,740],[667,375]]){
   await page.setViewportSize({width,height});await pause(260)
   const bar=await usable('#landTouch,#touch button:visible')
   assert.equal(bar.length,4)
   await shot('air-'+width)
   await select(1,true,String(width))
   await shot('ground-'+width)
   assert.equal((await usable('#landTouch,#touch button:visible')).length,3)
   assert.equal(await value('#landTouch'),'慢')
   const pressed=()=>page.locator('#landTouch').getAttribute('aria-pressed')
   assert.equal(await pressed(),'false')
   await click('#landTouch');await mode('慢走')
   assert.equal(await pressed(),'true')
   await shot('slow-'+width)
   const lift='[data-hold="Space"]',run='[data-hold="Boost"]'
   assert.equal(await value(lift),'飞');assert.equal(await value(run),'跑')
   if(width>=390){
     const j=await finger('#joy',1),r=await finger(run,2)
     await fingers('touchStart',j)
     j.y-=47
     await fingers('touchMove',j)
     await speed(1.5,1.7)
     await fingers('touchStart',j,r)
     await mode('奔跑');await speed(7.4,7.8)
     await shot('run-'+width)
     // End only the right-hand touch. The left thumb stays on the stick.
     await fingers('touchEnd',r);await mode('慢走');await speed(1.5,1.7)
     const slow=await finger('#landTouch',3)
     await fingers('touchStart',j,slow)
     await fingers('touchEnd',slow)
     await mode('步行');await speed(3.1,3.3)
     assert.equal(await pressed(),'false')
     await fingers('touchEnd');await speed(0,0)
     assert.equal(+await value('#mana'),100)
   }
   await click(lift);await mode('御剑')
   assert.equal(await value('#landTouch'),'落')
   assert.equal(await pressed(),null)
   await click('#landTouch');await mode('步行')
   assert.equal(await pressed(),'false')
   await click(lift);await mode('御剑')
   console.log('Touch landing, map and lift passed',width,height)
 }
 await page.close()
}
try{
 if(!process.argv.includes('--touch'))await desktop()
 if(!process.argv.includes('--desktop'))await mobile()
 assert.deepEqual(errors,[])
}finally{await browser.close()}
