// Run from the project root. Use --sample first to check all camera compositions.
// The film has no dependency on the source video or on a live game server.
import {cuts as filmCuts,booms as filmBooms} from '../src/direction.js'
import * as showcase from './showcase.js'
import * as monsoon from './cloud-reel.js'
import * as ramble from './walk-reel.js'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import sharp from 'sharp'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { mkdirSync, writeFileSync, readdirSync, copyFileSync } from 'node:fs'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'

process.chdir(fileURLToPath(new URL('..',import.meta.url)))
const sample=process.argv.includes('--sample')
const bench=process.argv.includes('--bench')
const edges=process.argv.includes('--edges')
const clouds=process.argv.includes('--clouds')
const walk=process.argv.includes('--walk')
const stills=walk&&sample&&process.argv.includes('--stills')
const reel=walk||clouds||process.argv.includes('--flight')
const {edits,boosts,scales}=walk?ramble:clouds?monsoon:showcase
const cuts=reel?edits:filmCuts,booms=reel?boosts:filmBooms
const fps=reel?60:30, seconds=cuts.at(-1), w=1920, h=reel?1080:858, n=fps*seconds
const q=2, scale=stills?2:sample?1:Number(process.env.FILM_SCALE||2)
const dir=walk?'work/stroll':clouds?'work/skyflight':reel?'work/flight':'work/film'
mkdirSync(dir,{recursive:true})
const files=Object.fromEntries(readdirSync('assets').map(f=>[f,'../../assets/'+f]))
const browserModule=`
import {createPipeline} from './src/pipeline.js'
import {landscape} from './src/landscape.js'
import {createSky} from './src/sky.js'
import {loadWorld} from './src/load.js'
import {createHero} from './src/hero.js'
import {createCranes} from './src/cranes.js'
import {createFlight} from './src/flight.js'
import {createTrail,createShock} from './src/trail.js'
import {createFlora} from './src/flora.js'
import {gameplay} from './scripts/${walk?'walk-reel':clouds?'cloud-reel':'showcase'}.js'
const canvas=document.querySelector('canvas')
const {scene,fx,camera,resize,render,renderer}=createPipeline(canvas)
const quality=${q}
resize(quality)
const gl=renderer.getContext()
const info=gl.getExtension('WEBGL_debug_renderer_info')
console.log('WebGL',info&&gl.getParameter(info.UNMASKED_RENDERER_WEBGL),canvas.width,canvas.height)
loadWorld(()=>{}).then(world=>{
 const sky=createSky(scene,world),land=landscape(scene,world),hero=createHero(),friend=createHero(true)
 scene.add(hero.root,friend.root)
 const flora=createFlora(scene,world),flight=createFlight(world,hero,friend,camera)
 const cranes=createCranes(scene,world),trail=createTrail(fx),trail2=createTrail(fx,true),shock=createShock(fx)
 const keys=new Set(),joy={x:0,y:0},dt=1/${fps}
 let frame=-1
 const show=${reel}?gameplay(flight,keys,joy):null
 // Record audio from contact events, including the second set of steps,
 // without moving the render camera or revealing any recording hooks in play.
 if(${walk})window.footfalls=frames=>{
   const actor=()=>({root:hero.root.clone(false),update(){}})
   const sim=createFlight({...world,cloudMotion:null},actor(),actor(),camera.clone())
   const tick=gameplay(sim,new Set(),joy),events=[]
   const totals=[0,0]
   for(let i=0;i<frames;i++){
     tick(i,${fps})
     for(let j=0;j<2;j++){
       const g=j?sim.escort.gait:sim.gait
       if(totals[j]!==g.steps&&g.phase==='walk'){
         events.push({time:i/${fps},stone:g.stone,snow:g.y>880,land:g.impact>.56,run:g.run,id:j,side:g.stepSide})
       }
       totals[j]=g.steps
     }
   }
   return events
 }
 if(!show)flight.begin()
 function draw(i) {
   if(i<=frame)throw new Error('Frame order')
   let refresh=i===0||${sample},delta=dt
   while(frame<i){
     ++frame
     if(show){
       const {dt:step,cut}=show(frame,${fps})
       delta=step
       if(cut){
         refresh=true
         trail(0,0,hero.root,camera,0,0,0,false)
         trail2(0,0,friend.root,camera,0,0,0,false)
       }
     }else{
       // Avoid accumulating roundoff at hard cuts.
       if(frame){
         flight.clock=flight.film=(frame-1)/${fps}
       }
       flight.step(frame?dt:0,keys,joy)
     }
     const t=flight.clock
     const speed=Math.min(1,flight.speed/96)
     if(${sample}&&frame<i)land(t,flight.p,flight.boost,flight.v,flight)
     trail(t,delta,hero.root,camera,flight.flight,speed,flight.boost,hero.root.visible,false,flight)
     trail2(t,delta,friend.root,camera,flight.flight,speed,flight.boost,friend.root.visible,false,flight)
     shock(flight.p,hero.root.quaternion,flight.burst,flight,camera)
   }
   const t=flight.clock
   land(t,flight.p,flight.boost,flight.v,flight)
   if(refresh)for(let j=0;j<52;j++)flora.update(t,0,camera,quality)
   flora.update(t,delta,camera,quality)
   cranes.update(t,delta,camera)
   sky.update(t,delta,camera,quality)
   render(sky,t,flight.p,flight.boost,flight.pulse,flight)
   if(gl.isContextLost())throw new Error('WebGL context lost')
 }
 window.preview=i=>{
   draw(i)
   return canvas.toDataURL('image/jpeg',.97).split(',')[1]
 }
 window.record=async (url,frames)=>{
   // A 2x source gives four image samples per encoded pixel. Resolve on
   // the GPU to keep the transfer to the encoder at the delivery size.
   const frame=new OffscreenCanvas(${w},${h})
   const ctx=frame.getContext('2d',{alpha:false})
   ctx.imageSmoothingEnabled=true
   ctx.imageSmoothingQuality='high'
   let inflight=Promise.resolve()
   for(let i=0;i<frames;i++){
     if(i&&i%90===0) window.gc?.()
     draw(i)
     ctx.drawImage(canvas,0,0,frame.width,frame.height)
     const blob=frame.convertToBlob({type:'image/jpeg',quality:1})
     await inflight
     inflight=blob.then(async body=>{
       if(!body.size)throw new Error('Empty frame '+i)
       return fetch(url+'/'+i,{method:'POST',body:await body.arrayBuffer()})
     }).then(r=>{if(!r.ok)throw new Error('Frame rejected '+i)})
   }
   await inflight
 }
})
`
const js=(await build({stdin:{contents:browserModule,resolveDir:process.cwd()},bundle:true,write:false})).outputFiles[0].text
const path=dir+'/capture.html'
writeFileSync(path,'<!doctype html><meta charset="utf-8"><canvas></canvas><script>window.JIANYOU='+JSON.stringify({assets:files})+'</script><script>'+js+'</script>')
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||'chrome',headless:true,args:['--ignore-gpu-blocklist','--enable-gpu','--allow-file-access-from-files','--js-flags=--expose-gc']})
try {
  const page=await browser.newPage({viewport:{width:w,height:h},deviceScaleFactor:scale/1.5})
  let error=null
  page.on('console',m=>{console.log(m.text().slice(0,1500)); if(m.type()==='error')error=Error(m.text())})
  page.on('pageerror',e=>{console.error(e);error=e})
  await page.goto(pathToFileURL(path).href)
  await page.waitForFunction(()=>window.preview!==undefined,null,{timeout:30000})
  if(error)throw error
  if(sample){
    const cells=[]
    const columns=edges?(reel?4:5):3
    const tw=edges?382:576,th=Math.round(tw*h/w)
    for(let i=0;i<(cuts.length-1)*(edges?2:1);i++){
      const k=edges?Math.floor(i/2):i
      const stamp=edges?(i%2?cuts[k+1]-.08:cuts[k]+.08):(cuts[k]+cuts[k+1])*.5
      const data=await page.evaluate(i=>window.preview(i),Math.round(stamp*fps))
      if(error)throw error
      const jpeg=Buffer.from(data,'base64')
      writeFileSync(dir+'/'+Number(stamp.toFixed(2))+'s.jpg',jpeg)
      if(stills&&!edges){
        mkdirSync('outputs',{recursive:true})
        writeFileSync('outputs/Jianyou-'+ramble.stills[k]+'.jpg',jpeg)
      }
      const input=await sharp(jpeg).resize(tw,th).toBuffer()
      cells.push({input,top:Math.floor(i/columns)*(th+1),left:i%columns*(tw+1)})
    }
    await sharp({create:{width:(tw+1)*columns-1,height:(th+1)*Math.ceil(cells.length/columns)-1,channels:3,background:'#172631'}}).composite(cells).jpeg({quality:94}).toFile(dir+(edges?'/edges.jpg':'/shots.jpg'))
  }else{
    await capture(page,()=>error)
  }
} finally {await browser.close()}

