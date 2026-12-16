import * as T from 'three'
import {depthPrime} from './visibility.js'
import {createLanternGlow,hooks,lanternLight,approach} from './lanterns.js'
import {aerial,brokenLight} from './air.js'
import {contact,cast,footShade} from './shadows.js'
import {seed} from './flora-shapes.js'
import {cx,cz,bearing,span,rise,spring,deck,platform,pavilion} from './crossing.js'

// All pieces share a local frame and one material. Fine mouldings go into
// a separate draw range so the whole valley doesn't pay for nearby detail.
const vertex=/*glsl*/`
invariant gl_Position;
attribute vec4 paint;
uniform float tm;
varying vec3 wp,nor,p;
varying vec4 glaze;
void main(){
  p=position;glaze=paint;
  if(paint.w>4.){
    vec2 gust=vec2(sin(tm*1.83+p.x*.44)+.45*sin(tm*3.4),cos(tm*2.17+p.z));
    p.xz+=(paint.w-4.)*(gust+vec2(.78,.26))*.12;
  }
  wp=(modelMatrix*vec4(p,1.)).xyz;
  nor=mat3(modelMatrix)*normal;
  gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
}`
const clipBridge=/*glsl*/`
  if(cameraPosition.y<0.&&wp.y<-.01)discard;
  // A low, sideways orbit often runs exactly through a baluster.
  // Open the foreground rail on that side only. Preserve the sill,
  // opposite row and the full geometry in the shadow and reflection passes.
  if(solePoints[0].w>.28&&abs(p.z)>2.05&&cameraPosition.y>.0){
    vec3 arm=cameraPosition-rider-vec3(0.,1.,0.);
    vec3 rel=wp-rider-vec3(0.,1.,0.);
    float zEye=dot(cameraPosition.xz-vec2(${cx},${cz}.),vec2(${-Math.sin(bearing)},${Math.cos(bearing)}));
    float deckY=p.x<21.?8.35+3.96*cos(.09817477*min(32.,abs(p.x))):${platform};
    if(p.y>deckY+.184&&zEye*sign(p.z)>2.12&&dot(rel,arm)>0.&&
        length(rel-arm*clamp(dot(rel,arm)/max(.001,dot(arm,arm)),.0,1.))<2.91)discard;
  }
`
const bridgeDepth=/*glsl*/`
uniform vec3 rider;
uniform vec4 solePoints[4];
varying vec3 wp,p;
void main(){
  ${clipBridge}
  gl_FragColor=vec4(1.);
}
`
const fragment=/*glsl*/`
${aerial}
${brokenLight}
${contact}
${footShade}
${lanternLight}
uniform vec3 rider;
uniform float tm;
uniform sampler2D weather,cliff,farmland;
uniform float uCaster;
varying vec3 wp,nor,p;
varying vec4 glaze;
float salt(vec2 p){
  vec3 r=fract(p.xyx*vec3(.1031,.11369,.13787));
  r+=dot(r,r.yzx+19.19);
  return fract((r.x+r.y)*r.z);
}
void main(){
  if(uCaster>.5){gl_FragColor=vec4(1.);return;}
  ${clipBridge}
  vec3 n=normalize(nor)*(gl_FrontFacing?1.:-1.);
  vec3 sun=uSun;
  vec3 view=normalize(cameraPosition-wp);
  vec3 c=glaze.rgb;
  float kind=glaze.w;
  float d=length(cameraPosition-wp);
  float shade=.22+.78*contactShadow(wp,.000254);
  float basin=texture2D(weather,(wp.xz+4610.)/9216.).r;
  float key=shade*sunVisibility(wp)*(.29+.71*basin);
  float stone=1.-step(1.5,kind);
  if(stone>.5){
    vec2 coord=abs(n.y)>.61?p.xz:p.xy+vec2(.58,.109)*p.z;
    vec3 grit=texture2D(cliff,coord*vec2(.224,.27)).rgb;
    float lichen=texture2D(farmland,coord*vec2(.173,.37)).g;
    if(kind>.5){
      vec2 q=p.xy/vec2(1.215,.473);
      q.x+=.5*mod(floor(q.y),2.)+.213;
      vec2 hw=.5-abs(fract(q)-.5);
      float joint=min(hw.x*2.53,hw.y);
      float a=min(.32,fwidth(q.y));
      float seam=smoothstep(.019-a*.5,.036+a*.5,joint);
      c*=mix(.51+.52*seam,1.,smoothstep(.15,.5,a));
      c*=.84+.31*salt(floor(q));
      float arcade=length(vec2(p.x/16.82,(p.y+.72)/11.726));
      c*=.8+.2*smoothstep(.993,1.053,arcade);
    }
    c*=mix(vec3(1.),vec3(.52,.694,.437),smoothstep(.39,.573,lichen+.153*(1.-smoothstep(1.,4.,wp.y))));
    c*=.543+grit*1.21;
    c*=.54+.46*smoothstep(.1,1.46,wp.y+.21*grit.r);
    c*=.69+.31*smoothstep(1.,3.23,abs(p.z))+.14*max(0.,n.y);
  }else{
    float grain=texture2D(cliff,vec2(.46*dot(p.xz,vec2(.93,1.17)),.073*p.y)).r;
    c*=.842+.41*grain;
  }
  if(weatherSurface.y>0.&&kind<2.5){
    float powder=smoothstep(.36,.93,n.y)*smoothstep(.6,3.62,wp.y);
    c=mix(c,vec3(.745,.846,.937),weatherSurface.y*powder*.81);
  }
  float bounce=.41+.59*smoothstep(-.9,.38,n.y);
  vec3 ambient=vec3(.321,.435,.606)*bounce+vec3(.106,.122,.13);
  vec3 diffuse=max(0.,dot(sun,n))*vec3(1.265,1.12,.937)*key;
  float shine=pow(max(dot(n,normalize(view+sun)),0.),31.)*key;
  vec3 finalColor=c*(ambient*skyFill+diffuse*keyLight)+keyLight*shine*mix(vec3(.17),vec3(.046),stone);
  if(weatherSurface.x>0.){
    float wet=weatherSurface.x*max(0.,n.y);
    float rim=1.-clamp(dot(n,view),.0,1.);
    finalColor*=1.-.217*wet;
    finalColor+=skyFill*wet*(.014+.139*rim*rim*rim);
  }
  finalColor+=c*warmStone(wp,n,tm);
  finalColor*=bootShade(wp);
  if(kind>2.5&&kind<3.5)finalColor+=c*(1.18+2.173*lampPower(tm));
  gl_FragColor=vec4(atmosphere(finalColor,wp),1.);
}`
const tau=Math.PI*2
const V=(x,y,z)=>new T.Vector3(x,y,z)
const pigment=(hex,surface=0,value=1)=>[...new T.Color(hex).multiplyScalar(value).toArray(),surface]
const mod=(col,amount)=>col.map((a,i)=>i<3?a*amount:a)
const granite=pigment(0x99978d,1),slate=pigment(0x768186),bone=pigment(0xd7ceae)
const pale=pigment(0xbebcae),ochre=pigment(0xaf4730,2),vermilion=pigment(0xc84b2d,2)
const cedar=pigment(0x542e28,2),ink=pigment(0x213c45,2),tile=pigment(0x44656d,2)
const chine=pigment(0x6c999b,2),brass=pigment(0xe8b456,2),glass=pigment(0xf36c26,3)
const jade=pigment(0x24948b,2),clasp=pigment(0x123d40,2)

