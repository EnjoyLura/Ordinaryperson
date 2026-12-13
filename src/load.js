import {createWorld} from './world.js'
export async function loadWorld(progress){
 const files=window.JIANYOU.assets,assets={},all=Object.keys(files).filter(n=>/\.(webp|bin|avif|png)$/.test(n))
 let num=0
 await Promise.all(all.map(async name=>{
   let url=files[name]
   if(name.endsWith('.bin')){
     const res=await fetch(url)
     assets[name]=new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream('deflate'))).arrayBuffer())
   }else {
     const img=new Image();img.src=url;await img.decode();assets[name]=img
   }
   progress(++num/all.length)
 }))
 return createWorld(assets)
}
