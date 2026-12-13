import * as T from 'three'

// Face coordinates in millimetres relative to the base of the skull.
// The same analytic surface carries the eyes, brows and vermilion border.
const {sin,cos,pow,PI,abs,max,min,sqrt,exp}=Math, TAU=PI*2
const mix=(a,b,t)=>a+t*(b-a)
const clamp=x=>max(0,min(x,1))
const fade=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)}
const bell=x=>exp(-x*x)
const bump=(x,y)=>exp(-x*x-y*y)
const vec=(...p)=>new T.Vector3(...p)
const rgb=x=>new T.Color(x)
const scale=(x,y,z)=>[x*.001,y*.001,z*.001]
const sides=[-1,1]

// Height / width / anterior / posterior / profile of jaw at the tragus
const skull=[
 [-1,.12,-69,-68.9,0],[0,7,-75,-58,0],[4,18.3,-82,-42,0],
 [9,26.5,-86.1,-29,1],[17,34.3,-88.1,-16,3],[24,40.3,-86.2,2,5],
 [34,47.3,-87.24,21,9],[45,53.4,-89.6,45,12],[55,58.5,-88.3,63,13],
 [69,63.6,-87,80,9],[80,68.0,-87.6,94,5],[92,71.6,-87.5,102,2],
 [105,72,-87.3,106,0],[117,71.1,-88.8,108,0],[130,71.5,-89,108,0],
 [151,72.2,-86.7,104,0],[170,69,-82.5,97,0],[190,60,-70,85,0],
 [205,51,-56,66,0],[219,32,-32,43,0],[226,.12,8.9,9,0]
]
function curve(table,y){
 let i=1
 while(i<table.length-1&&table[i][0]<y)i++
 const a=table[i-1],b=table[i],p=table[max(0,i-2)],n=table[min(table.length-1,i+1)]
 const l=b[0]-a[0],t=clamp((y-a[0])/l),q=1-t
 const result=[]
 for(let j=1;j<a.length;j++)
   result.push(q*q*t*l*(b[j]-p[j])/(b[0]-p[0])+t*t*q*l*(a[j]-n[j])/(n[0]-a[0])+q*q*(1+2*t)*a[j]+t*t*(1+2*q)*b[j])
 return result
}
function depth(x,y,w,front,back){
 const d=(back-front)*.5, u=abs(x), a=min(.9999999,u/w),h=1-sqrt(1-a*a)
 // A flattened midface and firmer edge to the mandible.
 const plane=.38*fade(10,39,y)*(1-.41*fade(113,178,y))
 let z=front+d*h*(1-plane*(1-h))
 const eye=(u-31)/20,eb=y-105-.14*(u-31)
 // Forehead, eye socket, malar plane and buccal hollow
 z+=5.88*bump(eye,eb/12.18)+1.41*bump((u-19)/7.7,(y-111)/12)
 z-=3.34*bump((u-29)/24,(y-122-.155*(u-24))/8.96)
 z-=4.36*bump((u-40)/24,(y-86-.143*(u-41))/16.1)
 z+=1.76*bump((u-43)/12,(y-57)/15)
 z-=1.29*bump((u-29)/14,(y-95-.11*(u-32))/4.7)
 // Root, bridge, supratip, alae, columella and undercut of the nostrils.
 const ridge=fade(59,73.84,y)*(1-fade(91,139,y))
 const bridge=15.6-7.16*fade(67,109,y)
 z-=bridge*ridge*bell(x/(10.65+2.82*fade(79,116,y)))
 z-=5.38*bump(x/8.48,(y-71.8)/6.32)+2.89*bump(x/12.8,(y-78)/17)
 z-=5.37*bump(x/4.86,(y-65.2)/4.95)
 z-=7.27*bump((u-11.33)/5.08,(y-68.9)/5.69)
 z+=2.8*bump((u-8.67)/3.97,(y-65.1-.29*(u-9))/1.94)
 z+=1.76*bump((u-16.7)/2.47,(y-69)/5.3)
 z+=.97*bump((u-11.64+.67*(y-72))/2.41,(y-73)/4.65)
 // Philtrum, muscular pad, labial fold and chin
 z+=1.35*bump(x/3.19,(y-56.8)/6.92)
 z-=3.49*bump(x/20,(y-48.7)/11.8)
 z+=1.5*bump((u-23.2)/4.14,(y-42.7)/4.11)+1.16*bump(x/14,(y-31)/3.95)
 z-=1.49*bump(x/18,(y-18)/9.8)
 return z
}
function front(x,y,off=0){return scale(x,y,depth(x,y,...curve(skull,y))-off)}
const complexion=rgb(0xf4d1bd),blush=rgb(0xe59793),occlusion=rgb(0x782d2e),contour=rgb(0xbc806e)
function skin(x,y){
 const u=abs(x),v=y-105-.135*(u-31)
 const eyes=bump((u-31)/20.4,v/11.9), inner=bump((u-16)/10,(y-110)/14)
 const nasion=bump((u-10)/4.7,(y-86)/17)
 const chin=1-fade(0,32,y)
 const c=complexion.clone()
 c.lerp(contour,.31*fade(39,76,u)+.16*bump((u-45)/12,(y-55)/13)+.09*chin)
 c.lerp(blush,.214*bump((u-40)/23,(y-83)/15)+.43*bump(x/18,(y-70)/9)+.29*bump(x/20,(y-43)/10))
 c.lerp(occlusion,clamp(.31*inner+.25*nasion+.72*eyes+.29*bump((u-32)/19,(v-7.5)/6.2)+
 .37*bump((u-22)/4.2,(y-44)/3.7)+.284*bump(x/16,(y-63.3)/3.55)+.32*bump(x/13,(y-33)/4.3)+
 .125*bump((u-16.67+.13*(y-69))/2.4,(y-69)/6.9)+.133*bump(x/4.13,(y-57)/6.6)))
 c.lerp(rgb(0x542b2b),.65*bump((u-8.4)/4.1,(y-64.74-.26*(u-9))/1.64))
 // Fine shadows thrown by the forelock and the swept side locks.
 const bangs=119+43*fade(3,27,-x)-.105*max(0,x-29)-.22*max(0,-x-31)+4*sin(x*.14)
 c.multiplyScalar(1-.507*fade(bangs-21,bangs+22,y)-.25*fade(41,74,u)-.17*chin)
 return c
}
function visage({surface}){
 surface(204,159,(s,t)=>{
   const a=TAU*s,c=cos(a),y=mix(-1,226,t)
   const [w,f,b,k]=curve(skull,y)
   const x=w*sin(a),z=c>=0?depth(x,y,w,f,b):mix(f,b,.5-.5*c)
   const h=y+k*(1-c)*.81+3.83*(1-fade(1,35,y))
   const color=c>-.1?skin(x,y).lerp(contour,1-fade(-.1,.23,c)):contour
   return [...scale(x,h,z),color,0,x,y]
 },true,0,.125,5)
}
function eyes({surface,eyelids,line},sign){
 const curveEye=s=>{
   const u=clamp(s),x=14.8+36.1*s,arc=pow(max(0,sin(u*PI)),.75)
   const center=102.97+4.42*s+.17*sin(s*PI)
   const top=center+4.72*arc*(1.021-.098*u)+.562*sin(2*PI*u)
   const low=center-4.46*arc*(.906+.197*u)-.14*sin(2*PI*u)
   return [x,top,low,arc]
 }
 const make=(s,t,off=0,dy=0)=>{
   const [x,top,low,arc]=curveEye(s)
   const y=mix(low,top,t)+dy
   const p=front(x*sign,y,off+.86+arc*(3.53+1.48*sin(PI*t)))
   return [...p]
 }
 eyelids(true)
 surface(38,12,(s,t)=>{
   const p=make(s,t)
   return [...p,0xffffff,0,(abs(p[0])*1000-31.58)/7.63,(p[1]*1000-105.32)/7.59]
 },false,0,.006,6)
 for(const upper of [0,1]){
   surface(40,6,(s,t)=>{
     const [,top,low,arc]=curveEye(s), d=upper?1:-1
     const a=make(s,upper,.19,d*(upper?-.32:.03))
     const b=front(sign*(14.8+36.1*s), (upper?top:low)+d*(upper?5.3:3.65)*arc,.07)
     const p=a.map((v,i)=>mix(v,b[i],t))
     p[2]-=.00127*arc*sin(t*PI)
     const c=upper?rgb(0x3f171d).lerp(rgb(0x965d51),t):rgb(0x853e40).lerp(rgb(0xeeb49a),t)
     return [...p,c]
   },false,0,.06,7)
   surface(46,4,(s,t)=>{
     const u=s*(upper?1.068:1),a=pow(max(0,sin(s*PI)),.54)
     const amount=upper?mix(-.92,1.46,t):mix(-.58,.13,t)
     return [...make(u,upper,.51,amount*a*(.78+.62*s)),upper?0x140c10:0x4a2326]
   },false,0,.01,7)
 }
 eyelids(false)
 line(Array.from({length:11},(_,i)=>{
   const x=5.4+i*.68,y=63.68+.21*i+.16*sin(i*.57)
   return front(x*sign,y,.27)
 }),t=>.00061*sin(t*PI),0x6b3a31,11,5,.01)
 // A wet lower rim and a few fine lashes at the outer canthus.
 line(Array.from({length:17},(_,i)=>make(.066+.784*i/16,0,.562,-.31)),
  t=>.000245*pow(sin(t*PI),.52),0xe7ad9b,23,5,.81)
 for(let j=0;j<7;j++){
   const u=.712+.038*j, b=make(u,1,.637,.27)
   const z=.001+.00135*j/7
   line([b,[b[0]+sign*.0012,b[1]+.00058,b[2]-.00167],
        [b[0]+sign*z*1.87,b[1]+.00136+(j%3)*.00034,b[2]-.0021]],
     t=>.00027*(1.-t*t),0x2a1616,5,3,.04)
 }
 // Hooded eyelids and medial canthus
 const path=Array.from({length:18},(_,i)=>{
   const s=.07+.9*i/17,[x,top,,arc]=curveEye(s)
   return front(sign*x,top+4.25*arc,.54+arc*1.55)
 })
 line(path,t=>.00052*sin(PI*t),0x784438,20,5,.04)
 surface(42,9,(s,t)=>{
    const u=10.75+49.6*s, arch=sin(PI*s)
    const y=115.18+11.37*s+1.49*arch-2.82*fade(.695,1,s)
    const w=(3.13+4.66*pow(max(.00001,arch),.53))*(1-.58*s)*(1-fade(.615,1,s))
    const h=y+(t-.5)*w
    return [...front(sign*u,h,.95+.64*arch),0x281918,0,s,t]
 },false,0,.014,8)
}
function lips({surface,line}){
 const shape=(s,t)=>{
   const x=49.7*(s-.5),u=abs(x)
   const seam=43.24+2.12*pow(u/25.8,2.03)+.37*bell((u-8.52)/4.69)-.224*bell(u/3.91)+.31*bell((x-20)/5)
   const w=pow(max(0,sin(s*PI)),.86)
   const h=t>0?5.68+1.16*bell((u-6.4)/3.62):7.52
   const d=(t>0?.93:1.38)*sin(abs(t)*PI)+1.53*(1-t*t)
   return front(x,seam+h*t*w,.23+w*d)
 }
 surface(58,20,(s,t)=>{
    const k=2*t-1,edge=abs(k),x=abs(s-.5)
    const c=rgb(k>=0?0x9e5755:0xcc7d70)
    c.lerp(rgb(0x5a1b26),.49*bell(k/.28)+.21*fade(.24,.5,x))
    c.lerp(skin(x*49.1,42+k*6),.98*fade(.33,1,edge))
    return [...shape(s,k),c,0,s,t]
 },false,0,.146,10)
 line(Array.from({length:25},(_,i)=>shape(i/24,0)),t=>.00055*pow(sin(PI*t),.51),0x451d20,34,6,.03)
}
function ears({surface,oval,line},sign){
 const helix=[[62,108,-8],[72,116,-10],[80,112,-6],[81,99,-5],[77,83,-10],[74,74,-10],[69,72,-11]]
 const pts=(paths)=>paths.map(([x,y,z])=>scale(x*sign,y,z))
 oval(sign*.071,.095,-.001,.0108,.0238,.0123,0xe7af8f,24,14,.09)
 oval(sign*.072,.094,-.011,.0062,.0152,.003,0xb26c59,16,10,.07)
 line(pts(helix),k=>.0037*(1-.58*k),0xf1b899,24,9,.1)
 line(pts([[70,104,-14],[75,107,-14],[76,99,-15],[71,93,-14],[70,84,-11]]),k=>.0023*sin(k*PI),0xeeae8a,18,7,.11)
 oval(sign*.069,.078,-.008,.0064,.008,.006,0xeeb59c,16,11,.11)
 if(sign>0){
  line(pts([[68,77,-14],[70,71,-16],[71,69,-13],[72,72,-6],[71,77,-5]]),.00134,0xd19e61,17,8,.75)
  oval(.071,.069,-.012,.0021,.0033,.0023,0x98dce2,10,7,.55)
 }
}
export function sculpt(mesh,other){
 visage(mesh)
 for(const side of sides){
   eyes(mesh,side)
   ears(mesh,side)
 }
 lips(mesh)
}

