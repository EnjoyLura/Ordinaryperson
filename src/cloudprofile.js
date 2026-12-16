import {ease} from './world.js'

// A small number of world-space probes sample the same periodic RGBA
// volume and density thresholds as the two GPU marches. Do not read a GPU
// pixel back during flight or infer a cloud crossing from altitude alone.
export function cloudSampler(volume){
 const {data,width:n}=volume.image
 const tmp=new Float64Array(4)
 function lookup(x,y,z){
   x=x*n-.5;y=y*n-.5;z=z*n-.5
   let a=Math.floor(x),b=Math.floor(y),c=Math.floor(z)
   x-=a;y-=b;z-=c
   a=(a%n+n)%n;b=(b%n+n)%n;c=(c%n+n)%n
   const X=a===n-1?4-4*n:4,Y=b===n-1?(1-n)*4*n:4*n,Z=c===n-1?(1-n)*4*n*n:4*n*n
   const base=4*(a+n*(b+n*c))
   for(let j=0;j<4;j++){
     const i=base+j
     const low=(data[i]*(1-x)+data[i+X]*x)*(1-y)+(data[i+Y]*(1-x)+data[i+X+Y]*x)*y
     const high=(data[i+Z]*(1-x)+data[i+X+Z]*x)*(1-y)+(data[i+Y+Z]*(1-x)+data[i+X+Y+Z]*x)*y
     tmp[j]=(low*(1-z)+high*z)/255
   }
   return tmp
 }
 function lower(x,y,z,t,q,cover){
   const h=(y-674)/889
   if(h<-.11||h>1)return 0
   const dx=x-1500,dz=z+2550,west=x-1.65*t,north=z+.482*t
   const [r,g0,b,a]=lookup((west-1060)*.000138,y*.000206,(north-500)*.000138)
   const boundary=z+1147*(b-.493)-436*ease(-70,1441,x)
   const overcast=(1-ease(1480**2,3890**2,dx*dx+dz*dz))*(1-ease(-2940,-1009,boundary))
   const stratus=(1-ease(-4420,-2910,z))*(1-ease(.2,.71,h))
   const h0=h+(a-.47)*.27+(.5-r)*.115
   if(h0<=0)return 0
   const valley=1-ease(840,2200,Math.hypot(x-380,z+420))
   const dune=ease(-.03,.308,h0+.191*b+.151*a-.182)
   const shelf=overcast*(1-ease(.213,.68,h))*(.25+.75*dune)
   const profile=valley*.157+.361*(1-ease(0,.222,h0))+.359*h*h+
     .152*ease(-3390,-1480,z)*(1-dune)+.064*ease(-3130,-1420,z)*(1-ease(-710,406,z))
   let f=r+.131*(b-.5)+.331*overcast+.411*stratus+.316*shelf-profile-.657-.043*ease(-1570,821,z)
   const thermal=((x-112)/571)**2+((z-2617)/467)**2
   const thermalY=(h-.49+.171*(a-.5))/.195
   f=Math.max(f,.459+.411*(b-.5)+.255*(g0-.54)-.536*thermal-.51*thermalY*thermalY)
   const along=-.707107*(x-2450+z+3250),side=.707107*(x-2450-z-3250)
   const skirt=ease(32,234,along)*(1-ease(1310,2080,along))*
     (1-ease(109,564,Math.abs(side)+148*(b-.48)))
   const bank=.17+.21*(g0-.48)+.11*(a-.47)+.0049*(1208-y)
   f+=(Math.max(bank-.045,Math.min(bank+.147,f))-f)*skirt*ease(824,1039,y)
   const saddle=((along+84)/242)**2+(side/320)**2
   f=Math.min(f,.0062*(1066-y)+.584*saddle+.513*(g0-.47))
   if(cover>0){
     const sheet=.384+.83*(r-.5)+.27*(g0-.43)-2.54*(h0-.411)**2
     f+=Math.max(0,sheet-f)*cover
   }
   if(f<-.27)return 0
   const [u,v]=lookup(west*.00069+a*.057,y*.00069+a*.057,north*.00069+a*.057)
   f+=.338*(v-.486)+.182*(u-.5)
   if(f<.22){
     const [d,e]=lookup(west*.00236+.1+u*.11,y*.00236+t*.00072+u*.11,north*.00236+.4+u*.11)
     f+=.124*(e-.527)+.072*(d-.5)
     if(q){
       const [,g,,w]=lookup(west*.00671+d*.09,y*.00671+d*.09+t*.001,north*.00671+d*.09+.1)
       f+=.044*(g-.528)+.031*(w-.5)
     }
   }
   return ease(.008,.149,f)*ease(0,.13,h0)*(1-ease(.83,1,h))
 }
 function upper(x,y,z,t,q){
   const h=(y-1530)/1450
   if(h<=0||h>=1)return 0
   const X=x-2.13*t,Z=z+.659*t
   const open=ease(1630,2870,Math.hypot(x-1500,z+2550))
   const [r,,b,a]=lookup(.000093*X+.017,.000146*y+.17,.000101*Z+.51)
   let c=r+.22*a+.085*b-.824+.128*(open-1)+.022-.144*ease(-2850,-860,z)
   c-=.36*(1-ease(0,.231,h))+.257*h*h
   if(c<-.231)return 0
   const [u,v]=lookup(X*.00049+r*.079,y*.00049+r*.079,Z*.00049+r*.079)
   c+=.346*(v-.417)+.163*(u-.5)
   const h1=.17*u+t*.0004
   const [d,g,,e]=lookup(X*.00152+h1,y*.00152+h1,Z*.00152+h1)
   c+=.114*(g-.52)+.071*(e-.5)
   if(q&&Math.abs(c)<.177)c+=.048*(lookup(X*.004731+d*.117,y*.004731+d*.117,Z*.004731+d*.117)[1]-.57)
   return ease(.024,.159,c)*ease(0,.19,h)*(1-ease(.666,1,h))
 }
 return (x,y,z,t=0,q=1,cover=0)=>Math.max(lower(x,y,z,t,q,cover),upper(x,y,z,t,q))
}
