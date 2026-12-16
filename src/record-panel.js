import {icon} from './icons.js'
import {recordGame,presets,timecode,finiteTimeline} from './recording.js'

const $=id=>document.getElementById(id)
function name(ext){
 const d=new Date(),pad=i=>String(i).padStart(2,'0')
 return '剑游-'+d.getFullYear()+pad(d.getMonth()+1)+pad(d.getDate())+'-'+
   pad(d.getHours())+pad(d.getMinutes())+pad(d.getSeconds())+'.'+ext
}
export function recordingPanel(canvas,sound,pref,save,hold){
 const timer=$('recordTimer'),clock=timer.querySelector('b'),quality=$('captureQuality')
 const note=$('clipNote'),again=note.querySelector('a'),last=$('downloadClip')
 let session=null,finishing=false,url='',timeout,tick=-1,queued=false
 // On some Windows GPUs the first capability query takes seconds. Hide
 // that latency behind world loading, without creating a capture stream.
 let ready=true
 if(globalThis.VideoEncoder?.isConfigSupported&&globalThis.MediaRecorder){
   ready=false
   const check=async()=>VideoEncoder.isConfigSupported({
     codec:'avc1.64002a',width:1920,height:1080,framerate:60,bitrate:20000000
   })
   const done=()=>{
     if(ready)return
     ready=true;clearTimeout(deadline)
     if(queued){
       queued=false;note.hidden=true
       if(!hold()&&!document.hidden)toggle()
     }
   }
   const deadline=setTimeout(done,5000)
   check().then(done,done)
 }
 if(!Number.isInteger(pref.captureQuality)||!presets[pref.captureQuality])
   pref.captureQuality=matchMedia('(pointer:coarse)').matches?2:0

 function notice(text,retry=false){
   note.firstElementChild.textContent=text
   again.hidden=!retry
   note.hidden=false
   clearTimeout(timeout)
   timeout=setTimeout(()=>note.hidden=true,retry?6200:4100)
 }
 function update(){
   quality.disabled=!!session
   quality.textContent=presets[pref.captureQuality].name+' 帧'+(quality.disabled?'':'  ›')
   for(const button of [$('record'),$('filmRecord')]){
     const label=finishing?'正在保存':session?'结束录屏并保存':'开始录屏'
     button.title=label+'  F9'
     button.setAttribute('aria-label',label)
     button.setAttribute('aria-pressed',String(!!session))
     button.disabled=finishing
     button.firstElementChild.innerHTML=icon(session?'stop':'video')
   }
   timer.hidden=!session||finishing
 }
 function cycle(){
   if(session)return
   pref.captureQuality=(pref.captureQuality+1)%presets.length
   save();update()
 }
 async function finish(file,interrupted){
   const time=session.elapsed(performance.now())
   const duration=timecode(time)
   if(file?.type==='video/webm'){
     finishing=true;update()
     file=await finiteTimeline(file,time)
   }
   session=null;finishing=false
   window.removeEventListener('beforeunload',guard)
   update()
   if(!file){
     notice('录屏未生成，请降低录屏上限或更换浏览器')
     return
   }
   if(url)URL.revokeObjectURL(url)
   url=URL.createObjectURL(file)
   const ext=file.type.includes('mp4')?'mp4':'webm'
   last.download=again.download=name(ext)
   last.href=again.href=url
   $('lastClip').hidden=false
   notice((interrupted?'录屏中断，已保留片段':'录屏完成')+'　'+duration+' · '+ext.toUpperCase(),true)
   again.click()
 }
 function guard(event){event.preventDefault();event.returnValue=true}
 function stop(){
   if(!session||finishing)return
   finishing=true
   session.stop()
   update()
 }
 function frame(now){
   if(!session||finishing)return
   const held=document.hidden||hold()
   session.frame(now,held)
   const second=Math.floor(session.elapsed(now)/1000)
   if(second===tick&&timer.classList.contains('paused')===held)return
   tick=second
   timer.classList.toggle('paused',held)
   timer.classList.toggle('inMenu',held)
   clock.textContent=(held?'暂停　':'')+timecode(second*1000)
 }
 function toggle(){
   if(session){stop();return}
   if(!$('splash').hidden)return
   if(hold()){notice('请先返回游戏再开始录屏');return}
   if(!ready){
     queued=!queued
     if(queued)notice('正在准备录屏，按 F9 取消')
     else note.hidden=true
     return
   }
   try{
     session=recordGame(canvas,sound,presets[pref.captureQuality],finish)
   }catch{
     notice('当前浏览器无法录屏，请尝试新版 Chrome 或 Edge')
     return
   }
   window.addEventListener('beforeunload',guard)
   tick=-1;note.hidden=true
   timer.title=session.w+' × '+session.h+(session.audio?' · 游戏声音':' · 无声音')+'　结束录屏并保存 F9'
   timer.lastElementChild.textContent=session.audio?'停止':'无声 · 停止'
   update();frame(performance.now())
 }
 canvas.addEventListener('webglcontextlost',stop)
 document.addEventListener('visibilitychange',()=>{if(session)frame(performance.now())})
 update()
 return {toggle,cycle,frame}
}
