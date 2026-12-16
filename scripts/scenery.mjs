// Render the landscape or flight edition, independent of the live game server.
import {build} from 'esbuild'
import {chromium} from 'playwright-core'
import {mkdirSync,readFileSync,writeFileSync,readdirSync,renameSync,existsSync} from 'node:fs'
import {pathToFileURL,fileURLToPath} from 'node:url'
import {spawn} from 'node:child_process'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import {parseArgs} from 'node:util'
import {shots as landscapes,fps} from './scenery-plan.js'
import {shots as flights} from './soar-plan.js'

process.chdir(fileURLToPath(new URL('..',import.meta.url)))
const flag={type:'boolean'},arg={type:'string'}
const {values:options}=parseArgs({options:{
 sample:flag,edges:flag,full:flag,study:arg,bench:flag,shot:arg,
 soar:flag,vertical:flag,samples:arg,resume:flag,join:flag,offset:arg
}})
const {sample,edges,study,bench,soar,vertical}=options
if(vertical&&!soar||soar&&study)throw Error('Use --vertical with --soar and --study with the landscape edition')
const shots=soar?flights:landscapes
const preview=sample||edges||study
const long=preview&&!options.full?1440:3840,short=long*9/16
const [width,height]=vertical?[short,long]:[long,short]
const samples=Number(options.samples??4)
const ffmpeg=process.env.FFMPEG||'ffmpeg'
const edition=soar?'soar':'scenery'
const dir='work/'+edition+(vertical?'-vertical':''),stem=i=>dir+'/'+String(i+1).padStart(2,'0')
const selected=options.shot?options.shot.split(',').map(s=>shots[Number(s)-1]):bench?[shots[6]]:shots
if(selected.includes(undefined)||!Number.isInteger(samples)||samples<1||samples>12)throw Error('Invalid shot or sample count')
if(shots.reduce((t,s)=>t+s.frames,0)!==60*fps)throw Error('Cut length')
mkdirSync(dir,{recursive:true})
if(!options.join)await capture()
if(!preview&&!bench&&(!options.shot||options.join))await finish()

async function capture(){
 const assets=Object.fromEntries(readdirSync('assets').map(f=>[f,'../../assets/'+f]))
 const js=(await build({entryPoints:['scripts/'+edition+'-camera.js'],bundle:true,write:false})).outputFiles[0].text
 const pageFile=dir+'/capture.html'
 writeFileSync(pageFile,'<!doctype html><meta charset="utf-8"><canvas></canvas><script>window.JIANYOU='+
   JSON.stringify({assets})+'</script><script>'+js+'</script>')
 const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||'chrome',headless:true,
   args:['--ignore-gpu-blocklist','--enable-gpu','--allow-file-access-from-files','--js-flags=--expose-gc']})
 try{
   const page=await browser.newPage({viewport:{width:width/1.5,height:height/1.5},deviceScaleFactor:1})
   let error
   page.on('console',m=>{
     if(m.type()==='error')error=Error(m.text())
     if(m.type()!=='warning')console.log(m.text().slice(0,1600))
   })
   page.on('pageerror',e=>{console.error(e);error=e})
   await page.goto(pathToFileURL(pageFile).href)
   await page.waitForFunction(()=>window.ready,null,{timeout:90000})
   if(error)throw error
   const size=await page.evaluate(()=>window.ready)
   if(size[0]!==width||size[1]!==height)throw Error('Unexpected resolution '+size)
   async function still(name,params){
     const jpg=await page.evaluate(opts=>window.preview(opts),params)
     if(error)throw error
     writeFileSync(name+'.jpg',Buffer.from(jpg,'base64'))
   }
   if(study){
     const plans=JSON.parse(readFileSync(study,'utf8'))
     for(const [i,plan] of plans.entries())await still(dir+'/study-'+i,{study:plan})
     return
   }
   for(const shot of selected){
     const {index,name,frames}=shot,file=stem(index)
     console.log(index+1,name)
     if(preview){
       const list=edges?(soar?[0,.19,.44,.71,.995].map(x=>Math.floor(x*frames)):[1,Math.floor(frames/2),frames-2]):[Math.floor(frames/2)]
       for(const n of list)await still(file+(edges?'-'+list.indexOf(n):''),{index,frame:n})
     }else if(!options.resume||!existsSync(file+'.mp4')){
       const count=bench?Math.min(60,frames):frames
       const offset=bench?Number(options.offset??Math.floor((frames-count)*.5)):0
       // Resolve a full twelve-position jitter cycle for petals and spray
       // passing very close to the lens.
       const passes=options.samples===undefined?(soar?shot.samples:[1,6].includes(index)?12:samples):samples
       await record(page,bench?file+'-bench':file,{index,count,offset,samples:passes})
     }
     if(error)throw error
   }
 }finally{await browser.close()}
}

