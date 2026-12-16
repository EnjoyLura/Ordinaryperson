// Keep the encoder size stable even if the player toggles fullscreen or
// rotates a phone. Use even dimensions for chroma subsampling and never
// increase WebGL resolution just to fill a recording preset.
export const presets=[
 {name:'1080p · 60',long:1920,short:1080,fps:60},
 {name:'4K · 30',long:3840,short:2160,fps:30},
 {name:'1080p · 30',long:1920,short:1080,fps:30}
]
export function frameSize(w,h,preset){
 const scale=Math.min(1,preset.long/Math.max(w,h),preset.short/Math.min(w,h))
 const even=n=>Math.max(2,2*Math.min(Math.floor(n/2),Math.round(n*scale/2)))
 return [even(w),even(h)]
}
export function timecode(ms){
 const sec=Math.floor(ms/1000)
 const pair=x=>String(x).padStart(2,'0')
 return (sec>=3600?pair(Math.floor(sec/3600))+':':'')+pair(Math.floor(sec/60)%60)+':'+pair(sec%60)
}
function formats(audio,large){
 const aac=audio?',mp4a.40.2':'',opus=audio?',opus':''
 return ['video/mp4;codecs=avc1.'+(large?'640033':'64002a')+aac,
   'video/mp4;codecs=avc1'+aac,'video/mp4','video/webm;codecs=vp9'+opus,
   'video/webm;codecs=vp8'+opus,'video/webm','']
}

// Only alive between start and stop. The source is the final WebGL frame,
// so the HUD, notifications and cursor cannot be included in the movie.
export function recordGame(canvas,sound,preset,complete){
 const surface=document.createElement('canvas')
 const [w,h]=frameSize(canvas.width,canvas.height,preset)
 const interval=1000/preset.fps
 surface.width=w;surface.height=h
 const ctx=surface.getContext('2d',{alpha:false})
 if(!ctx||!surface.captureStream||!globalThis.MediaRecorder)throw Error('unsupported')
 let video,mix,encoder,sourceW,sourceH,x,y,width,height,next=0
 let start=0,until=0,pausedAt=null,stopping=false,interrupted=false
 const chunks=[]
 function release(){
   video?.stop()
   mix?.release()
   surface.width=surface.height=1
 }
 function draw(now){
   if(!canvas.width||!canvas.height)return
   if(sourceW!==canvas.width||sourceH!==canvas.height){
     sourceW=canvas.width;sourceH=canvas.height
     const scale=Math.min(w/sourceW,h/sourceH)
     width=Math.round(sourceW*scale);height=Math.round(sourceH*scale)
     if(w-width<=1)width=w
     if(h-height<=1)height=h
     x=Math.floor((w-width)/2);y=Math.floor((h-height)/2)
     if(width<w||height<h)ctx.fillRect(0,0,w,h)
   }
   ctx.drawImage(canvas,x,y,width,height)
   video.requestFrame?.()
   next+=interval*Math.max(1,Math.floor((now-next+1)/interval)+1)
 }
 function elapsed(now){
   return Math.max(0,(until||pausedAt||now)-start)
 }
 function pause(value,now){
   if(stopping||encoder.state==='inactive'||value===(pausedAt!==null))return
   if(value){
     pausedAt=now;encoder.pause()
   }else{
     start+=now-pausedAt
     pausedAt=null;next=now;encoder.resume()
   }
 }
 function frame(now,hold){
   if(stopping)return
   try{
     pause(hold,now)
     if(!hold&&now+1>=next&&encoder.state==='recording')draw(now)
   }catch{
     // A lost canvas or video track may interrupt capture. Preserve
     // already encoded chunks and keep the main game loop running.
     interrupted=true;stop()
   }
 }
 function stop(){
   if(stopping)return
   stopping=true
   until=pausedAt||performance.now()
   if(encoder.state!=='inactive')encoder.stop()
 }
 try{
   const stream=surface.captureStream(preset.fps)
   video=stream.getVideoTracks()[0]
   if(!video)throw Error('video')
   try{
     mix=sound.capture()
     if(mix)stream.addTrack(mix.track)
   }catch{mix?.release();mix=null}
   const large=w*h>1920*1080
   const opts={audioBitsPerSecond:192000,videoBitsPerSecond:Math.round(Math.max(4000000,w*h*(preset.fps===60?10:6.6)))}
   const candidates=formats(!!mix,large)
   function open(){
     while(candidates.length){
       const mimeType=candidates.shift()
       if(mimeType&&MediaRecorder.isTypeSupported&&!MediaRecorder.isTypeSupported(mimeType))continue
       let failed=false
       try{
         encoder=new MediaRecorder(stream,mimeType?{...opts,mimeType}:opts)
         encoder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
         encoder.onerror=()=>{failed=true}
         encoder.onstop=()=>{
           // Some devices advertise H.264 but only reject it when the
           // first frame actually reaches the hardware encoder.
           if(failed&&!chunks.length&&!stopping){
             const held=pausedAt!==null
             if(open()){if(held)pause(true,performance.now());return}
           }
           const type=encoder.mimeType||chunks[0]?.type||''
           const file=chunks.length?new Blob(chunks,{type:type.split(';')[0]}):null
           release()
           complete(file,failed||!stopping||interrupted)
         }
         encoder.start(1000)
       }catch{continue}
       start=next=performance.now();pausedAt=null
       draw(start)
       return true
     }
     return false
   }
   if(!open())throw Error('unsupported')
   return {frame,pause,elapsed,stop,w,h,audio:!!mix}
 }catch(e){release();throw e}
}

// Chromium's streaming WebM uses an unknown segment length and omits
// Duration. That leaves players showing an infinite timeline until a seek.
// Only patch this exact unindexed layout with a millisecond time scale.
// Leave other muxers alone, and never read a long recording into memory.
export async function finiteTimeline(blob,ms){
 if(blob.type!=='video/webm'||!(ms>0))return blob
 try{
   const head=new Uint8Array(await blob.slice(0,256).arrayBuffer())
   const matches=(at,bytes)=>bytes.every((value,i)=>head[at+i]===value)
   if(!matches(0,[0x1a,0x45,0xdf,0xa3])||!(head[4]&128))return blob
   const segment=5+(head[4]&127)
   if(!matches(segment,[0x18,0x53,0x80,0x67,1,255,255,255,255,255,255,255]))return blob
   const info=segment+12
   if(!matches(info,[0x15,0x49,0xa9,0x66])||!matches(info+5,[0x2a,0xd7,0xb1,0x83,15,66,64]))return blob
   const size=head[info+4]-128
   if(size<7||size+11>=127)return blob
   const end=info+5+size
   if(!matches(end,[0x16,0x54,0xae,0x6b]))return blob
   for(let i=info+12;i<end;i++){
     if(matches(i,[0x44,0x89]))return blob
   }
   const duration=new Uint8Array(11)
   duration.set([0x44,0x89,0x88])
   new DataView(duration.buffer).setFloat64(3,ms)
   head[info+4]+=duration.length
   return new Blob([head.subarray(0,end),duration,blob.slice(end)],{type:blob.type})
 }catch{return blob}
}
