export const N=2304, SPAN=9216
export const clamp=(v,a=0,b=1)=>v<a?a:v>b?b:v
export function ease(a,b,v){v=clamp((v-a)/(b-a));return v*v*(3-2*v)}
function pixels(img){
  const c=document.createElement('canvas'); c.width=c.height=N
  const ctx=c.getContext('2d')
  ctx.drawImage(img,0,0);return ctx.getImageData(0,0,N,N).data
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
export function createWorld(assets){
  const heights=decode(assets['relief.bin']), flora=pixels(assets['biomes.webp']), sun=pixels(assets['sun.webp'])
  const fold=x=>N-Math.abs(Math.abs(x*.25+N/2)%(N*2)-N)
  function height(x,z){
    const xx=fold(x),zz=fold(z),i=Math.min(xx|0,N-2),j=Math.min(zz|0,N-2)
    const fx=xx-i,fz=zz-j,k=i+j*N
    return (heights[k]*(1-fx)+heights[k+1]*fx)*(1-fz)+(heights[k+N]*(1-fx)+heights[k+N+1]*fx)*fz
  }
  const at=(x,z)=>4*(Math.min(N-1,Math.round(fold(x)))+N*Math.min(N-1,Math.round(fold(z))))
  function slope(x,z){
    const a=height(x-3,z)-height(x+3,z),b=height(x,z-3)-height(x,z+3)
    return Math.sqrt(a*a+b*b)/6
  }
  return {assets,heights,height,slope,
    forest:(x,z)=>flora[at(x,z)]/255,
    flower:(x,z)=>flora[at(x,z)+1]/255,
    flowerHue:(x,z)=>flora[at(x,z)+2]/255,
    shade:(x,z)=>{const i=at(x,z);return sun[i]*(.43+.57*sun[i+1]/255)/255},
    ground:(x,z)=>Math.max(0,height(x,z))}
}
export const river=z=>190*Math.sin(4*Math.PI*z/4608)+100*Math.sin(8*Math.PI*z/4608-.5)+60*Math.sin(2*Math.PI*z/4608+.3)