async function capture(page,getError){
  const frames=bench?fps*2:n
  const ffmpeg=process.env.FFMPEG||'ffmpeg'
  const name=dir+(bench?'/test.mp4':'/render.mp4')
  const output=walk?'outputs/Jianyou-Walk.mp4':clouds?'outputs/Jianyou-Clouds.mp4':reel?'outputs/Jianyou-Flight.mp4':'outputs/Jianyou-60s.mp4'
  const wind=dir+'/air.f32'
  const steps=walk?await page.evaluate(n=>window.footfalls(n),frames):[]
  writeFileSync(wind,air(frames/fps,steps))
  const proc=spawn(ffmpeg,[
    '-y','-hide_banner','-loglevel','error','-f','image2pipe','-framerate',String(fps),'-vcodec','mjpeg','-i','pipe:0',
    '-i','assets/flight.mp3','-f','f32le','-ar','48000','-ac','2','-i',wind,
    '-filter_complex','[1:a]aresample=48000,volume=1.84[m];[m][2:a]amix=inputs=2:duration=shortest,afade=in:st=0:d=0.11,afade=out:st='+(seconds-2.4)+':d=2.4,atrim=end_sample='+(frames/fps*48000-1024)+'[a]',
    '-map','0:v','-map','[a]','-map_metadata','-1',
    '-vf','scale='+w+':'+h+':flags=lanczos+accurate_rnd+full_chroma_int:in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,setsar=1,format=yuv420p',
    '-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
    '-c:v','libx264','-preset','fast','-crf','17','-c:a','aac','-b:a','224k',
    '-t',String(frames/fps),'-movflags','+faststart',name
  ],{stdio:['pipe','ignore','inherit'],windowsHide:true})
  let fatal
  proc.on('error',e=>fatal=e)
  proc.stdin.on('error',e=>fatal=e)
  const ended=new Promise(done=>proc.once('close',done))
  const token='/'+randomUUID()+'/'
  let received=0
  const start=performance.now()
  const server=createServer(async(req,res)=>{
    res.setHeader('Access-Control-Allow-Origin','*')
    res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers','Content-Type')
    res.setHeader('Access-Control-Allow-Private-Network','true')
    if(req.method==='OPTIONS'){res.writeHead(204);res.end();return}
    if(req.url!==token+received||req.method!=='POST'||!(Number(req.headers['content-length'])<=24e6)){
      res.writeHead(400);res.end();return
    }
    try{
      if(fatal)throw fatal
      for await(const chunk of req){
        if(!proc.stdin.write(chunk))await once(proc.stdin,'drain')
      }
      ++received
      if(received%60===0){
        const elapsed=(performance.now()-start)/1000
        console.log(received+'/'+frames,Math.round(elapsed)+'s', (received/elapsed).toFixed(1)+' fps')
      }
      res.writeHead(204);res.end()
    }catch(e){
      fatal=e;res.writeHead(500);res.end()
    }
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  try{
    const url='http://127.0.0.1:'+server.address().port+token.slice(0,-1)
    await page.evaluate(([url,n])=>window.record(url,n),[url,frames])
    if(getError())throw getError()
    if(received!==frames)throw Error('Missing frames')
  }finally{
    proc.stdin.end()
    server.close()
    server.closeAllConnections()
  }
  if(await ended!==0||fatal)throw (fatal||Error('Encoding failed'))
  const check=spawn(ffmpeg,['-v','error','-xerror','-progress','pipe:1','-i',name,'-f','null','-'],{windowsHide:true,stdio:['ignore','pipe','inherit']})
  let text=''
  check.stdout.on('data',part=>text+=part)
  const [exit]=await once(check,'close')
  if(exit!==0||!new RegExp('^frame='+frames+'$','m').test(text))throw Error('Decoded frame check failed: '+text.slice(-240))
  if(!bench){
    mkdirSync('outputs',{recursive:true})
    copyFileSync(name,output)
    console.log('Verified',frames,'frames in',output)
  }
}

// A reproducible stereo air bed and short bass swells timed to the launches.
function air(duration,steps){
  const rate=48000, buf=new Float32Array(2*rate*duration)
  let state=1193
  const noise=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/2147483648-1)
  for(let c=0;c<2;c++){
    let low=0,slow=0,sub=0,next=0,splash=0,foam=0
    for(let i=0;i<buf.length/2;i++){
      const time=i/rate
      if(next+1<booms.length&&time>=(booms[next]+booms[next+1])*.5)next++
      const x=(time-booms[next])*(reel?scales[next]:1)
      const swell=Math.exp(-((x<0?-10:3.75)*x))
      const dash=walk?.5+.5*Math.tanh(Math.max(Math.min(time-28.7,32.2-time),time-34.32)*5):clouds?.5+.5*Math.tanh(Math.max(Math.min(time-7.91,19.48-time),
        Math.min(time-24.19,30.92-time),Math.min(time-37.09,42.91-time))*4):reel?.5+.5*Math.tanh(Math.max(Math.min(time-13.97,29.19-time),Math.min(time-33.44,36.31-time))*4):
        .5+.5*Math.tanh(Math.min(time-22,36-time)*1.6)
      const inner=clouds?.5+.5*Math.tanh(Math.max(Math.min(time-25.19,30.14-time),Math.min(time-37.83,41.02-time))*6):0
      const freq=(740+137*Math.sin(2.7*time)+317*dash+2400*swell)*(1-.59*inner)
      low+=(noise()-low)*(1-Math.exp(-6.283*freq/rate))
      slow+=(low-slow)*.038
      sub+=(slow-sub)*.009
      const breeze=low*.54+slow*1.4-sub*1.87
      const fall=reel&&!clouds&&!walk?Math.max(0,Math.min(1,(time-29.3)*2,(32.56-time)*3)):0
      const airVolume=walk?.025+dash*.125:reel?.037+dash*.114+fall*.122:.114+dash*.069
      const rush=(airVolume+.017*Math.sin(time*.69+c*.39)+.289*swell)*breeze
      const bass=x>0?.42*Math.sin(6.283*(33*x+9.1*(1-Math.exp(-8*x))))*Math.exp(-5.3*x):0
      const wave=d=>d<=0?0:Math.sin(6.283*(36*d+4.5*(1-Math.exp(-18*d))))*.392*Math.exp(-6*d)+breeze*.55*Math.exp(-19*d)
      let local=0
      if(walk){
        splash+=(noise()-splash)*.223
        foam+=(splash-foam)*.069
        const petals=Math.max(0,Math.min(1,(time-28.81)*4,(31.82-time)*3))
        local+=(splash-foam)*petals*(.11+.059*Math.sin(time*33))
        const bell=time-10.85-.001*c
        if(bell>0)local+=.043*(1-Math.exp(-92*bell))*Math.exp(-1.91*bell)*Math.sin(6.283185*1174.65*bell)
      }else if(clouds){
        const windowAt=(a,b,k=6)=>.5+.5*Math.tanh(Math.min(time-a,b-time)*k)
        splash+=(noise()-splash)*.259
        foam+=(splash-foam)*.082
        const spray=(windowAt(12.83,16.04)+windowAt(16.56,19.49))*(.143+.059*Math.sin(time*16+2.81*c))
        const petals=windowAt(8.16,12.12)*(.055+.029*Math.sin(time*35+c*2.71))
        local+=(splash-foam)*(spray+petals)+inner*(.141+.049*Math.sin(time*6.51+c*3.1))*breeze
        const chime=(age,hz,gain)=>age>0&&age<2.1?gain*(1-Math.exp(-127*age))*Math.exp(-3.34*age)*
          (Math.sin(6.283185*hz*age)+.086*Math.sin(12.576*hz*age)):0
        for(const at of [.81,4.89,9.67,20.28,45.4]){
          const d=time-at-.004*c
          if(d<0||d>2.6)continue
          local+=breeze*.127*Math.exp(-23*(d-.34)**2)
          for(let j=0;j<4;j++)local+=chime(d-.083-.112*j,[523.25,783.99,1174.66,1567.98][at===4.89||at>44?3-j:j],.031)
        }
        for(const at of [30.52,41.02]){
          const d=time-at-.0027*c,amp=at<36?.58:1
          if(d<=0||d>2.53)continue
          local+=(.23*breeze+.14*(splash-foam))*amp*Math.exp(-3.73*d)+wave(d)*.42*amp
          for(let j=0;j<4;j++)local+=chime(d-.057-.078*j,[659.26,987.77,1318.51,1975.53][j],.043*amp)
        }
      }else if(reel){
        const windowAt=(a,b,k=6)=>.5+.5*Math.tanh(Math.min(time-a,b-time)*k)
        // The water beside the camera and the occasional chime share
        // pitches with the in-game spray layer and pavilion bells.
        splash+=(noise()-splash)*.258
        foam+=(splash-foam)*.074
        const spray=windowAt(25.63,29.25)*(.164+.046*Math.sin(time*17+2.79*c))+
          .045*windowAt(41.37,44.64)
        const grass=windowAt(21.1,24.84)*(.038+.027*Math.sin(time*29+c*2.31))
        const bell=time-42.023-.0012*c
        if(bell>0)local+=(.035-.011*c)*(1.-Math.exp(-157*bell))*Math.exp(-2.41*bell)*
          (Math.sin(6.283185*1174.65*bell)+.24*Math.sin(6.283185*1568*bell))
        local+=(splash-foam)*(spray+grass)
      }
      buf[i*2+c]=rush+.5*bass+wave(x-.186)+.58*wave(x-.347)+local
    }
  }
  for(const step of steps){
    const {time,id,land,side,stone,snow,run}=step
    const pitch=.95+noise()*.074+side*.029
    for(let c=0;c<2;c++){
      let lo=0,hi=0
      const level=(id?.41:1)*(land?1.38:.94+run*.36)*(1+.092*side*(c?1:-1))
      const offset=2*Math.round(time*rate)+c
      for(let j=0;j<rate*.29&&offset+j*2<buf.length;j++){
        const t=j/rate,v=noise()
        lo+=(v-lo)*(stone?.097:.058)
        hi+=(v-hi)*(snow?.141:.28)
        const hit=lo*.48*(1-Math.exp(-430*t))*Math.exp(-46*t)
        const drag=(hi-lo)*.139*(1-Math.exp(-59*t))*Math.exp((snow?-21:-29)*t)
        const ring=stone?.053*Math.sin(6.283185*pitch*(161*t-382*t*t))*Math.exp(-51*t):0
        buf[offset+j*2]+=level*(hit+drag+ring)
      }
    }
  }
  return buf
}
