import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
const mobile=process.argv.includes('--touch')
const tag=process.argv[2]||'test',url=process.argv.find(x=>/^https?:/.test(x))||pathToFileURL('outputs/Jianyou.html').href
const folder='work/'+tag+'/'
mkdirSync(folder,{recursive:true})
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--ignore-gpu-blocklist','--enable-gpu','--disable-background-timer-throttling','--disable-renderer-backgrounding']})
const pg=await browser.newPage({viewport:mobile?{width:852,height:393}:{width:1600,height:900},offline:url.startsWith('file:'),isMobile:mobile,hasTouch:mobile,acceptDownloads:true})
pg.setDefaultTimeout(8000)
let errors=[]
pg.on('pageerror',e=>{console.log(e);errors.push(e.message)})
pg.on('console',m=>{if(m.type()==='error')errors.push(m.text());if(!m.text().includes('ReadPixels'))console.log(m.type(),m.text().slice(0,690))})
const wait=t=>pg.waitForTimeout(t),press=k=>pg.keyboard.press(k)
const shot=async (n,t=220)=>{await wait(t);await pg.screenshot({path:folder+n+'.jpg',quality:95});console.log(n,await pg.evaluate(()=>[...['loc','velocity','elevation','styleName','time','score'].map(k=>document.getElementById(k).innerText)]))}
try{
 await pg.goto(url,{timeout:55000})
 await pg.locator('#splash').waitFor({state:'hidden',timeout:45000})
 await shot('start',450)
 if(mobile){
   await pg.locator('#mode').tap()
   await pg.locator('.actions button').first().tap()
   await shot('touchmap')
   await pg.locator('#list button').nth(1).tap()
   await pg.locator('[data-act=go]').tap()
   await shot('touchgo')
 }else{
 await press('q');await wait(460)
 await pg.keyboard.down('Shift');await shot('burst',171);await shot('dash',564)
 await pg.keyboard.up('Shift');await press('q')
 await press('m');await shot('map')
 await pg.locator('#list button').nth(1).click();await pg.locator('[data-act=go]').click()
 await shot('flower',950)
 await press('p');await pg.mouse.move(380,391);await pg.mouse.down();await pg.mouse.move(1030,470,{steps:6});await pg.mouse.up();await shot('photo')
 const download=pg.waitForEvent('download')
 await press('Enter')
 console.log('download',(await download).suggestedFilename())
 await press('Escape'); await press('Escape');await shot('options')
 await press('Escape')
 for (const i of [2,3,4,5,6,7,0]){
   await press('m');await pg.locator('#list button').nth(i).click();await pg.locator('[data-act=go]').click()
   await shot('site'+i,810)
 }
 await press('t');await shot('film',1810)
 await press('b');let time=await pg.locator('#time').textContent();await wait(360);assert.equal(time,await pg.locator('#time').textContent())
 await press('b');await pg.keyboard.down('w');await wait(240);await pg.keyboard.up('w')
 assert(await pg.locator('#hud').isVisible())
 await press('e');await shot('duo')
 await press('r');await press('h');await wait(150)
 assert(!(await pg.locator('#hud').isVisible()))
 await press('h');await press('k')
 console.log('Frame rate',await pg.evaluate(async()=>{let t=performance.now();for(let i=0;i<50;i++)await new Promise(requestAnimationFrame);return 50000/(performance.now()-t)}))
 }
 assert.deepEqual(errors,[])
}finally{await browser.close()}
