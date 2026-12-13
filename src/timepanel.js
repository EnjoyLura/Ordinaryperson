import {clockFace,nextHour,skies,sunPath,timeName,wrapHour} from './daylight.js'
import {icon} from './icons.js'

const $=name=>document.getElementById(name)
const rates=[1,3,10,30]
const minutes=h=>Math.round(wrapHour(h)*60)%1440
export function timePanel(f,pref,save){
 f.timeFlow=pref.timeFlow!==false
 f.timeRate=rates.includes(pref.timeRate)?pref.timeRate:1
 if(!f.timeFlow&&Number.isFinite(pref.hour))f.hour=wrapHour(pref.hour)
 let last=-1,body=''
 const range=$('scrub')
 $('moments').innerHTML=skies.map(([h,n],i)=>'<button data-act="moment" data-moment="'+i+'" aria-label="'+n+' '+clockFace(h)+'">'+n+'</button>').join('')
 const moments=[...$('moments').children]
 function update(full=false){
   const now=minutes(f.hour)
   if(now===last&&!full)return
   last=now
   const name=timeName(now/60),text=clockFace(f.hour)
   $('shichen').textContent=name
   $('hour').textContent=text
   const h=sunPath(f.hour).y
   const symbol=h<-.052?'moon':h<.19?'dawn':'sun'
   if(symbol!==body){
     body=symbol;$('skyIcon').innerHTML=$('disk').innerHTML=icon(symbol)
   }
   if(!full)return
   $('dial').textContent=text
   $('timeOfDay').textContent=name
   $('setHours').textContent=name+'  '+text+'  ›'
   $('look').textContent=h<0?'望月':'望日'
   $('passTime').textContent=f.timeFlow?'昼夜流转':'定格天时'
   $('flow').setAttribute('aria-pressed',String(f.timeFlow))
   $('rate').textContent='一昼夜 '+30/f.timeRate+' 分钟'
   $('rate').disabled=!f.timeFlow
   range.value=now;range.setAttribute('aria-valuetext',name+' '+text)
   moments.forEach((button,i)=>button.setAttribute('aria-pressed',String(now===minutes(skies[i][0]))))
 }
 function set(hour){
   f.hour=pref.hour=wrapHour(hour)
   update(true)
 }
 function look(){
   const to=sunPath(f.hour)
   if(to.y<0)to.negate()
   f.look=Math.atan2(to.x,-to.z)-.087
   if(!f.gait||f.gait.phase==='air')f.heading=f.look
   f.orbitX=f.orbitY=0;f.watch=false
   f.pitch=Math.asin(to.y)-.153-(f.fp?.125:0)
   // Return control at rest after an explicit change of bearing.
   f.auto=false;f.speed=f.takeoff=f.boost=f.pulse=f.spin=f.roll=f.glide=0
   f.v.set(0,0,0);f.burst=10;f.skim=0
   f.restPose()
 }
 function toggle(){pref.timeFlow=f.timeFlow=!f.timeFlow;pref.hour=f.hour}
 function rate(){pref.timeRate=f.timeRate=rates[(rates.indexOf(f.timeRate)+1)%rates.length]}
 range.oninput=()=>set(+range.value/60)
 range.onchange=save
 return {update,toggle,rate,look,advance:()=>set(nextHour(f.hour)),moment:i=>set(skies[i][0])}
}