function works(){
 const pos=[],tint=[]
 function tri(a,b,c,paint){
   pos.push(...a,...b,...c)
   tint.push(...paint,...paint,...paint)
 }
 function square(a,b,c,d,paint){
   tri(a,b,c,paint);tri(c,d,a,paint)
 }
 function block(x,y,z,w,h,d,paint){
   const xl=x-w/2,xr=x+w/2,zb=z-d/2,zf=z+d/2,lo=y-h/2,hi=y+h/2
   const a=[xl,lo,zb],b=[xr,lo,zb],c=[xr,lo,zf],d0=[xl,lo,zf]
   const e=[xl,hi,zb],f=[xr,hi,zb],g=[xr,hi,zf],k=[xl,hi,zf]
   square(a,b,c,d0,paint);square(e,f,g,k,paint)
   square(a,e,f,b,paint);square(b,f,g,c,paint)
   square(c,g,k,d0,paint);square(d0,k,e,a,paint)
 }
 function rod(a,b,r,paint,r2=r,steps=8){
   const axis=V(...b).sub(V(...a)).normalize()
   const u=axis.clone().cross(Math.abs(axis.z)<.913?V(0,0,1):V(1,0,0)).normalize()
   const v=u.clone().cross(axis)
   function at(i,pt,radius){
     const angle=(i+.5)/steps*tau
     return V(...pt).addScaledVector(u,radius*Math.cos(angle)).addScaledVector(v,radius*Math.sin(angle)).toArray()
   }
   let l=at(0,a,r),h=at(0,b,r2)
   for(let j=1;j<=steps;j++){
     const n=at(j,a,r),k=at(j,b,r2)
     square(l,h,k,n,paint)
     if(j>1&&j<steps){
       tri(at(0,a,r),l,n,paint);tri(at(0,b,r2),h,k,paint)
     }
     l=n;h=k
   }
 }
 const post=(x,y,z,h,r,paint,r2=r,n)=>rod([x,y,z],[x,y+h,z],r,paint,r2,n)
 function finish(){
   const g=new T.BufferGeometry()
   g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
   g.setAttribute('paint',new T.Float32BufferAttribute(tint,4))
   g.computeVertexNormals()
   g.computeBoundingSphere()
   return g
 }
 function banner(a,b,c,d){
   for(const knot of [a,b,c,c,d,a]){
     pos.push(...knot.p);tint.push(...knot.col)
   }
 }
 return {tri,square,block,rod,post,finish,banner}
}

