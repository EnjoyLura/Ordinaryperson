import {createRegions,reach,distanceToSite as dist} from './region.js'
import {cameraInput,mouseLook} from './mouselook.js'
import {weathers} from './weather.js'
import {timePanel} from './timepanel.js'
import {clockFace,skies} from './daylight.js'
import {places} from './flight.js'
import {promenade,speeds} from './walk.js'
import {flightLimit} from './spirit.js'
import {icon} from './icons.js'
import {clamp} from './world.js'
import {audioEngine} from './audio.js'
import {recordingPanel} from './record-panel.js'

const maxBoost=flightLimit(1,1,1,0)
const $=id=>document.getElementById(id)
const storage='jianyou-sky-1'
const hide=(id,b)=>{const el=$(id);if(el.hidden!==b)el.hidden=b}
const write=(id,s)=>{if($(id).textContent!==String(s))$(id).textContent=s}
const touchHints=[['移动','左侧摇杆'],['转向俯仰','单指拖动空白处'],['保持航向环视','双指同向拖动'],['镜头远近','双指捏合或张开'],['落地 / 起飞','轻点落 / 飞'],['上升 / 下降','按住升 / 降'],['切换慢走','落地后轻点慢'],['冲刺 / 奔跑','按住冲 / 跑'],['御剑 / 遁光','轻点形态图标'],['直身悬浮','遁光时松开摇杆'],['下一时辰 / 天气','轻点时钟 / 天气'],['录屏 / 保存','轻点录像图标'],['山河图','轻点地名'],['留影 / 人像','轻点相机后选人像']]
const hints=[['前后左右','W A S D'],['转向俯仰','移动鼠标 / 方向键'],['环视 / 回望','右键拖动 / 按住 X'],['上升 / 下降','空格 / C'],['落地 / 起飞','Z / 空格'],['切换慢走','落地后按 Ctrl'],['冲刺 / 奔跑','按住 Shift'],['御剑 / 遁光','Q'],['自动前行 / 同行','R / E'],['山河图 / 伴飞','M / T'],['镜头远近 / 视角','滚轮 / V'],['留影 / 隐藏界面','P / H'],['留影时切换人像','Q'],['声音 / 全屏','K / F'],['下一时辰','Y 或 G'],['下一种天气','N'],['录屏 / 保存','F9'],['锁定 / 释放鼠标','单击 / Esc　切换 L']]
export function initUI(world,f,canvas,resize){
 let pref={autoLock:true,music:true,shake:true,volume:63,muted:false,quality:matchMedia('(pointer:coarse)').matches?0:1,visits:[0],paired:false}
 try{Object.assign(pref,JSON.parse(localStorage.getItem(storage)))}catch{}
 f.found=new Set(pref.visits);f.gold=!!pref.gold;f.paired=pref.paired;f.shake=pref.shake
 const keys=new Set(),joy={x:0,y:0},sound=audioEngine(pref,world)
 const contacts=new Map()
 let pinch=0
 function zoom(factor){
   if(f.photo)f.photo.fov=clamp(f.photo.fov*factor,f.photo.close?13:18,94)
   else f.zoom=clamp(f.zoom*factor,.59,f.zoomLimit())
 }
 function span(){
   const [a,b]=contacts.values()
   return a&&b?Math.hypot(a.x-b.x,a.y-b.y):0
 }
 let custom=null,panel='',hidden=false,paused=false,mapReady=false,selected=0,lastInteraction=performance.now(),timer,drag=null,stick=null
 const save=()=>{pref.visits=[...f.found];try{localStorage.setItem(storage,JSON.stringify(pref))}catch{}}
 const regions=createRegions()
 const touchMode=()=>matchMedia('(pointer:coarse)').matches||innerWidth<=690
 const runLabel=document.querySelector('[data-hold="Boost"]')
 const downLabel=document.querySelector('[data-hold="KeyC"]')
 const liftLabel=document.querySelector('[data-hold="Space"]')
 let lastPhase='',lastForm=null,lastSlow=false
 f.message=s=>toast(touchMode()?s.replace('按空格','轻点「飞」').replace('再次按 Z','轻点「停」'):s)
 function groundHUD(){
   const {phase,slow}=f.gait
   if(phase===lastPhase&&lastForm===f.light&&lastSlow===slow)return
   const walk=phase==='walk',landing=phase==='touch'||phase==='land',leaving=phase==='rise'
   const word=f.light?'遁光':'御剑'
   if(!walk&&(lastPhase==='walk'||lastPhase==='land'||lastPhase==='touch')){
     $('message').classList.remove('on')
   }
   if(walk&&lastPhase!=='walk'){
     toast(touchMode()?'轻点「慢」切换慢走　按住「跑」奔跑':'Ctrl 慢走　Shift 奔跑　空格起飞',2350)
   }
   lastPhase=phase;lastForm=f.light;lastSlow=slow
   write('styleName',walk?(slow?'慢走':'步行'):landing?'落地':leaving?'起飞':word)
   $('form').innerHTML=icon(f.light?'light':'blade')
   $('mode').title=walk?'起飞方式 · '+word+'　Q 切换':'切换飞行方式  Q'
   $('mode').setAttribute('aria-label',$('mode').title)
   const landingButton=$('landTouch')
   landingButton.dataset.act=walk?'slow':'land'
   landingButton.setAttribute('aria-label',walk?'慢走':landing?'取消落地':'落地行走')
   if(walk)landingButton.setAttribute('aria-pressed',String(slow))
   else landingButton.removeAttribute('aria-pressed')
   write('landTouch',walk?'慢':landing?'停':'落')
   runLabel.textContent=walk?'跑':'冲'
   runLabel.setAttribute('aria-label',walk?'奔跑':'冲刺')
   liftLabel.textContent=walk?'飞':'升'
   liftLabel.setAttribute('aria-label',walk?'起飞':'上升')
   hide('landTouch',leaving)
   downLabel.hidden=walk
   $('hud').classList.toggle('walking',walk)
   $('message').classList.toggle('groundNote',walk)
   write('resume',walk?'继续行走':'继续飞行')
   write('auto',walk?'自动行走　R':'乘风前行　R')
   hide('auto',!f.auto)
   $('stepsHint').innerHTML=walk?'<kbd>W A S D</kbd> 行走　<button data-act="slow"><kbd>Ctrl</kbd> '+(slow?'恢复步行':'慢走')+'</button>　<kbd>Shift</kbd> 奔跑　<kbd>空格</kbd> '+word+'起飞':
     '<kbd>W A S D</kbd> 飞行　<kbd>空格</kbd> 升　<kbd>C</kbd> 降　<kbd>Shift</kbd> 冲刺　<button data-act="land"><kbd>Z</kbd> '+(landing?'取消':'落地')+'</button>'
   hintsForLook()
 }
 const recorder=recordingPanel(canvas,sound,pref,save,()=>paused||panel==='menu'||panel==='map')
 const hours=timePanel(f,pref,save)
 const sky=f.weather
 sky.restore(pref.weather)
 const choices=$('weatherChoices')
 choices.innerHTML=weathers.map(({name,icon:key},index)=>
   '<button data-act="weather" data-weather="'+index+'"><i>'+icon(key)+'</i>'+name+'</button>').join('')
 let weatherId=-1,progress=-1
 function showWeather(){
   if(weatherId!==sky.index){
     weatherId=sky.index
     const {name,icon:key}=weathers[sky.index]
     $('weatherIcon').innerHTML=icon(key)
     write('weatherName',name)
     const next=weathers[(sky.index+1)%weathers.length].name
     $('weather').title='下一种天气 · '+next+'  N'
     $('weather').setAttribute('aria-label','当前天气为'+name+'，切换到'+next)
     for(const btn of choices.children)btn.setAttribute('aria-pressed',String(+btn.dataset.weather===sky.index))
   }
   const amount=Math.round(sky.progress*100)
   if(progress===amount)return
   progress=amount
   for(const el of [$('weather'),choices]){
     el.classList.toggle('changing',amount<100)
     el.style.setProperty('--turn',amount+'%')
   }
 }
 showWeather()
 const free=()=>!panel&&!f.photo&&f.film===null
 const pan=cameraInput(f)
 const mouse=mouseLook(canvas,pref,free,hintsForLook,live=>{
   pan.clear()
   if(!live){drag=null;f.watch=false}
 })
 function hintsForLook(){
   $('tips').lastElementChild.innerHTML='<i>'+icon('mouse')+'</i> '+mouse.hint+'　右键环视　<kbd>Q</kbd> '+(f.light?'御剑':'遁光')+'　<kbd>M</kbd> 山河图'
   canvas.style.cursor=pref.autoLock&&!f.photo?'crosshair':'grab'
 }
 function arrive(index){
   if(hidden||!free())return
   const banner=$('arrival')
   write('zoneName',reach[index][0]);write('verse',reach[index][1])
   banner.hidden=true
   void banner.offsetWidth
   banner.hidden=false
 }
 $('arrival').onanimationend=e=>{if(e.target===$('arrival'))hide('arrival',true)}
 function toast(text,duration=1860){
   if(hidden)return
   write('message',text);$('message').classList.add('on');clearTimeout(timer);timer=setTimeout(()=>$('message').classList.remove('on'),duration)
 }
 function reset(){
   pan.clear()
   keys.clear();drag=null;stick=null;f.watch=false;contacts.clear();pinch=0;joy.x=joy.y=0;$('joy').firstElementChild.style.transform=''
 }
 function sync(){
   $('portrait').textContent=f.photo?.close?'全景':'人像'
   hide('hud',!!panel||hidden||f.film!==null||!!f.photo)
   hide('panel',!panel);hide('menu',panel!=='menu');hide('map',panel!=='map')
   hide('hours',panel!=='hours')
   $('panel').classList.toggle('preview',panel==='hours')
   if(!free()){hide('arrival',true);mouse.suspend()}
   if(hidden)hide('arrival',true)
   hours.update(true)
   hide('cinema',f.film===null||!!panel||hidden);hide('photo',!f.photo||hidden||!!panel)
   hide('auto',!f.auto)
   $('sound').innerHTML=icon(pref.muted?'mute':'sound')
   groundHUD()
   write('quality',['流畅','精细','极致'][pref.quality]+'  ›')
   write('shake',pref.shake?'开':'关');write('music',pref.music?'开':'关');write('friend',f.paired?'结伴':'独行')
   write('fp',f.fp?'第一人称':'跟随');write('gold',f.found.size<8?'八景解锁金色':f.gold?'金色':'冰蓝')
   write('pause',paused?'继续':'暂停')
   write('lock',pref.autoLock?'开':'关')
   hintsForLook()
   $('volume').value=pref.volume
   if(hidden||panel||f.film!==null||f.photo)$('message').classList.remove('on')
   $('filmbar').classList.remove('hide')
   sound.sync()
 }
 function prepareMap(){
   if(mapReady)return
   const ctx=$('scroll').getContext('2d'),map=ctx.createImageData(768,768)
   const low=[86,131,116],high=[235,227,199],lake=[22,66,81],petal=[78,14,12]
   for(let i=0;i<768**2;i++){
     const x=(i%768-384)*12,z=(Math.floor(i/768)-384)*12,h=world.height(x,z)
     if(h<0){
       for(let j=0;j<3;j++)map.data[4*i+j]=lake[j]+h*.22
     }else{
       const amount=clamp((h/1480)**.6)
       const shade=clamp((world.height(x+12,z+12)-world.height(x-12,z-12))/61,-.59,.49)
       const slope=1+shade-world.forest(x,z)*.33,flower=world.flower(x,z),line=(h/113)%1<.04?17:0
       for(let j=0;j<3;j++)map.data[4*i+j]=(low[j]*(1-amount)+high[j]*amount)*slope+flower*petal[j]+line
     }
     map.data[4*i+3]=255
   }
   ctx.putImageData(map,0,0);mapReady=true
 }
 function showChart(){
   prepareMap()
   $('player').style.cssText='left:'+clamp(50+f.p.x/92.16,1,99)+'%;top:'+clamp(50+f.p.z/92.16,1,99)+'%;transform:rotate('+f.heading+'rad)'
   $('pins').innerHTML=places.map((p,i)=>'<button style="left:'+(50+p[1]/92.16)+'%;top:'+(50+p[2]/92.16)+'%" data-index="'+i+'" title="'+p[0]+'">'+(i+1)+'</button>').join('')
   $('list').innerHTML=places.map((p,i)=>'<button data-index="'+i+'"><span>'+(f.found.has(i)?'✓':'0'+(i+1))+'</span>'+p[0]+'</button>').join('')
   write('count','已游历 '+f.found.size+' / 8　'+(f.found.size<8?'集齐八景解锁金色尾迹':'金色尾迹已解锁'))
   select(selected)
 }
 function select(i){
   selected=i
   hide('airways',i!==5);hide('maptip',i===5);hide('stroll',i===5)
   write('maptip','轻点地图空白处可自选落点')

   if(i!==-2){custom=null;$('customPin')?.remove()}
   document.querySelectorAll('[data-index]').forEach(btn=>btn.classList.toggle('active',+btn.dataset.index===i))
   if(i===-2){
     write('desc','自选落点　'+Math.round(Math.hypot(custom[1]-f.p.x,custom[2]-f.p.z))+' m')
     write('mark','清除选点')
     return
   }
   write('desc',places[i][6]+'　'+Math.round(dist(f.p,i))+' m')
   write('mark',f.mark===i?'取消指引':'指引')
 }
 $('pins').addEventListener('click',e=>{
   if(e.target!==$('pins'))return
   const rect=$('chart').getBoundingClientRect(),x=clamp((e.clientX-rect.left)/rect.width),z=clamp((e.clientY-rect.top)/rect.height)
   custom=['随心游',9216*(x-.5),9216*(z-.5),-58,f.look,-.2]
   $('customPin')?.remove()
   const pin=document.createElement('span')
   pin.id='customPin';pin.style.cssText='left:'+x*100+'%;top:'+z*100+'%'
   $('pins').appendChild(pin)
   select(-2)
 })
 function take(){
   if(f.film!==null)f.stop()
   paused=false;panel='';hidden=false;sync();mouse.restore()
 }
 function action(a,button){
   lastInteraction=performance.now()
   sound.start()
   if(a==='record'){recorder.toggle();return}
   if(a==='captureQuality'){recorder.cycle();return}
   if(a==='next'||a==='moment'){
     const t=hours.choose(a==='moment'?+button.dataset.moment:undefined)
     save()
     if(!panel&&!hidden&&f.film===null&&!f.photo)
       toast('天时流转　·　'+skies.find(([h])=>h===t)[1]+'　'+clockFace(t),1600)
     return
   }
   if(a==='weather'){
     const index=button?.dataset.weather
     if(sky.choose(index===undefined?undefined:+index)){
       pref.weather=sky.index
       showWeather();save()
       if(index===undefined&&!panel&&!hidden&&f.film===null&&!f.photo)toast('天色渐变　·　'+weathers[sky.index].name,1460)
     }
     return
   }
   if(a!=='mode')sound.cue('select')
   switch(a){
     case 'hours':
       if(f.film!==null)take()
       f.photo=null;hidden=false;reset()
       panel=panel==='hours'?'':'hours'
       break
     case 'flow':hours.toggle();break
     case 'rate':hours.rate();break
     case 'look':hours.look();break
     case 'rainbow':hours.look(true);panel='';break
     case 'lock':pref.autoLock=!pref.autoLock;mouse.preference();break
     case 'menu':case 'map':
       if(a==='map'&&f.film!==null)take()
       if(a==='map')f.photo=null
       panel=panel===a?'':a;hidden=false;reset();if(panel==='map'){selected=f.mark>=0?f.mark:lastZone;custom=null;showChart()}
       break
     case 'back':
       if(panel)panel=''
       else if(f.photo)f.photo=null
       else if(hidden)hidden=false
       else if(f.film!==null)take()
       else panel='menu'
       reset();break
     case 'mark':if(selected===-2){select(lastZone);break}f.mark=f.mark===selected?-1:selected;panel='';break
     case 'slow':
       if(f.toggleSlow()){
         groundHUD()
         toast(f.gait.slow?'慢走':'恢复步行',940)
       }
       break
     case 'land':
       if(f.film!==null)take()
       f.land();break
     case 'stroll':
       if(!f.stroll(selected,custom)){
         write('maptip','此处难以落脚，请选更平缓的岸边')
         return
       }
       panel='';reset();f.mark=-1;break
     case 'go':
       f.jump(selected,custom);panel='';reset();f.mark=-1;break
     case 'skim':
     case 'rise':{
       f.airway(a);panel='';reset();f.mark=-1
       const touch=matchMedia('(pointer:coarse)').matches
       if(a==='skim')toast(touch?'按住「冲」掠过云海':'按住 Shift 掠云　按住 X 回望',2560)
       else toast(touch?'按住「升」和「冲」穿云':'按住空格和 Shift 穿云',2560)
       break
     }
     case 'tour':
       if(f.film!==null&&!panel){take();return}
       panel='';hidden=false;paused=false;reset();f.begin();break
     case 'pause':if(f.film!==null)paused=!paused;break
     case 'take':take();break
     case 'mode':
       if(f.film!==null)take()
       f.light=!f.light;sound.cue('change',f.light)
       if(f.gait.phase==='walk')toast('起飞方式　'+(f.light?'遁光':'御剑'),1240)
       break
     case 'photo':
       if(f.film!==null)take()
       if(f.photo)f.photo=null
       else {
         const rear=f.rear>.001&&!f.fp
         const walking=f.gait.phase==='walk'
         f.fp=false;hidden=false
         f.photo={yaw:rear?f.viewYaw:f.look+f.orbitX,pitch:rear?f.viewAngle:f.pitch+f.orbitY,
           dist:rear?f.viewDistance:walking?(3.57+.33*f.runView)*f.distanceZoom:6*f.zoom,
           footOffset:.202*f.gait.weight,fov:walking?54.5+2.6*f.runView:49,hide:false}
       }
       reset();break
     case 'portrait':f.portrait();break
     case 'model':if(f.photo)f.photo.hide=!f.photo.hide;break
     case 'save':{
       const anchor=document.createElement('a')
       anchor.download='剑游-'+$('loc').textContent+'-'+Date.now()+'.png'
       anchor.href=canvas.toDataURL('image/png');anchor.click();toast('已保存留影');break
     }
     case 'audio':pref.muted=!pref.muted;break
     case 'auto':f.auto=!f.auto;break
     case 'quality':pref.quality=(pref.quality+1)%3;resize(pref.quality);break
     case 'shake':f.shake=pref.shake=!pref.shake;break
     case 'friend':f.paired=pref.paired=!f.paired;break
     case 'fp':f.fp=!f.fp;break
     case 'music':pref.music=!pref.music;break
     case 'gold':if(f.found.size===8)f.gold=pref.gold=!f.gold;break
     case 'hide':hidden=!hidden;break
     case 'full':(document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen?.())?.catch(()=>toast('当前浏览器不支持全屏'));break
   }
   sync();save();mouse.restore()
   if(['go','land','stroll','mode','auto','fp','take','rise','skim'].includes(a)&&!drag&&!f.watch)mouse.key()
 }
 document.querySelectorAll('[data-icon]').forEach(i=>i.innerHTML=icon(i.dataset.icon))
 $('controls').innerHTML=(matchMedia('(pointer:coarse)').matches?touchHints:hints).map(([a,b])=>'<div><span>'+a+'</span><b>'+b+'</b></div>').join('')
 $('volume').oninput=e=>{pref.volume=+e.target.value;pref.muted=false;$('sound').innerHTML=icon('sound');sound.sync();save()}
 // A multi-touch fling can suppress Chromium's next compatibility click
 // even when the tap's pointerdown and pointerup both reached the button.
 // Let native activation win, and recover only that same short, still tap.
 const tapped=new WeakMap(),downs=new Map()
 document.addEventListener('pointerdown',ev=>{
   if(ev.pointerType!=='touch')return
   const el=ev.target.closest('button[data-act],button[data-index]')
   if(el)downs.set(ev.pointerId,{el,x:ev.clientX,y:ev.clientY,time:ev.timeStamp,id:ev.pointerId})
 })
 document.addEventListener('pointercancel',ev=>downs.delete(ev.pointerId))
 document.addEventListener('pointermove',ev=>{
   const p=downs.get(ev.pointerId)
   if(p&&Math.hypot(p.x-ev.clientX,p.y-ev.clientY)>12)downs.delete(p.id)
 })
 document.addEventListener('pointerup',ev=>{
   const p=downs.get(ev.pointerId)
   downs.delete(ev.pointerId)
   if(!p||ev.timeStamp-p.time>610||Math.hypot(p.x-ev.clientX,p.y-ev.clientY)>12)return
   const el=p.el
   tapped.set(el,p)
   setTimeout(()=>{
     if(p.delivered||tapped.get(el)!==p||!el.contains(document.elementFromPoint(p.x,p.y)))return
     p.replayed=true
     el.click()
   },96)
 })
 document.addEventListener('click',ev=>{
   const el=ev.target.closest('button')
   const p=el&&tapped.get(el)
   if(p&&ev.isTrusted&&ev.detail&&ev.timeStamp-p.time<1100&&ev.pointerType!=='mouse'&&
     (!ev.pointerId||ev.pointerId===p.id)){
     if(p.replayed)return
     p.delivered=true
   }
   if(el){el.blur();if(el.dataset.act)action(el.dataset.act,el);if(el.dataset.index!==undefined)select(+el.dataset.index)}
   if(ev.target===$('panel'))action('back')
 })
 const actions={F9:'record',KeyN:'weather',KeyZ:'land',KeyY:'next',KeyG:'next',KeyT:'tour',KeyM:'map',Escape:'back',KeyP:'photo',KeyF:'full',KeyK:'audio',KeyR:'auto',KeyE:'friend',KeyQ:'mode',KeyV:'fp',KeyH:'hide',KeyB:'pause'}
 const moves='KeyW KeyS KeyA KeyD Space ShiftLeft ShiftRight ControlLeft ControlRight KeyC KeyX ArrowUp ArrowDown ArrowLeft ArrowRight'.split(' ')
 window.addEventListener('keydown',e=>{
   const k=e.code
   const ctrl=k==='ControlLeft'||k==='ControlRight'
   if(e.altKey||e.metaKey||e.ctrlKey&&!ctrl&&!(free()&&f.gait.phase==='walk'&&moves.includes(k)))return
   if(e.target.type==='range'&&(k.startsWith('Arrow')||k==='Home'||k==='End'))return
   if(k==='KeyL'&&free()){
     e.preventDefault()
     if(!e.repeat)mouse.toggle()
     return
   }
   if(!moves.includes(k)&&!actions[k]&&k!=='Enter')return
   e.preventDefault();if(e.repeat)return
   sound.start()
   if(k==='F9'){action('record');return}
   if(actions[k]==='next'||actions[k]==='weather'){
     if(!panel||panel==='hours')action(actions[k])
     return
   }
   if(panel&&!['Escape','KeyM','KeyK'].includes(k))return
   if(f.photo){
     if(k==='Enter')action('save')
     if(['KeyP','KeyH','KeyK','Escape','KeyF','KeyM'].includes(k))action(actions[k])
     if(k==='KeyV')action('model')
     if(k==='KeyQ')action('portrait')
     return
   }
   if(moves.includes(k)){
     if(f.film!==null)take()
     if(!drag&&!f.watch)mouse.key()
     // Ctrl descends in flight. Only a new press after touchdown
     // toggles walking pace, and that press must not descend on lift.
     if(ctrl&&f.gait.phase==='walk'){action('slow');return}
     if(k==='KeyS'){f.auto=false;hide('auto',true)}
     if(k==='Space'&&f.gait.phase==='walk')f.land()
     keys.add(k)
   }else if(actions[k])action(actions[k])
 })
 window.addEventListener('keyup',e=>keys.delete(e.code))
 window.addEventListener('blur',()=>{reset();mouse.suspend()})
 document.addEventListener('visibilitychange',()=>{reset();if(document.hidden)sound.suspend();else sound.resume()})
 canvas.addEventListener('pointerdown',e=>{
   sound.start();lastInteraction=performance.now()
   if(f.film!==null){$('filmbar').classList.remove('hide');return}
   if(e.pointerType==='mouse'&&e.button===0&&!f.photo)mouse.click()
   // Native pointer lock and element capture are mutually exclusive.
   // Window-level mouse listeners cover the unlocked fallback as well.
   if(e.pointerType!=='mouse')canvas.setPointerCapture(e.pointerId)
   const side=!f.photo&&!f.fp&&e.button===2
   f.watch=side
   if(side){pan.clear();f.recenter=false}
   drag={id:e.pointerId,x:e.clientX,y:e.clientY,side}
   if(e.pointerType==='touch'){
     contacts.set(e.pointerId,drag)
     pinch=span()
     if(contacts.size>1&&!f.photo&&!f.fp){f.watch=true;f.recenter=false}
   }
 })
 window.addEventListener('pointermove',e=>{
   if(f.film!==null){lastInteraction=performance.now();$('filmbar').classList.remove('hide')}
   if(mouse.locked()){
     if(!free())return
     pan.locked(e.movementX,e.movementY,e.timeStamp,innerWidth,innerHeight)
     return
   }
   if(contacts.size>=2&&contacts.has(e.pointerId)){
     const finger=contacts.get(e.pointerId)
     // Averaging each contact's delta yields the change of centroid. A
     // symmetric pinch changes distance without slewing the camera.
     if(f.watch)pan.move((e.clientX-finger.x)*.00421,(finger.y-e.clientY)*.00348,true)
     finger.x=e.clientX;finger.y=e.clientY
     const separation=span()
     if(separation>6&&pinch>6)zoom(pinch/separation)
     pinch=separation
     return
   }
   if(drag&&drag.id===e.pointerId){
     const k=e.pointerType==='touch'?.0056:.0038
     if(drag.side)pan.move((e.clientX-drag.x)*.00625,(drag.y-e.clientY)*.00481,true)
     else pan.move((e.clientX-drag.x)*k,(drag.y-e.clientY)*k*.82)
     drag.x=e.clientX;drag.y=e.clientY
   }
   if(stick&&stick.id===e.pointerId){
     let dx=e.clientX-stick.x,dy=e.clientY-stick.y,d=Math.max(37,Math.hypot(dx,dy))
     joy.x=dx/d;joy.y=-dy/d
     $('joy').firstElementChild.style.transform='translate('+joy.x*37+'px,'+(-joy.y*37)+'px)'
   }
 })
 for(const ev of ['pointerup','pointercancel','lostpointercapture'])window.addEventListener(ev,e=>{
   if(contacts.delete(e.pointerId)&&contacts.size<2){f.watch=false;pinch=0}
   if(drag?.id===e.pointerId){drag=contacts.values().next().value||null;f.watch=false}
   if(stick?.id===e.pointerId){stick=null;joy.x=joy.y=0;$('joy').firstElementChild.style.transform=''}
   if(e.target.dataset?.hold)keys.delete(e.target.dataset.hold)
 })
 $('joy').onpointerdown=e=>{
   $('joy').setPointerCapture(e.pointerId);stick={id:e.pointerId,x:e.clientX,y:e.clientY}
   sound.start()
 }
 document.querySelectorAll('[data-hold]').forEach(el=>el.onpointerdown=e=>{
   sound.start();el.setPointerCapture(e.pointerId)
   el.onlostpointercapture=()=>keys.delete(el.dataset.hold)
   if(el.dataset.hold==='Space'&&f.gait.phase==='walk')f.land()
   keys.add(el.dataset.hold)
 })
 canvas.onwheel=e=>{
   zoom(Math.exp(clamp(e.deltaY,-333,333)*.00092))
 }
 canvas.oncontextmenu=e=>e.preventDefault()
 canvas.ondblclick=e=>{if(e.button===0&&!pref.autoLock&&free()&&!mouse.locked())mouse.toggle()}
 let degrees=0,tick='',lastZone=0,lastSpeed=0,prevBurst=10
 for(let i=-72;i<144;i++){
   const x=i*20
   tick+='<i style="left:'+x+'px;height:'+(i%3===0?9:4)+'px"></i>'
   if(i%9===0)tick+='<b style="left:'+x+'px">'+['北','东北','东','东南','南','西南','西','西北'][(i/9+8)%8]+'</b>'
 }
 $('ticks').innerHTML=tick;$('ticks').style.width='4320px'
 function ui(dt){
   const now=performance.now()
   showWeather()
   hours.update(false,panel==='hours')
   sound.update(f,dt,!!panel||paused||!!f.photo,panel==='hours')
   recorder.frame(now)
   if(panel||f.photo)return
   if(f.burst<prevBurst&&f.burst<.08&&!paused)sound.cue('dash')
   prevBurst=f.burst
   if(f.film!==null){
     const c=Math.floor(f.film)
     write('time','00:'+String(Math.min(59,c)).padStart(2,'0')+' / 01:00')
     $('filmbar').firstElementChild.style.width=f.film/60*100+'%'
     $('filmbar').classList.toggle('hide',!paused&&now-lastInteraction>3100)
     if(f.film>=60){take();toast('自在飞行')}
     return
   }
   groundHUD()
   const zone=regions(f.p,dt,f.transit)
   lastZone=zone.site
   write('loc',reach[zone.id][0])
   if(zone.arrival)arrive(zone.id)
   const mana=Math.ceil(f.spirit)
   if($('mana').textContent!==String(mana)){
     write('mana',mana);$('spirit').setAttribute('aria-valuenow',mana)
   }
   const reserve=$('spirit')
   reserve.style.setProperty('--power',f.spirit.toFixed(2)+'%')
   reserve.classList.toggle('recover',!f.takeoff&&f.spirit<99.99&&f.rest>.43)
   reserve.classList.toggle('low',f.spirit<15||f.resting)

   const onFoot=f.gait.phase==='walk'
   places.forEach((a,i)=>{
     // The lake and the high peaks have separate aerial and dry starts.
     // Reaching either counts once in the same travel journal.
     const path=onFoot&&promenade[i]
     const walked=path&&Math.hypot(f.p.x-path[0],f.p.z-path[1])<54
     const visited=dist(f.p,i)<(i===5?470:215)&&
       Math.abs(f.p.y-(a[3]>0?a[3]:world.ground(a[1],a[2])-a[3]))<(i===5?410:270)
     if(walked||visited){
       if(!f.found.has(i)){
         f.found.add(i);save();sound.cue('visit')
         if(f.found.size===8)toast('八景已齐 · 金色尾迹已解锁',3600)
         else if(!zone.arrival)toast('山河留印 · '+a[0])
       }
       if(f.mark===i)f.mark=-1
     }
   })
   write('score',f.found.size+' / 8')
   if(onFoot)write('styleName',f.gait.hurry&&f.speed>.18?'奔跑':f.gait.slow?'慢走':'步行')
   write('velocity',onFoot&&f.speed>.05?f.speed.toFixed(1):Math.round(f.speed));write('elevation',Math.round(f.p.y))
   const meter=$('meter'),dash=(15+85*clamp(f.speed/(onFoot?speeds.run:maxBoost)))+' 100'
   if(meter.getAttribute('stroke-dasharray')!==dash)meter.setAttribute('stroke-dasharray',dash)
   degrees=((onFoot?f.look:f.heading)*180/Math.PI%360+360)%360
   $('ticks').style.transform='translateX('+(-4*degrees)+'px)'
   if(f.speed>6||onFoot&&f.speed>.22)lastSpeed=now
   $('hud').classList.toggle('flying',f.speed>6||lastSpeed>0&&now-lastSpeed<1450)
   hide('guide',f.mark<0)
   if(f.mark>=0){
     const a=places[f.mark],dir=Math.atan2(a[1]-f.p.x,f.p.z-a[2])-f.look
     const u=Math.atan2(Math.sin(dir),Math.cos(dir))
     $('guide').style.left=clamp(50+u*44,10,90)+'%'
     const label=$('guide').lastElementChild,text=a[0]+' · '+Math.round(dist(f.p,f.mark))+' m'+(a[3]>f.p.y+270?' ↑':f.p.y>Math.max(0,a[3])+380?' ↓':'')
     if(label.textContent!==text)label.textContent=text
   }
 }
 addEventListener('resize',()=>resize(pref.quality))
 sync();resize(pref.quality)
 return {keys,joy,ui,pref,pan,prepareMap,focus:hours.focus,
   get destination(){return panel==='map'?(custom||places[selected]):null},
   get halt(){return paused||!!panel},get preview(){return panel==='hours'},get photo(){return !!f.photo}}
}
