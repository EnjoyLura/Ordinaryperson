import {DataTexture,FloatType,RGBAFormat} from 'three'

// Each plant needs two unquantized texels (root and variant). Store persistent
// plots in small pages. Only page references change as the camera turns.
// A page never crosses a texture row, so new pages permit partial uploads.
export const pageSize=64
const width=2048,perRow=width/(2*pageSize)
export function plotPool(capacity,maxPlots){
 // At most one partially filled page per plot.
 const height=Math.ceil((Math.ceil(capacity/pageSize)+maxPlots)/perRow)
 const pages=height*perRow
 const data=new Float32Array(width*height*4)
 const texture=new DataTexture(data,width,height,RGBAFormat,FloatType)
 const free=Array.from({length:pages},(_,i)=>pages-1-i)
 // Bound the upload list when several plot changes take place offscreen.
 const pending=new Uint8Array(pages)
 texture.onUpdate=()=>pending.fill(0)
 const previous=[]
 function publish(plots){
   for(const plot of plots)plot.live=true
   for(const plot of previous){
     if(plot.live)continue
     const refs=plot.points
     for(let k=refs.length-2;k>=0;k-=2)free.push(refs[k])
     plot.points=null
   }
   previous.length=0
   let dirty=false
   for(const plot of plots){
     plot.live=false
     previous.push(plot)
     if(plot.points)continue
     const {plants}=plot
     const refs=plot.points=new Float32Array(2*Math.ceil(plants.length/(8*pageSize)))
     for(let k=0,start=0;k<refs.length;k+=2,start+=8*pageSize){
       const page=free.pop()
       const offset=page*8*pageSize
       const part=plants.subarray(start,start+8*pageSize)
       refs[k]=page;refs[k+1]=part.length/8
       data.set(part,offset)
       if(!pending[page]){
         texture.addUpdateRange(offset,8*pageSize)
         pending[page]=1
       }
     }
     dirty=true
   }
   if(dirty)texture.needsUpdate=true
 }
 return {texture,pages,publish,dispose(){previous.length=0;texture.dispose()}}
}