// POST the native framebuffer straight to x264. An in-flight frame can
// overlap the next GPU exposure, but cannot overtake it in the encoder.
async function record(page,file,job){
 const {count}=job
 const args=[
   '-y','-hide_banner','-loglevel','error','-f','rawvideo','-pixel_format','rgba',
   '-video_size',width+'x'+height,'-framerate',String(fps),'-i','pipe:0',
   '-an','-vf','vflip,scale=iw:ih:flags=lanczos+accurate_rnd+full_chroma_int+full_chroma_inp:in_range=full:out_range=tv:out_color_matrix=bt709,setsar=1,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv',
   '-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
   '-c:v','libx264','-preset',soar?'medium':'slow','-crf',soar?'16.5':'16','-profile:v','high','-level:v','5.2',
   '-x264-params','ref=4:bframes=4:aq-mode=3:rc-lookahead=45:colorprim=bt709:transfer=bt709:colormatrix=bt709','-g','120',
   '-maxrate',soar?'105M':'125M','-bufsize','100M','-video_track_timescale','60000',file+'.partial.mp4'
 ]
 const proc=spawn(ffmpeg,args,{stdio:['pipe','ignore','inherit'],windowsHide:true})
 let fatal,received=0
 proc.on('error',e=>fatal=e)
 proc.stdin.on('error',e=>fatal=e)
 const ended=new Promise(done=>proc.once('close',done))
 const token='/'+randomUUID()+'/'
 const start=performance.now()
 const server=createServer(async(req,res)=>{
   res.setHeader('Access-Control-Allow-Origin','file://')
   res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS')
   res.setHeader('Access-Control-Allow-Headers','Content-Type')
   res.setHeader('Access-Control-Allow-Private-Network','true')
   if(req.method==='OPTIONS'){res.writeHead(204).end();return}
   if(req.url!==token+received||req.method!=='POST'||Number(req.headers['content-length'])!==width*height*4){
     res.writeHead(400).end();return
   }
   try{
     if(fatal)throw fatal
     for await(const chunk of req){
       if(!proc.stdin.write(chunk))await once(proc.stdin,'drain')
     }
     received++
     if(received%60===0){
       const elapsed=(performance.now()-start)/1000
       console.log(received+'/'+count,elapsed.toFixed(1)+'s',(received/elapsed).toFixed(2)+' fps')
     }
     res.writeHead(204).end()
   }catch(e){
     fatal=e
     res.writeHead(500).end()
   }
 })
 server.listen(0,'127.0.0.1')
 await once(server,'listening')
 let code
 try{
   const url='http://127.0.0.1:'+server.address().port+token
   const stats=await page.evaluate(payload=>window.expose(payload),{...job,url})
   console.log(JSON.stringify(stats))
 }catch(e){throw fatal||e}
 finally{
   proc.stdin.end()
   server.close()
   server.closeAllConnections()
   code=await ended
 }
 if(fatal||code!==0||received!==count)throw fatal||Error('Encoder stopped. Received '+received+' of '+count)
 renameSync(file+'.partial.mp4',file+'.mp4')
 console.log('Encoded',file,((performance.now()-start)/1000).toFixed(1)+'s')
}