// Hair is laid in flattened, intersecting locks. Their UVs follow the
// distance along a strand rather than a world-space projection.
export function coiffure(mesh,other){
 const {surface}=mesh
 const root=rgb(other?0x181923:0x1e181d)
 let seed=47
 const hash=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
 const hairColor=c=>root.clone().multiplyScalar(c)
 function lock(controls,breadth,thickness,axis,light=1,fx=0,count=27){
    const path=new T.CatmullRomCurve3(controls.map(p=>vec(...p)))
    const compact=breadth<2.6,rows=compact?18:count
    const samples=path.getSpacedPoints(rows)
    let n=vec(...axis).normalize()
    const frames=samples.map((p,i)=>{
      const t=samples[min(rows,i+1)].clone().sub(samples[max(0,i-1)]).normalize()
      const w=vec().crossVectors(t,n).normalize()
      n=vec().crossVectors(w,t).normalize()
      return [w,n]
    })
    const phase=hash()*23, tint=.94+.28*hash()
    surface(compact?5:12,rows,(s,t,i,j)=>{
      const k=Math.round(rows*t),[w,n]=frames[k]
      const a=s*TAU, l=sin(a),d=cos(a)
      const profile=(.36+.67*sin(PI*pow(t,.76))+.16*(1-t))*(1-pow(t,4.87))*fade(0,.172,t)+.002
      const width=profile*(1+.065*sin(t*13+phase))
      const height=(.60+.4*sin(PI*t))*(1-t*t*t)*fade(0,.152,t)+.003
      const p=samples[k].clone().addScaledVector(w,l*breadth*width)
         .addScaledVector(n,d*thickness*height*(1+.1*cos(l*11+t*6+phase)))
      const val=light*tint*(.74+.29*max(-.79,d))*(.71+.28*sin(t*PI))
      return [...scale(p.x,p.y,p.z),hairColor(val),t,phase+l*breadth*.29,t]
    },true,fx,.11,9,false)
 }
 surface(97,34,(s,t)=>{
    const a=s*TAU,fr=cos(a)
    const bottom=1.826-.612*fr-.037*cos(3*a+.3)-.073*sin(a)**2
      -.087*exp(-((6.1*sin(a)+1.8)**2))+.009*sin(a*31.)+.007*cos(a*13.)
    const b=(1-t)*bottom
    const wave=.91*sin(27*a+b*4)+.87*sin(43*a+6*b)
    const x=(82+wave)*sin(a)*sin(b)
    const z=10-(109+wave)*fr*sin(b)
    const y=134+105*cos(b)
    return [...scale(x,y,z),hairColor(.79+.14*sin(23*a-3*b)),t,s*148,t]
 },true,0,.11,9)
 // Nape and side panels gathered behind the crown.
 for(const side of sides){
    for(let i=0;i<11;i++){
      const u=i/10,h=sin(u*PI)*16,j=hash()
      // Run the pulled-back side locks diagonally above the ear.
      // The finer outer layer follows the same sweep into the knot.
      const z=-58+u*82
      lock([[side*(51-10*u),179-94*u,z-14],
       [side*(78-17*u),151+17*j-65*u,z+2],
       [side*(83-14*u),138-35*u+15*j,4+62*u],
       [side*(66-27*u),148-42*u+14*j,73+28*u],
       [side*(39-21*u),191-27*u+10*j,109+9*u],
       [side*12,236,95]],13.1+h*.17,5.73,[side,0,.69-u],.71+.36*j)
    }
    for(let i=0;i<8;i++){
      const k=i/7,y=hash()
      const sweep=(i%3)*3.3
      const locks=[[side*13,222-13*k,-57-14*k],
       [side*(45+k*13),232-23*k,-68-14*k],
       [side*(74+8*k),205-35*k,-45-10*k],
       [side*(83+7*k),186-45*k+sweep,-7+5*k],
       [side*(73+5*k),182-47*k,45+8*k+sweep],
       [side*(47+8*k),193-48*k,93+7*y],
       [side*(13+6*k),219+y*9,98+11*k]]
      lock(locks,12.6-1.74*k,4.4+2*y,[.6*side,.6,-.43],.91+.39*y)
      if(!other)lock(locks.map(([x,y,z],j)=>[x+side*4.8,y+6*sin(1.52*j+k*2.6),z-2]),
       1.28+1.38*y,1.07+.7*y,[side,.45,-.31],1.2)
    }
    // Tapered nape locks overlap the hairline above the collar.
    for(let i=0;i<5;i++){
      const k=i/4
      lock([[side*(22+37*k),97+k*11,34-21*k],[side*(38+26*k),77+24*k,52-14*k],
        [side*(43+19*k),85+18*k,78-14*k],[side*34,123+4*k,109],[side*19,199,119]],
        17-5*k,9.6,[side,.3,.68],.7+.15*k)
    }
    // Long wisps over the ear and shorter tapered sideburns.
    for(let i=0;i<8;i++){
      const k=i/7
      lock([[side*53,204,-61],[side*77,165,-56+24*k],
       [side*77,136,-42+27*k],[side*73,106,-37+k*21],
       [side*(65+13*hash()),78-22*hash(),-32+21*k]],
       i<3?7.4:1.1, i<3?4.2:.97,[side,.13,-.3],.86)
    }
 }
 // Asymmetric split, with the heavier bank sweeping diagonally over a brow.
 const part=other?5:-17
 for(const side of sides){
   const heavy=side>0
   for(let i=0;i<11;i++){
     const u=i/10, r=hash(), over=i%2
     const end=heavy?mix(9,85,u):mix(24,84,u)
     const a=part+side*mix(4,32,u)

     const c=[
       [part+side*(1+4*r),235+9*r,-19+19*u],
       [a,248+8*r-13*u,-53+19*u],
       [mix(a,side*end,.55),217+8*r-20*u,-89+29*u-7*over],
       [side*(end*.64+(heavy?1:14)),177+6*r-21*u,-111+49*u*u-3*over],
       [side*(end*.87+(heavy?-2:9)),142-26*u+11*r+(heavy?0:18),-109+68*u*u],
       [side*(end-4+9*r),heavy?109+20*r-36*u:137+17*r-54*u,-105+96*u*u+7*r]
     ]
     if(!heavy){
       c[3]=[mix(part-9,-81,u),197-39*u,-108+45*u*u]
       c[4]=[mix(-57,-92,u),157-50*u+16*r,-83+63*u*u]
       c[5]=[mix(-85,-71,u),134-55*u-13*r,-8+69*u*u]
     }else{
       // A diagonal forelock, curving back in on itself at the brow.
       c[1][0]-=11*u;c[2][0]+=25*u;c[2][1]+=7*over
       c[3][0]+=11+7*sin(PI*u);c[4][0]+=14;c[3][1]+=8+14*over
       c[4][1]+=4+12*over+13*sin(u*PI)
       c[5][0]+=7*u-4+22*over*u
       c[5][1]+=3+sin(5*u)*9+10*over+5*r
       c[5][2]+=35*u*over+8*u; c[4][2]+=18*u*over
     }
     lock(c,(heavy?15.6:14.1)-2.4*r,6.71+2.7*r,[0,.73,-.72],1.01+.32*r)
     for(let j=0;j<(other?1:3);j++){
       const d=hash()-.5
       lock(c.map(([x,y,z],n)=>[x+(n<2?4:18)*d,y+11*hash()-5+over*4,z-4-6*hash()+8*u]),
         .73+1.46*hash(),.48+.94*hash(),[0,1,-.73],.87+.58*hash())
     }
   }
 }
 // Fine baby hairs and tapered wisps breaking the silhouette.
 for(const side of sides)for(let i=0;i<(other?4:10);i++){
   const j=hash(),m=hash(),q=i/10
   lock([[side*27,224,-51],[side*66,204,-76+j*9],
     [side*(81+13*q),161,-62+13*j],[side*(76+7*m),109,-39-11*q],
     [side*(72-4*m),86,-41-16*q],[side*(70+8*m),68-17*j,-39-16*q]],
     i<2?1.66:.49+.76*m,i<2?1.14:.32+.53*m,[side,.4,-.58],.85+hash()*.42)
 }
 for(let i=0;i<(other?12:21);i++){
   const a=2.4*i,r=hash(), dy=(i<9?33:52)*sin(a), w=(i<9?41:71)*cos(a)
   const length=820-129*r+98*sin(2.35*a)
   const pts=[[.24*w,232+.13*dy,98],[.39*w,253+dy*.55,154],
     [.76*w,205+dy*.89,236],[w+36,117+dy,364],
     [w+11,76+dy*.88,489],[w-14,65+dy*.75,length*.786],
     [w+13,92+dy,length]]
   lock(pts,24-9*r,19-6*r,[cos(a),sin(a),.1],.76+.33*r,2,28)
   if(!other)lock(pts.map(([x,y,z],i)=>[x+24*hash()-9,y+22*hash()-11,z+(i===6?24:0)]),
     1.42,.96,[cos(a),sin(a),.1],1+r*.28,2,21)
 }
 // Sweep finer strands over the opening at the temple.
 for(let i=0;i<6;i++){
   const u=i/5
   lock([[part-8,225,-24],[part-3,225+14*u,-81],[part-8,189,-102-9*u],
     [-36-12*u,165-12*u,-97],[-61-6*u,135-11*u,-67],[-73,109-19*u,-36]],
     i<3?5.9:1.48,i<3?3:1.41,[0,.63,-.73],.9+.14*u)
 }
 // Fine split curls at the part.
 for(let i=0;i<13;i++){
   const k=i/12,r=hash()
   lock([[part,227,-43],[part+5,210,-88],[part+14+11*k,176,-111-r*8],
     [part+15+16*k,145+10*r,-115],[part+4+k*13,114+r*18,-101+3*r]],
     i%3===0?4.7:1.55,.94+2*r,[0,1,-.46],1+.35*r)
 }
 // Sparse free ends cross the main locks. Stagger the fans along the
 // temples, avoid a single cap edge over the brow.
 for(let i=0;i<(other?13:31);i++){
   const q=hash(),s=hash(),u=hash(),v=hash(),h=hash(),l=hash()
   const x=13+q*54
   const tip=x-16+8*s+4*q
   const tipY=108+u*17+7*sin(6*q)-7*pow(q,5)
   lock([[part+3,231,-65],[x*.42-4,223+h*18,-96+13*q],
     [x*.69+3,188+11*s,-115+17*q*q],[x+2,151+h*19,-117+24*q*q],
     [x-1+4*v,136+9*s,-112+28*q*q],
     [tip,tipY,-97+18*q*q-8*h]],
     i%6===0?3.8:.24+.81*l,i%6===0?2.46:.24+.48*s,[.13,.56,-.92],.78+.46*h,0,23)
 }
 for(let j=0;j<14;j++){
   const k=j/14,s=hash()
   lock([[part+4,226,-85],[part+4+12*k,191+9*s,-101-4*s],
     [part-2+18*k,165+9*s,-105-3*s],[part+2+17*k,152+6*s,-102-5*s],
     [part-5+19*k,132+9*k+14*s,-93-7*s]],
     j%4===0?5:.54+1.4*s,1.4+1.2*s,[0,.52,-.85],.76+.39*k)
 }
 for(let i=0;i<(other?9:19);i++){
   const q=hash(),s=hash(),u=hash(),v=hash()
   lock([[part+7,233,-62],[part-6,214+11*s,-97+7*q],
     [-29-17*q,185+21*u,-106+11*q],
     [-43-13*q,164+22*u,-96+3*q],
     [-68+11*v,148+23*s,-73+13*u],
     [-76-8*u,117+34*s,-37-12*s]],
     .42+.77*v,.62+.41*u,[0,.43,-.89],.93+.27*s)
 }
 // Overlapping wound locks complete the knot above the filigree.
 for(let j=0;j<20;j++){
   const a=(j/20)*TAU,extra=other?35:0,r=hash()
   const point=(theta,y,d)=>[cos(theta)*d,y+extra,85-13*other+d*sin(theta)]
   const path=[point(a,222,39),point(a+.19,246,45),point(a+.52,259,38+3*r),
     point(a+1.07,271+4*r,21),point(a+1.94,273+2*r,9),point(a+2.49,258,6)]
   lock(path,7.4+2*r,4.94,[cos(a),0,sin(a)],.92+.17*r,0,15)
 }
 // Wisps lift away from the temple and sweep into the tied hair.
 for(const sign of sides)for(let j=0;j<(other?7:15);j++){
   const t=j/15,q=hash(),u=hash()
   const curve=[[sign*(26-5*q),211,-48],[sign*(53+7*q),224-35*t,-69+17*t],
     [sign*(80+8*u),189-31*t,-41-11*q],[sign*(87+6*u),171-46*t,3+7*u],
     [sign*(77+6*u),165-38*t,59+15*t],[sign*(46+8*t),193-56*t,106+14*t],
     [sign*20,214+8*q,103+7*t]]
   lock(curve,j%4===0?3.38:.94+.698*q,j%4===0?1.88:.66,[sign,.36,-.38],.911+.33*q)
 }
}
