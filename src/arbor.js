import * as T from 'three'
import {seed} from './flora-shapes.js'

export const SPECIES=['oak','fir','peach','pine','poplar']
export const FORMS=3
export const MODELS=SPECIES.length*FORMS
export const VIEWS=6, TILTS=3, FRAME=1.4
const {sin,cos,PI,sqrt,pow,max,min}=Math
const v=(...a)=>new T.Vector3(...a)
const Y=v(0,1,0)
const offset=(o,a,d,h)=>o.clone().add(v(cos(a)*d,h,sin(a)*d))

// Skeleton coordinates are in units of tree height. The same forks drive
// both geometry LODs and the distant atlas, including all the top views.
export function habit(id){
 const species=Math.floor(id/FORMS),form=id%FORMS
 const r=seed(8353+id*149),fir=species===1,blossom=species===2,pine=species===3,column=species===4
 const wood=[],crown=[]
 const lean=(r()-.5)*(fir?.052:pine?.37:column?.131:.21)
 const angle=r()*2*PI
 const addWood=(a,b,s,e,order)=>wood.push({a,b,s,e,order})
 const addTuft=(o,w,h,az,tilt,density)=>crown.push({o,w,h,az,tilt,density,f:r()})
 const stem=fir?.012:pine?.021:column?.014:blossom?.021:.021
 // Flared root collar and surface roots.
 for(let i=0;i<7;i++){
   const a=i*.898+r()*.4
   const toe=offset(v(),a,stem*(1.74+r()),.011)
   addWood(v(0,.072,0),toe,stem*.64,stem*.31,1)
   addWood(toe,offset(toe,a+.13,stem*(2.32+r()),-.025),stem*.31,.001,2)
 }
 // Fir whorls taper upward. Boughs sweep down before the fine tips lift.
 if(fir){
   let trunk=v(0,-.16,0)
   const levels=10+form,start=.152+.047*form
   for(let i=0;i<=levels;i++){
     const t=i/levels,y=start+t*(.961-start)+.009*sin(i*3.72)
     const a0=angle+i*2.14
     const o=offset(v(),angle,y*y*lean,y)
     const radius=stem*(1-.94*t)
     addWood(trunk,o,radius*(i?1.1:1.6),radius,0)
     trunk=o
     const teeth=5+(i%3)
     for(let j=0;j<teeth;j++){
       const a=a0+(j+.32*r())*PI*2/teeth
       const span=(.015+(.197+.034*form)*pow(1-t,.747))*(.61+.514*r())*(.93+.199*cos(2.27*i+form))
       const sh=(.172+.353*r())*span
       const elbow=offset(o,a,span*.54,-sh*.78)
       const tip=offset(elbow,a+.13*r(),span*.594,-sh*.09+.022)
       addWood(o,elbow,radius*.41,.0018,1)
       addWood(elbow,tip,.002,.0004,2)
       addTuft(elbow,.067+span*.838,.044+span*.173,a,-.33,.84)
       addTuft(tip,.042+span*.566,.028+span*.147,a,.267,1.11)
       if(i<levels*.81){
         for(const sign of [-1,1]){
           const b=a+sign*(.63+.32*r())
           const e=offset(elbow,b,span*.326,-sh*.44)
           addTuft(e,span*.67,.029+span*.29,b,-.57,1.01)
         }
       }
     }
   }
   addTuft(v(trunk.x,.977,trunk.z),.125,.067,0,1.42,1.16)
   return {wood,crown}
 }
 const levels=column?16:pine?10:12
 const start=column?.154:pine?.247+form*.064:blossom?.148:.147+form*.064
 let trunk=v(0,-.16,0)
 const base=offset(v(),angle,-lean*.128,start*.57)
 addWood(trunk,base,1.64*stem,stem,0)
 trunk=base
 const a0=2*PI*r()
 for(let i=0;i<=levels;i++){
    const t=i/levels,y=start+((pine||column?.938:.873)-start)*t
    const axis=a0+.89*t
    const bend=sin(2.5*t+1.3)*(pine?.089:.024)+t*lean
    const o=offset(v(),axis,bend,y)
    o.x+=(r()-.5)*(pine?.085:column?.012:.029)
    o.z+=(r()-.5)*(pine?.071:.028)
    const w=stem*(1-.91*t)
    addWood(trunk,o,w*(i===0?1.08:1.16),w,0)
    trunk=o
    const spokes=column?3:pine?1+(r()>.48):i%3===0?2:1
    for(let j=0;j<spokes;j++){
      const az=2.39996*i+j*2.93+r()*.61
      const height=.99-y
      let width=(pine?.329:blossom?.362:column?.104:.332)
      const taper=pow(sin((.19+.805*t)*PI),.59)
      width*=mixSize(form)*(.646+.517*r())*(.198+.802*taper)
      if(!column&&!pine)width*=1.096+.192*cos(6.2*t+.6*form)
      if(pine)width*=.964+.18*sin(3*az)
      let lift=(.143+.311*r())*height+.028
      if(column)lift=min(.247,height*.8)
      if(pine)lift=-.033+r()*.113
      if(blossom)lift*=.75
      const joint=offset(o,az,width*.334,lift*.49)
      const elbow=offset(joint,az+(r()-.5)*.73,width*.347,lift*.23+(r()-.51)*.066)
      const tip=offset(elbow,az+(r()-.5)*.49,width*.31,lift*.27)
      const gauge=min(w*.79,stem*.59)
      addWood(o,joint,gauge,gauge*.74,1)
      addWood(joint,elbow,gauge*.74,gauge*.418,1)
      addWood(elbow,tip,gauge*.418,gauge*.153,2)
      const forks=column?3:pine?6:5+(i%3)
      for(let s=0;s<forks;s++){
        const side=s%2?1:-1
        const a=az+side*(.53+.926*r())
        const from=s===0?tip:s<3?elbow:joint
        const d=width*(.127+.28*r())
        const b=offset(from,a,d,pine?-.006+.056*r():max(.014,(.981-from.y)*(.071+.245*r())))
        if(column)b.y=min(b.y,1.01)
        addWood(from,b,gauge*.38,gauge*.097,2)
        const size=(.081+r()*.094)*(pine?1.07:column?.811:blossom?1.16:1.23)*(.77+taper*.23)
        const spread=pine?.757:column?1.28:blossom?.93:1.01
        addTuft(b,size,size*spread,a,column?.98:pine?.102:blossom?-.068:.37,.98)
        for(let k=0;k<2;k++){
          const sign=k?1:-1,theta=a+sign*(.81+.56*r())
          const end=offset(b,theta,size*(.203+.31*r()),size*(pine?.123:blossom?-.268:-.054+.338*r()))
          addWood(b,end,gauge*.131,.00019,3)
          addTuft(end,size*.705,size*spread*.678,theta,pine?.08:blossom?-.51:.22,1.07)
        }
      }
      if(blossom||(!column&&!pine)){
        addTuft(offset(joint,az+.67,.078,.071),.197,.181,az,.428,.75)
      }
    }
 }
 return {wood,crown}
}
function mixSize(form){return [.96,1.097,.871][form]}

