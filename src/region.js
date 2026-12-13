import {places} from './flight.js'

export const distanceToSite=(p,i)=>Math.hypot(p.x-places[i][1],p.z-places[i][2])
export const reach=[
 ['归云川','长河出岫　白鹤相随'],
 ['照花原','草色连天　花开如织'],
 ['明镜湖','一湖晴雪　倒映千峰'],
 ['烟萝涧','飞瀑三折　落入松间'],
 ['万仞雪','云开雪脊　山接天光'],
 ['天外天','云海无垠　群峰浮玉'],
 ['桃溪渡','石桥横水　花落清溪'],
 ['青岚泽','山岚入水　碧波千顷'],
 ['流云间','穿云而过　风起衣襟'],
 ['无涯境','天地辽远　随心而往']
]

// Separate the name of the surrounding area from the much smaller
// discovery radius of a scenic point. A spatial margin and short dwell
// prevent alternating banners when flying along a boundary.
export function createRegions(){
 let current=-1,candidate=-1,wait=0,transit=-1
 const event={id:0,site:0,arrival:false}
 function update(p,step,journey){
   const jump=journey!==transit
   let nearest=0,distance=Infinity,ground=0,landDistance=Infinity
   for(let i=0;i<places.length;i++){
     const d=distanceToSite(p,i)
     if(d<distance){distance=d;nearest=i}
     if(i!==5&&d<landDistance){landDistance=d;ground=i}
   }
   const margin=jump?0:22
   if(!jump&&current>=0&&current<places.length&&current!==5&&
      distanceToSite(p,current)<landDistance+margin)ground=current
   const peaks=distanceToSite(p,4)<850+(current===4?margin:0)&&p.y>1100-(current===4?margin:0)
   const outer=p.y>1340+(current===5?-margin:margin)
   const clouds=p.y>835+(current===8||current===5?-margin:margin)
   const wild=landDistance>1950+(current===9?-margin:margin)
   const zone=peaks?4:outer?5:clouds?8:wild?9:ground
   if(zone!==candidate){candidate=zone;wait=0}
   wait+=step
   event.arrival=false
   if(jump||zone!==current&&wait>=.158){
     event.arrival=current!==-1
     current=zone
   }
   transit=journey
   event.id=current
   event.site=current<places.length?current:nearest
   return event
 }
 return update
}