function masonry(main,fine){
 const {square,block,post,rod}=main,r=seed(20170318)
 const arc=(t,dr,z)=>[Math.sin(t)*(span+dr),spring+Math.cos(t)*(rise+dr),z]
 const count=43,delta=Math.PI/count
 for(let i=0;i<count;i++){
   const start=-Math.PI/2+delta*i,end=start+delta
   const a=start+.00118,b=end-.00118
   const key=i===Math.floor(count/2)
   const stone=mod(pale,.77+.35*r())
   const top=key?1.54:.921
   for(const sign of [1,-1]){
     const z=sign*2.72,face=sign*(key?3.12:2.905+.047*r())
     const section=t=>{const [x]=arc(t,0,z);return [x,deck(x)-.15,z]}
     square(arc(start,0,z),arc(end,0,z),section(end),section(start),granite)
     square(arc(a,-.035,face),arc(b,-.035,face),arc(b,top,face),arc(a,top,face),key?bone:stone)
     square(arc(a,top,z),arc(b,top,z),arc(b,top,face),arc(a,top,face),pale)
     square(arc(a,0,z),arc(b,0,z),arc(b,-.035,face),arc(a,-.035,face),stone)
     for(const angle of [a,b])square(arc(angle,0,z),arc(angle,top,z),arc(angle,top,face),arc(angle,-.035,face),slate)
     fine.rod(arc(start,1.037,sign*2.783),arc(end,1.037,sign*2.783),.109,bone,.109,6)
   }
   square(arc(start,.018,-2.725),arc(end,.018,-2.725),arc(end,.018,2.725),arc(start,.018,2.725),slate)
   for(let j=-2;j<=2;j++){
     const l=j*1.09-.534,h=l+1.068
     fine.square(arc(a,0,l),arc(b,0,l),arc(b,0,h),arc(a,0,h),mod(stone,.64+.15*r()))
   }
 }
 for(const side of [-1,1]){
   for(let x=span;x<32-.001;){
     const x2=Math.min(32,x+1.25)
     for(const z of [-2.72,2.72]){
       square([x*side,-2.6,z],[x2*side,-2.6,z],[x2*side,deck(x2)-.14,z],[x*side,deck(x)-.14,z],granite)
     }
     x=x2
   }
   block(side*23.9,-1.21,0,16.2,1.56,5.42,slate)
   for(const sign of [-1,1]){
     const u=side*18.42,z=sign*2.78
     block(u,1.04,z,2.56,4.98,1.67,granite)
     block(u,3.68,z,2.8,.34,1.962,pale)
     block(u,3.97,z,2.42,.25,1.63,slate)
     block(u,4.176,z,2.11,.19,1.36,bone)
     for(let i=0;i<5;i++)fine.block(u,.05+.51*i,z,2.596,.464,1.704,mod(slate,.84+r()*.41))
   }
 }
 for(const sign of [-1,1]){
   // A jade boss and paired wings above the central voussoir.
   for(const [rr,z,d,col] of [[.69,3.09,.19,slate],[.602,3.24,.08,bone],[.501,3.31,.06,clasp],[.301,3.36,.11,brass],[.21,3.465,.15,jade]]){
     rod([0,10.81,z*sign],[0,10.81,(z+d)*sign],rr,col,rr*.94,12)
   }
   for(const side of [-1,1])for(let j=0;j<3;j++){
     const h=10.362+j*.281
     rod([side*.43,h,3.041*sign],[side*(1.82+.45*j),h+.615,3.041*sign],.151,bone,.049,6)
   }
 }
 // Stone steps and flanking stringcourses.
 for(let j=-64;j<42;j++){
   const x=j*.5,x2=x+.5,y=deck(x+.25)
   block(x+.25,y-.245,0,.503,.441,5.86,mod(pale,.84+r()*.18))
   for(const s of [-1,1]){
     const z=2.93*s
     const q=(u,v,w)=>[u,deck(u)+v,z+w*s]
     square(q(x,-.45,.115),q(x2,-.45,.115),q(x2,-.15,.115),q(x,-.15,.115),slate)
     square(q(x,-.15,.115),q(x2,-.15,.115),q(x2,-.15,-.31),q(x,-.15,-.31),pale)
     square(q(x,-.45,.115),q(x2,-.45,.115),q(x2,-.45,-.31),q(x,-.45,-.31),slate)
     square(q(x,-.19,-.09),q(x2,-.19,-.09),q(x2,.18,-.09),q(x,.18,-.09),pale)
     square(q(x,.18,-.09),q(x2,.18,-.09),q(x2,.18,-.71),q(x,.18,-.71),bone)
     square(q(x,.18,-.71),q(x2,.18,-.71),q(x2,-.21,-.71),q(x,-.21,-.71),slate)
   }
 }
 for(const s of [-1,1]){
   const z=s*2.567
   for(let i=0;i<=22;i++){
     const x=-31.5+52.5*i/22,y=deck(x)
     block(x,y+.654,z,.362,1.371,.367,pale)
     block(x,y+1.364,z,.478,.132,.478,slate)
     post(x,y+1.431,z,.177,.205,bone,.147)
     post(x,y+1.60,z,.21,.139,pale,.016)
     if(i===22)break
     const nx=x+52.5/22,ny=deck(nx)
     const beam=(h,r,c)=>rod([x,y+h,z],[nx,ny+h,z],r,c,r,4)
     beam(1.146,.154,bone);beam(.421,.115,pale)
     for(let n=1;n<=4;n++){
       const m=n*.2,u=x+(nx-x)*m,h=y+(ny-y)*m
       fine.block(u,h+.77,z,.108,.689,.173,pale)
       fine.block(u,h+.767,z,.213,.211,.202,slate)
     }
   }
 }
}
// Hanging gilt lanterns. The knot, strings and fringe share wind weights.
function lantern(main,fine,x,y,z,scale=1){
 const hang=(u,v,r,rr,paint,n=8)=>main.post(x,y-v*scale,z,(v-u)*scale,r*scale,paint,rr*scale,n)
 hang(0,.43,.019,.02,brass)
 hang(.39,.57,.311,.061,ink)
 hang(.54,.6,.264,.264,brass)
 hang(.6,.749,.311,.213,vermilion)
 hang(.741,1.09,.314,.314,glass)
 hang(1.08,1.238,.199,.314,vermilion)
 hang(1.239,1.31,.223,.223,brass)
 hang(1.3,1.4,.026,.186,ink)
 for(let j=0;j<8;j++){
   const a=(j+.5)*tau/8,dx=Math.sin(a)*scale,dz=Math.cos(a)*scale
   const q=(v,r)=>[x+r*dx,y-v*scale,z+r*dz]
   fine.rod(q(.603,.221),q(.76,.316),.014,brass,.015,4)
   fine.rod(q(.76,.316),q(1.08,.316),.016,brass,.016,4)
   fine.rod(q(1.08,.316),q(1.216,.22),.016,brass,.014,4)
 }
 // Wind weights increase towards the loose ends.
 for(const s of [-1,0,1]){
   const f=(r,h)=>[x+scale*r,y-scale*h,z+s*.036*scale]
   const point=(u,v,d)=>({p:f(u,v),col:[...vermilion.slice(0,3),4+d*scale]})
   const a=point(-.047,1.38,0),b=point(.047,1.38,0),c=point(.069+s*.071,1.988-s*.061,.77),d=point(-.051+s*.071,1.991-s*.061,.77)
   fine.banner(a,b,c,d)
 }
}

