import * as T from 'three'
import {seed} from './flora-shapes.js'

// Tile of short turf under the taller, individually bent blades. Store
// height, folded-blade lighting, straw tint and occlusion. Each arc wraps
// at the seam. Its coverage is averaged down by mipmaps in the distance.
export function shortTurf(){
 const n=1024,m=n-1
 const texels=new Uint8Array(n*n*4)
 const random=seed(812553)
 const {cos,sin,PI}=Math
 for(let i=0;i<texels.length;i+=4){
   texels[i+1]=37+random()*52
   texels[i+2]=random()*116
   texels[i+3]=146
 }
 // Slightly overlapping whorls. Blades fan out and curl along one
 // prevailing wind, with random offsets around each crown.
 for(let b=0;b<1860;b++){
   const x=random()*n,y=random()*n
   const curl=.71*sin(2*PI*(x+y*2)/n)+.56*cos(2*PI*(y*5-x*3)/n)
   const dry=random()**2,tilt=.44+.48*random()
   for(let a=0;a<21;a++){
     const angle=2.39996*a+random()
     const bend=(random()-.5)*1.53
     const size=11+random()*24
     const dx=cos(angle),dy=sin(angle)
     const offset=random()*13,start=x+dx*offset,v=y+dy*offset
     const wide=.84+1.52*random(),lift=.48+.52*random()
     const warmth=188*dry+66*random(),shine=.86+.24*random()
     const direction=cos(curl),cross=sin(curl)
     for(let t=0;t<=1;t+=.74/size){
       const k=t*t*.82
       const h=120*lift*(1.91*t-.73*t*t)+26
       const cx=start+size*(dx*t*.76+(tilt*direction-bend*dy)*k)
       const cy=v+size*(dy*t*.76+(tilt*cross+bend*dx)*k)
       const radius=wide*(.67+.51*sin(t*3.8))*(1.-t**8)
       const w=Math.ceil(radius)
       for(let py=(cy|0)-w;py<=(cy|0)+w;py++)for(let px=(cx|0)-w;px<=(cx|0)+w;px++){
         const u=px-cx,z=py-cy
         if(u*u+z*z>radius*radius)continue
         const idx=4*((px&m)+(py&m)*n)
         if(texels[idx]>h)continue
         const facet=u*dy-z*dx>0?.9:1.07
         texels[idx]=h
         texels[idx+1]=Math.min(255,(69+115*t+24*lift)*shine*facet)
         texels[idx+2]=warmth
         texels[idx+3]=158+70*t
       }
     }
   }
 }
 // Self-occlusion follows the height of adjacent blades.
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
   const i=4*(x+y*n),h=texels[i]
   const neighbor=texels[((x-3&m)+(y-3&m)*n)*4]
   texels[i+3]=Math.max(40,texels[i+3]-Math.max(0,neighbor-h)*1.23)
 }
 const tex=new T.DataTexture(texels,n,n,T.RGBAFormat)
 tex.generateMipmaps=true
 tex.wrapS=tex.wrapT=T.RepeatWrapping
 tex.minFilter=T.LinearMipmapLinearFilter
 tex.magFilter=T.LinearFilter
 tex.anisotropy=8
 tex.needsUpdate=true
 return tex
}

export const shortCover=/*glsl*/`
uniform sampler2D turfLayer;
vec3 turfTint(vec3 albedo,vec3 p,vec3 n,float d){
 float mixIn=(1.-smoothstep(55.,188.,d))*smoothstep(.69,.945,n.y)
     *(1.-smoothstep(504.,720.,p.y))*smoothstep(.16,.83,p.y);
 vec2 q=p.xz/8.43;
 vec2 r=mat2(.8,.6,-.6,.8)*(q*1.268+vec2(.351,.787));
 vec2 dx=dFdx(q),dy=dFdy(q);
 if(mixIn<.001)return albedo;
 vec4 a=textureGrad(turfLayer,q,dx,dy);
 vec4 b=textureGrad(turfLayer,r,mat2(.8,.6,-.6,.8)*dx*1.268,mat2(.8,.6,-.6,.8)*dy*1.268);
 float selection=.43+.217*sin(p.x*.849+p.z*.52)+.15*sin(p.x*.312-p.z*.96);
 vec4 blade=mix(a,b,smoothstep(-.087,.16,selection-.5+(b.r-a.r)*.49));
 float level=clamp(.939+.618*(blade.g-.63)+.31*(blade.a-.77),.59,1.28);
 vec3 tint=vec3(.941,.996,.846)+vec3(.209,.047,.158)*(blade.b-.186);
 return albedo*mix(vec3(1.),tint*level,mixIn);
}
`