// Low-frequency skylight occlusion inside the crown, independent of viewpoint.
function occlusion(tufts){
 const n=17,p=new Float32Array(n*n*n)
 const cell=(a,b,c)=>a+n*(b+c*n)
 const index=(x,y,z)=>cell(Math.round(8+x*10),Math.round(1+y*11),Math.round(8+z*10))
 for(const {o,w,h} of tufts)p[index(o.x,o.y,o.z)]+=w*h*2.7
 for(let y=n-2;y>=0;y--)for(let z=1;z<n-1;z++)for(let x=1;x<n-1;x++){
   const i=cell(x,y+1,z)
   p[i-n]+=.32*p[i]+.141*(p[i-n*n]+p[i+n*n]+p[i+1]+p[i-1])
 }
 return o=>.54+.46*Math.exp(-1.37*(p[index(o.x,o.y,o.z)+n]||0))
}
export function treeModel(id,coarse=false){
 const {wood,crown}=habit(id)
 const r=seed(88191+id*501),ambient=occlusion(crown)
 const species=Math.floor(id/FORMS),pine=species===3,fir=species===1
 const pos=[],normal=[],detail=[],uv=[],tri=[]
 function vertex(p,n,u,w,tile,glow,k,f){
   pos.push(p.x,p.y,p.z);normal.push(n.x,n.y,n.z)
   detail.push(tile,glow,k,f);uv.push(u,w)
 }
 for(const {a,b,s,e,order} of wood){
   if(coarse&&(order>1||s<.0019))continue
   const axis=b.clone().sub(a).normalize(),along=axis.clone().cross(v(.43,.1,.83)).normalize()
   const across=along.clone().cross(axis).normalize()
   const sides=coarse?(order?3:5):(order===0?10:order===1?6:4)
   const ao=ambient(a)
   for(let j=0;j<=sides;j++){
     const i=pos.length/3,k=j/sides,t=k*2*PI
     const n=along.clone().multiplyScalar(cos(t)).addScaledVector(across,sin(t))
     const bark=.98+.07*sin(t*3.0)+.036*cos(t*5.+a.y*2)
     vertex(a.clone().addScaledVector(n,bark*s),n,k,a.y,-1,ao,.0,.0)
     vertex(b.clone().addScaledVector(n,bark*e),n,k,b.y,-1,ao,.0,.0)
     if(j<sides)tri.push(i,i+1,i+2,i+2,i+1,i+3)
   }
 }
 let index=0
 for(const {o,w,h,az,tilt,density,f} of crown){
    const sub=index++%3
    if(coarse&&sub===2)continue
    const ao=ambient(o)
    const tex=fir?2:pine?4:species===2?6:0
    const leaf=tex+(f<.5?0:1)
    const outward=v(o.x*1.49,(o.y-(pine?.62:.71))*1.13+.095,o.z*1.49).normalize()
    const n=coarse?2:(sub===0?4:3)
    const variation=.84+.31*f
    const phase=r()*6.283
    for(let c=0;c<n;c++){
      // Three intersecting, differently tilted boughs give volume at grazing
      // and overhead angles. They stay fixed in tree space during an orbit.
      const a=az+(c===0?0:c===1?1.5:c===2?3.32:4.78)+(r()-.5)*.46
      const t=c===1?(fir?.862:pine?.54:1.35)+.23*r():c===2?-.44:tilt+(r()-.5)*.25
      const size=(coarse?1.23:1.03)*(.934+.201*r())
      const axis=v(cos(a)*cos(t),sin(t),sin(a)*cos(t))
      const side=v(-sin(a),0,cos(a)).applyAxisAngle(axis,.78*(r()-.5))
      const face=axis.clone().cross(side).normalize()
      if(face.y<0)face.negate()
      const start=pos.length/3
      for(const [u,vv] of [[0,0],[1,0],[1,1],[0,1]]){
        const tilt=(vv-.49)*size
        const wide=(u-.5)*size
        const p=o.clone().addScaledVector(axis,tilt*(fir?w:h)).addScaledVector(side,wide*(fir?h*1.32:w))
        const norm=outward.clone().multiplyScalar(.59).addScaledVector(face,.54)
          .addScaledVector(side,.79*wide).addScaledVector(axis,.89*tilt).addScaledVector(Y,.12).normalize()
        vertex(p,norm,u,vv,leaf,ao*variation*density,f,phase)
      }
      tri.push(start,start+1,start+2,start+2,start+3,start)
    }
 }
 // Folded terminal leaves project beyond the layered branch textures.
 // The crease has a different normal on each side. Negative material
 // indices distinguish these solids from both wood and textured twigs.
 if(!coarse){
   const fine=seed(867193+id*589)
   const blossom=species===2
   for(let i=0;i<crown.length;i++){
     const {o,w,h,az,tilt,f}=crown[i]
     if(i%3===2||o.y<.12)continue
     const ao=ambient(o)
     const theta=az+fine()*.92-.46
     const along=v(cos(theta)*cos(tilt),sin(tilt),sin(theta)*cos(tilt))
     const stem=v(-sin(theta),0,cos(theta))
     const u=pos.length/3
     for(let i=0;i<4;i++){
       const p=o.clone().addScaledVector(along,(i>>1)*w*.53).addScaledVector(stem,(i%2-.5)*.00119)
       vertex(p,v(0,1,0),i%2,i>>1,-1,ao,0,0)
     }
     tri.push(u,u+1,u+2,u+1,u+2,u+3)
     const needles=fir||pine
     const count=needles?7:5
     const ph=fine()*2*PI
     for(let j=0;j<count;j++){
       const a=theta+(j/(count-1)-.5)*(needles?1.27:3.2)+.39*fine()
       const rise=tilt*.45+(fine()-.49)*(needles?.61:1.32)
       const l=(needles?.026:.0156)*(.54+.78*fine())
       const breadth=l*(needles?.062:blossom?.335:.233)*(.76+.52*fine())
       const axis=v(cos(a)*cos(rise),sin(rise),sin(a)*cos(rise))
       const side=v(-sin(a),0,cos(a)).applyAxisAngle(axis,(fine()-.5)*1.7)
       const face=axis.clone().cross(side).normalize()
       if(face.y<0)face.negate()
       const tint=ao*(.726+fine()*.55)
       const u0=pos.length/3
       const root=o.clone().addScaledVector(along,(.23+.3*fine())*w)
       const add=(u,s,depth,light)=>{
         const p=root.clone().addScaledVector(axis,u*l).addScaledVector(side,breadth*s).addScaledVector(face,depth*l)
         const n=face.clone().addScaledVector(side,s*.62).addScaledVector(axis,(u-.53)*.82).normalize()
         vertex(p,n,s*.49+.5,u,-2,tint*light,f,ph)
       }
       add(0,0,0,.58)
       add(.43,-1,.047,.95)
       add(.54,0,.089,1.13)
       add(.49,1,.046,.87)
       add(1,0,-.041,1.07)
       tri.push(u0,u0+1,u0+2,u0,u0+2,u0+3,u0+1,u0+4,u0+2,u0+2,u0+4,u0+3)
     }
   }
 }
 const g=new T.BufferGeometry()
 for(const [key,data,n] of [['position',pos,3],['normal',normal,3],['uv',uv,2],['detail',detail,4]])
   g.setAttribute(key,new T.Float32BufferAttribute(data,n))
 g.setIndex(tri)
 return g
}
