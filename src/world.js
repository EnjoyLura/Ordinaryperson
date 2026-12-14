export const N=2304, SPAN=9216
export const clamp=(v,a=0,b=1)=>v<a?a:v>b?b:v
export function ease(a,b,v){v=clamp((v-a)/(b-a));return v*v*(3-2*v)}
function pixels(img,channels){
  const c=document.createElement('canvas'); c.width=c.height=N
  const ctx=c.getContext('2d')
  ctx.drawImage(img,0,0)
  const rgba=ctx.getImageData(0,0,N,N).data
  // The GPU keeps its original textures. CPU planting needs only RGB
  // from the biome map and RG from the lighting map, at full precision.
  const mask=new Uint8Array(N*N*channels)
  for(let i=0,k=0;i<rgba.length;i+=4){
    mask[k++]=rgba[i];mask[k++]=rgba[i+1]
    if(channels===3)mask[k++]=rgba[i+2]
  }
  c.width=c.height=1
  return mask
}
export function decode(raw){
  const h=new Float32Array(N*N)
  for(let i=0;i<h.length;){
    let v=0
    for(let j=0;j<N;j++,i++){
      const p=raw[i]+256*raw[i+h.length];v=(v+((p>>1)^-(p&1)))&65535
      h[i]=v*.05-80
    }
  }
  return h
}
export function createWorld({'relief.bin':relief,...assets}){
  const heights=decode(relief), flora=pixels(assets['biomes.webp'],3), sun=pixels(assets['sun.webp'],2)
  // Most probes are in the original valley or its first reflection. Keep
  // the same mirrored coordinates while avoiding a modulus on that path.
  const fold=x=>{
    const u=Math.abs(x*.25+N/2)
    return N-Math.abs((u<N*2?u:u%(N*2))-N)
  }
  function height(x,z){return sample(fold(x),fold(z))}
  function sample(xx,zz){
    const i=Math.min(xx|0,N-2),j=Math.min(zz|0,N-2)
    const fx=xx-i,fz=zz-j,k=i+j*N
    return (heights[k]*(1-fx)+heights[k+1]*fx)*(1-fz)+(heights[k+N]*(1-fx)+heights[k+N+1]*fx)*fz
  }
  // Plant generation reads several channels at the same root.
  let lastX,lastZ,lastIndex
  function at(x,z){
    if(x!==lastX||z!==lastZ){
      lastX=x;lastZ=z
      lastIndex=Math.min(N-1,Math.round(fold(x)))+N*Math.min(N-1,Math.round(fold(z)))
    }
    return lastIndex
  }
  // Slope, tree lighting and outcrop orientation all use the same
  // four probes. Keep the signed differences for callers that need them.
  function slope(x,z,gradient){
    const xx=fold(x),zz=fold(z)
    const dx=sample(fold(x+3),zz)-sample(fold(x-3),zz)
    const dz=sample(xx,fold(z+3))-sample(xx,fold(z-3))
    if(gradient){gradient.x=dx;gradient.z=dz}
    return Math.sqrt(dx*dx+dz*dz)/6
  }
  return {assets,heights,height,slope,
    forest:(x,z)=>flora[3*at(x,z)]/255,
    flower:(x,z)=>flora[3*at(x,z)+1]/255,
    flowerHue:(x,z)=>flora[3*at(x,z)+2]/255,
    shade:(x,z)=>{const i=2*at(x,z);return sun[i]*(.43+.57*sun[i+1]/255)/255},
    ground:(x,z)=>Math.max(0,height(x,z))}
}
export const river=z=>190*Math.sin(4*Math.PI*z/4608)+100*Math.sin(8*Math.PI*z/4608-.5)+60*Math.sin(2*Math.PI*z/4608+.3)
