// Browser tests exercise the published UI, using no game-specific test
// hooks. Observe the exposure change on the actual WebGL canvas.
import {chromium} from 'playwright-core'
import {mkdirSync,writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'

const url=process.argv[2]||pathToFileURL('outputs/Jianyou.html').href
const offline=url.startsWith('file:')
const browser=await chromium.launch({channel:'chrome',headless:true,
 args:['--enable-gpu','--ignore-gpu-blocklist','--disable-renderer-backgrounding','--disable-background-timer-throttling']})
const folder='work/monsoon-'+(offline?'file-':'web-')+Date.now(),issues=[]
mkdirSync(folder,{recursive:true})
console.log('Recording',folder)
async function controls(touch=false){
 const page=await browser.newPage({offline,isMobile:touch,hasTouch:touch,
   viewport:touch?{width:390,height:844}:{width:1728,height:972}})
 page.setDefaultTimeout(7400)
 page.on('pageerror',e=>issues.push(e.message.slice(0,240)))
 page.on('console',e=>{
   if(e.type()==='error'||/INVALID_|lost context|too many active WebGL/i.test(e.text()))issues.push(e.text().slice(0,340))
 })
 await page.goto(url,{timeout:95000})
 await page.locator('#splash').waitFor({state:'hidden',timeout:56000})
 const click=el=>touch?page.locator(el).tap():page.locator(el).click()
 const key=k=>page.keyboard.press(k)
 const wait=t=>page.waitForTimeout(t)
 const txt=s=>page.locator(s).textContent()
 const shot=name=>page.screenshot({path:folder+'/'+name+'.jpg',quality:96})
 const high=(low,max)=>page.waitForFunction(([a,b])=>{
   const alt=+document.getElementById('elevation').textContent
   return alt>=a&&alt<=b
 },[low,max])
 const locked=v=>page.waitForFunction(want=>(document.pointerLockElement===document.querySelector('#sky'))===want,v)
 async function select(i){
   if(touch)await click('#region')
   else{await key('m');await locked(false)}
   await click('#list [data-index="'+i+'"]')
   assert.equal(await page.locator('#airways').isVisible(),i===5)
 }
 async function fly(which){
   await click('#map [data-act="'+which+'"]')
   await page.locator('#map').waitFor({state:'hidden'})
   await locked(!touch)
   await wait(120)
 }
 return {page,select,fly,click,high,key,wait,txt,shot,locked}
}
async function desktop(){
 const {page,select,fly,key,wait,txt,high,shot,locked}=await controls()
 const keyboard=page.keyboard
 const compass=()=>page.locator('#ticks').evaluate(t=>-parseFloat(t.style.transform.split('(')[1])/4)
 const angle=(a,b)=>Math.abs((b-a+540)%360-180)
 await key('e')
 assert.equal(await txt('#friend'),'结伴')
 await select(2);await fly('go')
 const before=await compass()
 // A coordinate warp is not reproducible on demand on every desktop.
 // Inject that one browser packet, use real input for the regular orbit.
 await page.evaluate(()=>window.dispatchEvent(new PointerEvent('pointermove',
   {pointerType:'mouse',movementX:1510,movementY:-822})))
 await wait(340)
 assert(angle(before,await compass())<.05)
 await page.mouse.down({button:'right'})
 await page.mouse.move(681,69,{steps:26})
 await wait(240)
 await page.mouse.up({button:'right'})
 await wait(120)
 assert(angle(before,await compass())<.05)
 await shot('orbit')
 await page.mouse.move(682,69)
 // The compass tracks the rider. A turn in place now finishes after the
 // camera settles, so establish a stationary reference before unlocking.
 await wait(480)
 let adopted=await compass(),stable=0
 const bearings=[angle(before,adopted)]
 for(let i=0;i<14&&stable<2;i++){
   await wait(115)
   const current=await compass()
   stable=angle(current,adopted)<.085?stable+1:0
   adopted=current;bearings.push(angle(before,current))
 }
 console.log('Orbit bearing after one pixel, through turn in place',bearings.map(n=>n.toFixed(2)).join(' '))
 assert.equal(stable,2,'Turn in place did not settle')
 const moved=angle(before,adopted)
 assert(moved>89&&moved<=180)
 await page.mouse.down({button:'left'})
 await key('l');await locked(false)
 await page.mouse.move(1412,808,{steps:4})
 await page.mouse.up({button:'left'})
 await wait(457)
 const shift=angle(adopted,await compass())
 console.log('Drift after manual unlock',shift.toFixed(3),'degrees')
 assert(shift<.7,'manual unlock replayed the captured drag')
 await key('l');await locked(true)
 for(const k of [1,2,3,4,5]){await key('q');await wait(k===5?760:113)}
 assert.equal(await txt('#styleName'),'遁光')
 await shot('hover')
 for(const [i,name] of [[1,'field'],[2,'lake']]){
   await select(i);await fly('go')
   await keyboard.down('Shift')
   await wait(768)
   assert(Math.abs(+await txt('#velocity')-96.53)<=2)
   await shot('paired-'+name)
   await keyboard.up('Shift')
   await wait(1247)
   assert(+await txt('#velocity')<4)
 }
 await select(5);await shot('airways');await fly('skim')
 await high(1207,1209)
 assert.equal(await txt('#loc'),'流云间')
 await keyboard.down('Shift')
 await wait(1730);await shot('cloud-front')
 const course=await compass()
 await keyboard.down('x')
 await wait(1245)
 await shot('cloud-track')
 await high(1206,1210)
 assert(angle(course,await compass())<.06)
 await keyboard.up('Shift')
 await wait(520)
 await keyboard.up('x')
 await wait(1250)
 console.log('Verified high-speed formation travel, map entrances and high-altitude orbit')
 await select(2);await fly('go')
 await select(5);await fly('rise')
 await high(617,619)
 // Collect only enough pixels to detect the exposure curve. Decimate to
 // keep the GPU readback far below recording resolution.
 const record=page.evaluate(async()=>{
   const source=document.querySelector('#sky')
   const ctx=new OffscreenCanvas(80,45).getContext('2d',{willReadFrequently:true})
   const results=[]
   const begin=performance.now()
   let last=-1
   while(performance.now()-begin<10800){
     await new Promise(requestAnimationFrame)
     const alt=+document.getElementById('elevation').textContent
     if(alt<=last+4)continue
     last=alt
     ctx.drawImage(source,0,0,80,45)
     const a=ctx.getImageData(0,0,80,45).data
     let s=0,sat=0
     for(let i=0;i<a.length;i+=4){
       s+=a[i]*.213+a[i+1]*.715+a[i+2]*.072
       if(a[i]+a[i+1]+a[i+2]>754)sat+=1
     }
     results.push([alt,s/3600,sat/3600])
     if(alt>1445)break
   }
   return results
 })
 await keyboard.down('Space');await keyboard.down('Shift')
 const curve=await record
 await keyboard.up('Shift');await keyboard.up('Space')
 writeFileSync(folder+'/exposure.json',JSON.stringify(curve))
 const low=curve.filter(([y])=>y>890&&y<1075).map(r=>r[1])
 const cut=curve.filter(([y])=>y>1105&&y<1335)
 const peak=cut.reduce((a,b)=>a[1]>b[1]?a:b,[0,0,0])
 const base=low.reduce((a,b)=>a+b,0)/low.length
 console.log('Light over the cloud bank',Math.round(base),'to',Math.round(peak[1]),'at',peak[0],'m, white fraction',peak[2].toFixed(3))
 assert(low.length>4&&cut.length>4&&curve.at(-1)[0]>1445)
 assert(peak[1]>base+27&&peak[2]<.82)
 await wait(200)
 assert.equal(await txt('#loc'),'天外天')
 await shot('above')
 await key('e')
 assert.equal(await txt('#friend'),'独行')
 await page.close()
}
async function mobile(){
 const {page,select,fly,shot,click,txt,high,wait}=await controls(true)
 await click('#mode')
 assert.equal(await txt('#styleName'),'遁光')
 for(const [width,height,mode]of [[390,844,'skim'],[844,390,'rise'],[667,375,'skim'],[360,740,'rise'],[320,568,'skim'],[375,667,'rise']]){
   await page.setViewportSize({width,height});await wait(234)
   await select(5)
   assert(await page.locator('#stroll').isHidden())
   const boxes=await page.locator('#airways button,#map .buttons button:not([hidden])').evaluateAll(btns=>btns.map(b=>{
     const r=b.getBoundingClientRect()
     return {w:r.width,h:r.height,inside:r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight,
       visible:b.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))}
   }))
   await shot('touch-'+width)
   assert(boxes.length===4&&boxes.every(b=>b.inside&&b.visible&&b.h>=20&&b.w>=58),JSON.stringify({width,height,boxes}))
   await fly(mode)
   if(mode==='skim')await high(1207,1209)
   else await high(617,619)
 }
 console.log('Verified touch navigation and both cloud entrances in six mobile layouts')
 await page.close()
}
try{
 await desktop()
 await mobile()
 assert.deepEqual(issues,[])
}finally{
 if(issues.length)console.log(issues.slice(0,3))
 await browser.close()
}
