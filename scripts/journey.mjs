/** Complete real-time browser test. Run with node scripts/journey.mjs. */
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright-core'

const offline='outputs/Jianyou.html'
const dir='work/journey'
mkdirSync(dir,{recursive:true})
const report={
  sha256:createHash('sha256').update(readFileSync(offline)).digest('hex'),
  start:new Date().toISOString(), errors:[], warnings:[], checkpoints:[]
}
const browser=await chromium.launch({
  channel:'chrome',headless:true,
  args:['--enable-gpu','--ignore-gpu-blocklist','--disable-background-timer-throttling','--disable-renderer-backgrounding']
})
const page=await browser.newPage({viewport:{width:1280,height:720},offline:true})
page.setDefaultTimeout(12000)
const log=(key,value)=>{report[key]=value; console.log(key,JSON.stringify(value))}
const fail=message=>{report.errors.push(message);console.error(message)}
page.on('pageerror',e=>fail(e.message))
page.on('crash',()=>fail('Chrome tab crashed'))
page.on('console',msg=>{
  if(msg.type()==='error'||/GL_INVALID|context lost/i.test(msg.text()))fail(msg.text().slice(0,1500))
  else if(msg.type()==='warning')report.warnings.push(msg.text().slice(0,500))
})
page.on('request',r=>{if(/^https?:/.test(r.url()))fail('Network request in offline mode: '+r.url())})
const shot=async name=>page.screenshot({path:dir+'/'+name+'.jpg',quality:89})
const status=()=>page.evaluate(()=>{
  const get=id=>document.getElementById(id)
  return {hud:!get('hud').hidden,cinema:!get('cinema').hidden,
    time:get('time').textContent,progress:parseFloat(get('filmbar').firstElementChild.style.width)||0,
    place:get('loc').textContent,mode:get('styleName').textContent,
    speed:Number(get('velocity').textContent),altitude:Number(get('elevation').textContent)}
})
try{
  await page.goto(pathToFileURL(offline).href,{timeout:50000})
  await page.locator('#splash').waitFor({state:'hidden',timeout:50000})
  await page.locator('#hud').waitFor({state:'visible'})
  log('initial',await status())
  // Observe public UI text only. Never modify the game state or substitute a clock.
  await page.evaluate(()=>{
    const timer=document.getElementById('time')
    window.journeySeconds=[]
    const observer=new MutationObserver(()=>{
      const m=timer.textContent.match(/^00:(\d\d)\s*\/\s*01:00$/)
      if(m)window.journeySeconds.push(Number(m[1]))
    })
    observer.observe(timer,{childList:true,subtree:true,characterData:true})
  })
  const started=performance.now()
  await page.keyboard.press('t')
  await page.locator('#cinema').waitFor({state:'visible'})
  assert.equal((await status()).hud,false)
  for(const sec of [1,15,30,45,59]){
    await page.waitForFunction(s=>window.journeySeconds.includes(s),sec,{timeout:55000})
    const state=await status()
    report.checkpoints.push(state)
    console.log('cinema',state.time,state.progress)
    assert.equal(state.cinema,true)
    assert.equal(state.hud,false)
    await shot('flight-'+String(sec).padStart(2,'0'))
  }
  await page.locator('#cinema').waitFor({state:'hidden'})
  await page.locator('#hud').waitFor({state:'visible'})
  const elapsed=(performance.now()-started)/1000
  log('elapsedSeconds',Number(elapsed.toFixed(3)))
  assert(elapsed>=59.8,'Tour returned to manual control prematurely')
  log('observedSeconds',await page.evaluate(()=>window.journeySeconds))
  assert.deepEqual(report.observedSeconds,Array.from({length:60},(_,i)=>i))
  await page.waitForFunction(()=>Number(document.getElementById('velocity').textContent)===0)
  log('handoff',await status())
  assert(report.handoff.hud&&!report.handoff.cinema)
  assert.equal(report.handoff.progress,100)
  await shot('handoff')
  // Wait for coasting to stop before testing user input.
  await page.keyboard.down('w')
  await page.waitForFunction(()=>Number(document.getElementById('velocity').textContent)>24)
  log('forward',await status())
  await page.keyboard.up('w')
  await page.keyboard.down('Space')
  await page.waitForFunction(h=>Number(document.getElementById('elevation').textContent)>=h+18,report.forward.altitude)
  log('climbing',await status())
  await page.keyboard.up('Space')
  await shot('manual')
  assert(report.climbing.hud&&!report.climbing.cinema)
  assert.deepEqual(report.errors,[])
  report.pass=true
  console.log('PASS')
}catch(error){
  report.pass=false
  report.failure=error.message
  await shot('failed').catch(()=>{})
  throw error
}finally{
  report.end=new Date().toISOString()
  writeFileSync(dir+'/result.json',JSON.stringify(report,null,2)+'\n')
  await browser.close()
}
