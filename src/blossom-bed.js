import * as T from 'three'
import {seed} from './flora-shapes.js'

// A periodic twelve-metre square viewed from directly overhead. The channels
// carry petal coverage, lightness, contrasting blossoms and a leaf underlay.
// They are area averaged by the mip chain as individual heads get smaller.
export function bloomBed(){
 const n=512,mask=n-1,data=new Uint8Array(n*n*4)
 const r=seed(82365),tau=Math.PI*2
 const {sqrt,cos,sin}=Math
 for(let k=0;k<n*n;k++)data[4*k+3]=74+109*r()
 function plant(u,v,radius,angle,petals,brightness,accent){
    const s=sin(angle),c=cos(angle)
    const head=petals>0
    const width=head?.72+r()*.26:.18+r()*.234
    const edge=head?.827:.7
    const span=Math.ceil(radius+.5)
    for(let y=(v|0)-span;y<=(v|0)+span;y++)for(let x=(u|0)-span;x<=(u|0)+span;x++){
      const dx=(x-u)/radius,dy=(y-v)/radius
      const a=dx*c+dy*s,b=(dy*c-dx*s)/width
      const d2=a*a+b*b
      if(d2>1.)continue
      const i=4*((x&mask)+(y&mask)*n)
      if(head){
        if(d2>.462&&d2>edge+.17*cos(petals*Math.atan2(a,b)))continue
        data[i]=255
        data[i+1]=Math.min(255,brightness*(.887+.113*d2+.049*a))
        data[i+2]=d2<.042?147:accent
      }else data[i+3]=brightness*(1-.31*d2+.092*a)
    }
 }
 for(let i=0;i<18823;i++)plant(r()*n,r()*n,2.7+5*r(),tau*r(),0,105+144*r(),0)
 for(let j=0;j<617;j++){
   const a=r()*n,b=r()*n,spread=2.5+15*r()
   const count=4+Math.floor(21*r())
   const minority=r()<.088
   for(let i=0;i<count;i++){
     const d=spread*sqrt(r()),t=tau*r()
     plant(a+d*cos(t),b+d*sin(t),1.39+1.83*r(),t,6+(r()*5|0),186+68*r(),minority||r()<.043?255:0)
   }
 }
 const map=new T.DataTexture(data,n,n,T.RGBAFormat)
 map.generateMipmaps=true
 map.wrapS=map.wrapT=T.RepeatWrapping
 map.magFilter=T.LinearFilter
 map.minFilter=T.LinearMipmapLinearFilter
 map.anisotropy=4
 map.needsUpdate=true
 return map
}