function pagoda(main,fine){
 const {square,block,post,rod}=main,o=pavilion,y=platform
 const r=seed(6312)
 block(o,y*.5-1,0,8.75,y+1.6,8.39,granite)
 block(o,y-.56,0,9,.41,8.61,slate)
 block(o,y-.192,0,9.12,.361,8.821,pale)
 for(let k=0;k<7;k++)block(o+4.54+.46*k,y-.528-.183*k,0,.496,.754,5.436,pale)
 for(const s of [-1,1]){
   for(const d of [-1,1]){
     const x=o+s*3.039,z=d*3.039
     block(x,y+.132,z,.932,.29,.93,pale)
     post(x,y+.21,z,.311,.486,slate,.342)
     post(x,y+.489,z,.158,.335,bone,.41)
     post(x,y+.63,z,4.18,.269,ochre,.219,12)
     for(const [h,w] of [[.697,.14],[.919,.054],[3.46,.09],[3.937,.049],[4.071,.128]]){
       post(x,y+h,z,w,.279,brass,.278,12)
     }
     for(let n=0;n<3;n++){
       const h=3.962+n*.241
       block(x+s*n*.25,y+h,z+d*n*.25,.946+n*.4,.25,.4,cedar)
       block(x+s*n*.25,y+h+.052,z+d*n*.25,.47,.245,.9+n*.4,n===1?jade:ochre)
       fine.block(x+s*n*.25,y+h+.122,z+d*n*.25,.959+n*.4,.063,.43,brass)
     }
     for(const [dx,dz] of [[-s,0],[0,-d],[s,0],[0,d]]){
       const reach=dx*s+dz*d<0?1.265:1.496
       const k=[x+dx*reach,y+4.358,z+dz*reach]
       rod([x,y+3.396,z],k,.135,ochre,.181,6)
       fine.rod([x,y+3.287,z],[k[0],y+4.24,k[2]],.041,brass,.052,6)
     }
     for(let j=0;j<4;j++){
       const xa=o+s*(2.91+.287*j),za=d*(2.919+.287*j)
       rod([xa,y+4.397+j*.061,za],[xa+s*.831,y+4.895+j*.149,za+d*.831],.101,cedar,.076)
     }
   }
   for(let w=0;w<2;w++){
     const beam=(h,span,depth,width,col,dist=3.04)=>{
       if(w)block(o+dist*s,y+h,0,width,depth,span,col)
       else block(o,y+h,dist*s,span,depth,width,col)
     }
     beam(4.339,8.6,.474,.34,cedar)
     beam(4.178,7.81,.276,.378,jade)
     beam(4.005,7.998,.061,.381,brass)
     beam(4.411,7.655,.062,.388,brass)
     beam(4.618,9.772,.228,.419,ochre,4.134)
     for(let j=-5;j<=5;j++){
       const x=o+(w?s*3.047:j*.437),z=w?j*.437:s*3.047
       fine.block(x,y+4.199,z,w?.399:.165,.163,w?.165:.399,brass)
     }
     // Upper wall below the second set of eaves.
     beam(6.459,4.116,1.567,.209,ink,1.956)
     beam(6.832,4.62,.209,.314,ochre,1.956)
     beam(6.155,4.213,.074,.243,brass,1.956)
     for(let j=-6;j<=6;j++){
       const x=o+(w?s*2.06:j*.317),z=w?j*.317:s*2.06
       fine.block(x,y+6.449,z,w?.111:.054,.65,w?.051:.119,brass)
     }
   }
   const z=3.172*s
   block(o,y+.526,z,6.14,.176,.806,cedar)
   block(o,y+1.109,z+.168*s,6.11,.156,.223,ochre)
   for(let i=-6;i<=6;i++){
     const x=o+i*.436
     block(x,y+.808,z+.168*s,.086,.532,.125,ochre)
     if(i%4===0)block(x,y+.236,z,.397,.507,.48,ochre)
   }
   // Lamps on the opposite approach.
   const u=approach,h=deck(u)
   post(u,h,2.633*s,.811,.364,slate,.243)
   post(u,h+.731,2.633*s,4.239,.163,cedar,.108)
   post(u,h+4.872,2.633*s,.506,.192,brass,.024)
   rod([u,h+4.59,1.81*s],[u,h+4.59,4.531*s],.127,ochre,.119,4)
   rod([u,h+3.669,2.633*s],[u,h+4.59,3.671*s],.083,cedar,.086,4)
 }
 // Four curved hipped planes. Joints and ridge rolls follow the same
 // surface, including the upward sweep on the horns of the eaves.
 function roof(width,height,profile,sweep,top,rolls){
   const side=(i,q,t,dy=0)=>{
     const a=width*t,b=a*q,xi=[a,b,-a,-b][i],zi=[b,-a,-b,a][i]
     const k=t**3*(q*q*.24+.76*q**4)
     return [o+xi,y+height+profile*(1-t)**2+sweep*k+dy,zi]
   }
   const rows=top?9:7
   for(let i=0;i<4;i++){
     for(let step=0;step<rows;step++){
       const t0=(top?.016:.299),a=t0+(1-t0)*step/rows,b=t0+(1-t0)*(step+1)/rows
       for(let j=0;j<rolls;j++){
         const q=-1+j*2/rolls,f=q+2/rolls
         square(side(i,q,a),side(i,f,a),side(i,f,b),side(i,q,b),mod(tile,.866+.213*r()))
         fine.square(side(i,q,a,-.247),side(i,f,a,-.247),side(i,f,b,-.247),side(i,q,b,-.247),cedar)
         // A raised cap over the joint, tapering towards the ridge.
         for(const s of [-1,1]){
           const w=.247/rolls*s
           fine.square(side(i,q+w,a),side(i,q,a,.103*a),side(i,q,b,.103*b),side(i,q+w,b),chine)
         }
         if(step===rows-1){
           square(side(i,q,1,-.247),side(i,f,1,-.247),side(i,f,1),side(i,q,1),ink)
           fine.rod(side(i,q,1,-.111),side(i,q,1.013,-.111),.102,chine,.088)
           fine.rod(side(i,q,1.013,-.111),side(i,q,1.016,-.111),.044,brass,.044)
           rod(side(i,q,1,-.238),side(i,f,1,-.238),.047,brass,.047,4)
         }
       }
       rod(side(i,1,a,.071),side(i,1,b,.071),.174,ink,.175)
       fine.rod(side(i,1,a,.235),side(i,1,b,.235),.06,brass,.06,6)
     }
     for(let j=0;j<=6;j++){
       const q=j/3-1
       for(let k=0;k<3;k++){
         const t=.54+.153*k
         rod(side(i,q,t,-.291),side(i,q,t+.153,-.291),.098,ochre,.085,4)
       }
     }
     const e=side(i,1,1,.071),m=side(i,1,1.059,.212),a=side(i,1,1.097,.678)
     rod(e,m,.177,ink,.17);rod(m,a,.164,ink,.019)
     fine.rod(side(i,1,1,.257),side(i,1,1.061,.36),.068,brass,.051)
     fine.rod(side(i,1,1.061,.36),a,.049,brass,.033)
     if(!top){
       const [x,h,z]=side(i,1,.987,-.24)
       fine.post(x,h-.37,z,.38,.019,brass)
       fine.post(x,h-.72,z,.39,.193,brass,.067)
       fine.post(x,h-.719,z,.093,.235,ink,.176)
       fine.post(x,h-.891,z,.22,.032,brass)
       fine.post(x,h-1.252,z,.36,.015,jade,.075,6)
     }
   }
 }
 roof(5.365,4.986,3.08,1.173,false,31)
 roof(3.648,7.353,2.237,.862,true,23)
 for(const [h,w,base,tip,col] of [[9.196,.264,.611,.421,ink],[9.46,.191,.421,.371,brass],[9.651,.273,.41,.48,jade],[9.924,.361,.48,.121,brass],[10.261,.322,.124,.205,ink],[10.577,.86,.159,.018,brass]]){
   post(o,y+h,0,w,base,col,tip,12)
 }
}

export function buildCrossing(){
 const main=works(),fine=works()
 masonry(main,fine)
 pagoda(main,fine)
 for(const hook of hooks)lantern(main,fine,...hook)
 return [main.finish(),fine.finish()]
}

export function crossing(scene,uniforms){
 const mat=new T.ShaderMaterial({uniforms,vertexShader:vertex,fragmentShader:fragment,side:T.DoubleSide})
 const [main,fine]=buildCrossing().map(g=>{
   const obj=cast(new T.Mesh(g,mat))
   obj.rotation.y=-bearing
   obj.name='桃溪渡'
   depthPrime(scene,obj,-3,bridgeDepth)
   obj.position.set(cx,0,cz)
   scene.add(obj)
   return obj
 })
 const glow=createLanternGlow(scene,uniforms)
 return camera=>{
   const point=camera.position
   const d=(point.x-cx)**2+(point.z-cz)**2+point.y**2
   glow.visible=d<534**2&&uniforms.climate.value.x<.16
   fine.visible=d<320**2
   main.visible=d<3180**2
 }
}
