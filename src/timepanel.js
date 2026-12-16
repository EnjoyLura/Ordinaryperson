import {clockFace,nextHour,skies,sunPath,timeName,wrapHour} from './daylight.js'
import {icon} from './icons.js'

const $=name=>document.getElementById(name)
const rates=[1,3,10,30]
const minutes=h=>Math.round(wrapHour(h)*60)%1440
export function timePanel(f,pref,save){
 f.timeFlow=pref.timeFlow!==false
 f.timeRate=rates.includes(pref.timeRate)?pref.timeRate:1
 if(!f.timeFlow&&Number.isFinite(pref.hour))f.hour=wrapHour(pref.hour)
 const shift=f.timeShift
 let last=-1,body='',progress=-1,lastTarget=null
 const range=$('scrub'),rainbow=$('rainbow')
 let aim=null,altitude=0
 $('moments').innerHTML=skies.map(([h,n],i)=>'<button data-act="moment" data-moment="'+i+'" aria-label="'+n+' '+clockFace(h)+'">'+n+'</button>').join('')
 const moments=[...$('moments').children]
 function update(full=false,preview=false){
   const amount=Math.round(shift.progress*100)
   if(amount!==progress||shift.target!==lastTarget){
     progress=amount
     $('clock').style.setProperty('--turn',amount+'%')
     $('clock').classList.toggle('changing',shift.target!==null)
     $('clock').setAttribute('aria-busy',String(shift.target!==null))
   }
   const now=minutes(f.hour)
   if(now!==last||full)altitude=sunPath(f.hour).y
   if(full||preview){
     const visible=f.weather.bow>.066&&altitude>.043&&altitude<.615
     if(rainbow.hidden===visible)rainbow.hidden=!visible
   }
   if(now===last&&shift.target===lastTarget&&!full)return
   last=now;lastTarget=shift.target
   const name=timeName(now/60),text=clockFace(f.hour)
   $('shichen').textContent=name
   $('hour').textContent=text
   const next=nextHour(shift.target??f.hour)
   const label=skies.find(([h])=>h===next)[1]+' '+clockFace(next)
   $('clock').title='下一时辰 · '+label+'  Y / G'
   $('clock').setAttribute('aria-label',name+' '+text+'，切换到'+label)
   const h=altitude
   const symbol=h<-.052?'moon':h<.19?'dawn':'sun'
   if(symbol!==body){
     body=symbol;$('skyIcon').innerHTML=$('disk').innerHTML=icon(symbol)
   }
   if(!full&&!preview)return
   $('dial').textContent=text
   $('timeOfDay').textContent=name
   $('setHours').textContent=name+'  '+text+'  ›'
   $('look').textContent=h<0?'望月':'望日'
   $('passTime').textContent=f.timeFlow?'昼夜流转':'定格天时'
   $('flow').setAttribute('aria-pressed',String(f.timeFlow))
   $('rate').textContent='一昼夜 '+30/f.timeRate+' 分钟'
   $('rate').disabled=!f.timeFlow
   range.value=now;range.setAttribute('aria-valuetext',name+' '+text)
   const at=shift.target===null?now:minutes(shift.target)
   moments.forEach((button,i)=>{
     const selected=at===minutes(skies[i][0])
     if(button.getAttribute('aria-pressed')!==String(selected))button.setAttribute('aria-pressed',String(selected))
   })
 }
 function choose(i){
   pref.hour=i===undefined?shift.next(f):shift.choose(f,skies[i][0])
   update(true)
   return pref.hour
 }
 // Ease along the shorter arc, including crossings of the north bearing.
 // A manual turn or movement always takes precedence over this framing.
 function focus(dt){
   if(!aim)return
   if(f.look!==aim.yaw||f.pitch!==aim.pitch||f.speed>1||f.watch||f.film!==null||f.photo){
     aim=null;return
   }
   const t=Math.min(1,aim.time+=dt/aim.duration)
   const w=t*t*(3-2*t)
   f.look=aim.yaw=aim.fromX+aim.dx*w
   f.pitch=aim.pitch=aim.fromY+aim.dy*w
   if(f.gait.phase==='air')f.heading=f.look
   if(t===1)aim=null
 }
 function look(bow=false){
   const to=sunPath(bow?f.hour:shift.target??f.hour)
   if(to.y<0)to.negate()
   const x=bow?Math.atan2(-to.x,to.z):Math.atan2(to.x,-to.z)-.087
   const y=(bow?(.717-Math.asin(to.y))*.574:Math.asin(to.y)-.153)-(f.fp?.125:0)
   const fromX=f.look+f.orbitX,fromY=Math.min(1.26,Math.max(-1.43,f.pitch+f.orbitY))
   const dx=Math.atan2(Math.sin(x-fromX),Math.cos(x-fromX)),dy=y-fromY
   aim={fromX,fromY,yaw:f.look,pitch:f.pitch,dx,dy,time:0,duration:.37+.226*Math.hypot(dx,dy)}
   f.orbitX=f.orbitY=0;f.watch=false
   // Return control at rest after an explicit change of bearing.
   f.auto=false;f.speed=f.takeoff=f.boost=f.pulse=f.spin=f.roll=f.glide=0
   f.v.set(0,0,0);f.burst=10;f.skim=0
   f.restPose()
 }
 function toggle(){pref.timeFlow=f.timeFlow=!f.timeFlow;pref.hour=shift.target??f.hour}
 function rate(){pref.timeRate=f.timeRate=rates[(rates.indexOf(f.timeRate)+1)%rates.length]}
 range.oninput=()=>{shift.scrub(f,+range.value/60);pref.hour=f.hour;update(true)}
 range.onchange=save
 return {update,toggle,rate,look,focus,choose}
}