// The silent cuts are already delivery-quality encodes. Concatenating them
// with stream copy avoids another lossy generation or a changed frame rate.
async function run(command,args){
 const child=spawn(command,args,{stdio:['ignore','pipe','pipe'],windowsHide:true})
 let log=''
 child.stdout.on('data',data=>log+=data)
 child.stderr.on('data',data=>log+=data)
 const [code]=await once(child,'close')
 if(code!==0)throw Error(command+' failed: '+log.slice(-2000))
 return log
}

async function finish(){
 const playlist=dir+'/cuts.ffconcat'
 const movie=dir+'/master.mp4'
 const output=soar?'outputs/Jianyou-Soar-'+(vertical?'Vertical-':'')+'4K60.mp4':'outputs/Jianyou-Scenery-4K.mp4'
 const files=shots.map(({index})=>{
   const file=stem(index)+'.mp4'
   if(!existsSync(file))throw Error('Missing '+file)
   return "file '"+file.split('/').pop()+"'"
 })
 writeFileSync(playlist,'ffconcat version 1.0\n'+files.join('\n')+'\n')
 console.log((await run(process.env.PYTHON||'python',['-X','utf8','scripts/'+edition+'-sound.py',dir])).trim())
 await run(ffmpeg,['-hide_banner','-v','error','-xerror','-y','-f','concat','-i',playlist,
   '-i',dir+'/score.wav','-map','0:v:0','-map','1:a:0','-map_metadata','-1','-c:v','copy',
   '-c:a','aac','-ar','48000','-ac','2','-b:a','320k','-t','60',
   '-movie_timescale','60000','-video_track_timescale','60000','-movflags','+faststart',
   '-metadata',soar?'title=剑游 · 一剑乘风':'title=剑游 · 凌虚　|　一日山河','-metadata',soar?'comment=实机飞行 · 配乐《凌风引》':'comment=山河风景篇 · 配乐《凌风引》',movie])
 console.log('Checking decoded video timestamps and audio...')
 const info=await run(ffmpeg,['-hide_banner','-nostats','-xerror','-i',movie,
   '-map','0:v:0','-map','0:a:0','-vf','showinfo=checksum=0',
   '-af','ebur128=peak=true:framelog=verbose','-fps_mode','passthrough','-f','null','-'])
 const timeline=[...info.matchAll(/ n:\s*(\d+) pts:\s*(-?\d+) pts_time:.*? s:(\d+x\d+) /g)]
 if(timeline.length!==60*fps||timeline.some(([,n,p,size],i)=>size!==width+'x'+height||Number(n)!==i||Number(p)!==1000*i))
   throw Error('Invalid frame timings or resolution, decoded '+timeline.length+' frames')
 if(!info.includes('Duration: 00:01:00.00, start: 0.000000')||!info.includes('48000 Hz, stereo')||
    !info.includes('yuv420p(tv, bt709, progressive)')||!info.includes('60 fps'))
   throw Error('Unexpected stream metadata: '+info.slice(0,1200))
 const level=Number(/I:\s+(-?[\d.]+) LUFS/.exec(info)?.[1])
 const peak=Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(info)?.[1])
 if(!(level>-20&&level<-12&&peak<-1))throw Error('Check audio: '+level+' LUFS, '+peak+' dBTP')
 mkdirSync('outputs',{recursive:true})
 if(soar){
   // Keep the cover true to the encoded file. Pick the petal wake or the
   // two swords over the sunset cloud bank in the composition each suits.
   const frame=vertical?50:Math.round((shots.at(-1).start+3.62)*fps)
   const cover=dir+'/cover.jpg'
   await run(ffmpeg,['-v','error','-y','-ss',(frame/fps).toFixed(6),'-i',movie,
     '-an','-frames:v','1','-vf','scale=iw:ih:in_color_matrix=bt709:out_color_matrix=bt601:in_range=tv:out_range=full:flags=bicubic+accurate_rnd+full_chroma_int,format=yuvj444p',
     '-q:v','1','-update','1',cover])
   renameSync(cover,output.replace(/\.mp4$/,'-Cover.jpg'))
 }
 renameSync(movie,output)
 console.log('Verified',timeline.length,'frames,',level,'LUFS,',peak,'dBTP in',output)
}
