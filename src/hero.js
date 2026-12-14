import * as THREE from 'three'
import {stridePose} from './stride-pose.js'
import {cast,figureShadow} from './shadows.js'
import {sculpt,coiffure} from './portrait.js'

// All costume pieces share one material. Rigid pieces are batched by joint.
const {sin,cos,max,min,abs,sqrt,exp,pow,PI}=Math, TAU=2*PI
const V=(...p)=>new THREE.Vector3(...p)
const mix=(a,b,t)=>a+(b-a)*t
const clamp=x=>min(1,max(0,x))
const bell=x=>exp(-x*x)
const ease=x=>(x=clamp(x),x*x*(3-2*x))
const tint=(rgb,v)=>new THREE.Color(rgb).multiplyScalar(v)
const blend=(a,b,k)=>new THREE.Color(a).lerp(new THREE.Color(b),clamp(k))
const group=(parent,x=0,y=0,z=0)=>{
  const g=new THREE.Group()
  parent.add(g)
  g.position.set(x,y,z)
  return g
}

// Profiles run along Y. Each control point gives height, half width,
// half depth and optionally an offset in Z and X.
function profile(rows,y){
  for(let j=1;j<rows.length;j++){
    const b=rows[j],a=rows[j-1]
    if(y<=b[0] || j===rows.length-1) {
      const k=clamp((y-a[0])/(b[0]-a[0]))
      return [mix(a[1],b[1],k),mix(a[2],b[2],k),mix(a[3]||0,b[3]||0,k),mix(a[4]||0,b[4]||0,k)]
    }
  }
}
function batch(parent,material,joint=0){
  const p=[],c=[],index=[],data=[],uv=[]
  const compact=material.userData.companion
  let lid=false
  function surface(m,n,fn,wrap=false,fx=0,shine=.25,pattern=0,uniform=true){
    if(compact && uniform){
      if(m>=12)m=Math.round(.69*m)
      if(n>=8)n=Math.round(.7*n)
    }
    const base=p.length/3, width=wrap?m:m+1
    for(let j=0;j<=n;j++)for(let i=0;i<width;i++){
      const s=i/m,t=j/n,[x,y,z,col,k=0,q=s,r=t]=fn(s,t,i,j)
      const color=col?.isColor?col:new THREE.Color(col)
      p.push(x,y,z)
      c.push(color.r,color.g,color.b)
      data.push(lid?6:fx+joint,k,shine,pattern)
      uv.push(q,r)
      if(j<n && i<m){
        const a=base+j*width+i,b=base+j*width+(i+1)%width
        index.push(a,a+width,b,b,a+width,b+width)
      }
    }
  }
  function shape(rows,col,m=24,shine=.25,fx=0){
    surface(compact?Math.max(8,Math.round(m*.6)):m,rows.length-1,(s,t,i,j)=>{
      const [y,w,d,z=0,x=0,color=col]=rows[j]
      return [x+w*sin(TAU*s),y,z-d*cos(TAU*s),color]
    },true,fx,shine,0,false)
  }
  function oval(x,y,z,w,h,d,color,m=16,n=9,shine=.25){
    surface(m,n,(s,t)=>{
      const a=PI*(t-.5)
      return [x+w*cos(a)*sin(s*TAU),y+h*sin(a),z-d*cos(a)*cos(s*TAU),color]
    },true,0,shine,color===jade?14:0)
  }
  function line(points,radius,color,n=16,m=6,shine=.52,fx=0){
    if(compact){
      n=Math.max(3,Math.round(n*.65))
      m=Math.max(3,Math.round(m*.7))
    }else if(typeof radius==='number' && radius<.008){
      n=Math.max(5,Math.round(n*.86))
      m=4
    }
    const path=new THREE.CatmullRomCurve3(points.map(a=>V(...a)))
    const base=path.computeFrenetFrames(n,false)
    const centers=path.getSpacedPoints(n)
    surface(m,n,(s,t,i,j)=>{
      const p=centers[j],a=base.normals[j],b=base.binormals[j]
      const r=typeof radius==='function'?radius(t):radius
      const col=typeof color==='function'?color(t,s):color
      const v=cos(TAU*s)*r,w=sin(TAU*s)*r
      return [p.x+a.x*v+b.x*w,p.y+a.y*v+b.y*w,p.z+a.z*v+b.z*w,col,t]
    },true,fx,shine,0,false)
  }
  function finish(){
    const geo=new THREE.BufferGeometry()
    for(const [name,arr,len] of [['position',p,3],['color',c,3],['heroData',data,4],['uv',uv,2]])
      geo.setAttribute(name,new THREE.Float32BufferAttribute(arr,len))
    geo.setIndex(index)
    geo.computeVertexNormals()
    geo.computeBoundingSphere()
    geo.boundingSphere.radius+=.55
    const mesh=cast(new THREE.Mesh(geo,material))
    parent.add(mesh)
    return mesh
  }
  return {surface,shape,oval,line,finish,eyelids:on=>{lid=on}}
}
function silkMaterial(motion,blink,hover,shadow,change,walking,drape){
  const mat=new THREE.MeshPhongMaterial({
    // The actors used to draw before the landscape. Write RGB as usual,
    // but leave the prepass mask at zero: on exactly equal depths (boot
    // soles on snow, for example) the later surface still wins the tie.
    blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.ZeroFactor,
    blendSrcAlpha:THREE.ZeroFactor,blendDstAlpha:THREE.ZeroFactor,
    vertexColors:true,side:THREE.DoubleSide,specular:0x626778,shininess:32
  })
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,shadow)
    shader.uniforms.heroMotion=motion
    shader.uniforms.heroBlink=blink
    shader.uniforms.heroHover=hover
    shader.uniforms.formChange=change
    shader.uniforms.groundPose=walking
    shader.uniforms.walkDrape=drape
    shader.vertexShader=`
      attribute vec4 heroData;
      uniform mat4 figVP;
      varying vec3 lightSpace;
      uniform vec4 heroMotion,groundPose;
      uniform vec3 walkDrape[4];
      uniform float heroBlink,heroHover;
      varying vec4 hInfo;
      varying vec3 hLocal;
      // Position of the leg under this horizontal band of the pleated
      // coat. Let the silk bridge the space below the bent knee.
      float legShape(vec3 joint,vec3 ankle,float hipZ,float y){
        float upper=clamp((1.031-y)/max(.092,1.008-joint.y-.026),0.,1.);
        float lower=clamp((joint.y-.015-y)/max(.13,joint.y-ankle.y),0.,1.);
        float below=mix(joint.z,ankle.z,lower);
        return mix(hipZ,min(below,mix(joint.z,ankle.z,lower*.81)),upper);
      }
    `+shader.vertexShader.replace('#include <beginnormal_vertex>',`
      #include <beginnormal_vertex>
      float bend=0.;
      if(heroData.x>9.) {
        float gesture=heroData.x<19.?2.145-.26*heroMotion.z+.031*sin(heroMotion.x*.48):.41;
        gesture=mix(gesture,heroData.x<19.?2.101+.026*sin(heroMotion.x*.34):.564,heroHover);
        float stride=cos(groundPose.w-.428)*(heroData.x<19.?1.:-1.);
        float elbowBend=.247+.086*groundPose.y+.635*groundPose.z+.166*groundPose.y*stride;
        gesture=mix(gesture,elbowBend,groundPose.x);
        bend=gesture*(1.-smoothstep(.0,.69,heroMotion.y))*smoothstep(.16,.411,-position.y);
      }
      mat2 elbow=mat2(cos(bend),sin(bend),-sin(bend),cos(bend));
      if(bend>.0)objectNormal.yz=elbow*objectNormal.yz;
    `).replace('#include <begin_vertex>',`
      vec3 transformed=position;
      hInfo=vec4(uv,heroData.zw);
      hLocal=position;
      float wt=heroMotion.x, f=heroMotion.y, v=heroMotion.z, roll=heroMotion.w;
      float type=mod(heroData.x,10.), k=heroData.y;
      if(type>0.5 && type<1.5){
        // The overcoat billows back from the waist with increasing speed.
        float a=wt*1.35-k*7.2+position.x*8.0;
        float force=(.12+.76*v+.29*heroHover)*(1.-f);
        float sail=smoothstep(-.23,.07,position.z);
        transformed.x+=k*k*(.018*sin(a)+.016*cos(a*1.4)+.04*roll+heroHover*(.019+.016*sin(.397*wt)));
        transformed.y+=k*k*(.016+.028*sin(a)+force*(.13+.12*sail)+.046*heroHover*(.5+cos(position.x*7.))+heroHover*.113*smoothstep(-.14,.16,position.x)*(1.-sail));
        transformed.z+=k*k*(.016*cos(a)+sail*(.44*force+.046)-.21*f*position.z+.035*heroHover*sail*sin(wt*.85-5.*k)-.13*heroHover*(1.-sail)*smoothstep(-.14,.16,position.x));
        // The long robe follows each moving knee and ankle separately.
        // Its raised front hem clears the leading boot and the side
        // panels lag the hip as the load passes to the other foot.
        if(groundPose.x>.0){
          float walk=groundPose.y,run=groundPose.z;
          float side=smoothstep(-.154,.154,position.x);
          float wave=cos(groundPose.w-k*.83)*(2.*side-1.);
          float drape=groundPose.x*k*k;
          float front=1.-smoothstep(-.14,.015,position.z);
          float raised=max(.0,max(walkDrape[0].y,walkDrape[1].y)-.54);
          float lift=front*(.046+.51*raised);
          transformed.y+=drape*(.038+.101*walk+.094*run+lift+.033*wave*walk);
          transformed.x+=drape*(.031*walk*sin(groundPose.w-2.*k)+(.008+.018*run)*sign(position.x));
          float y=transformed.y;
          float shift=.055*walk*cos(groundPose.w);
          float left=legShape(walkDrape[0],walkDrape[2],-shift,y);
          float right=legShape(walkDrape[1],walkDrape[3],shift,y);
          float z=mix(left,right,side);
          float span=mix(min(left,right),z,.32+.59*abs(2.*side-1.));
          float crown=1.-smoothstep(.972,1.078,y);
          float reach=max(0.,-span-.148*k*k);
          // Preserve the folds around the belt and let the inner lining
          // fall behind the knee instead of moving as a rigid hoop.
          reach*=1.-.48*smoothstep(.39,.88,k)*(1.-smoothstep(.2,.53,y));
          float trail=max(0.,max(walkDrape[2].z,walkDrape[3].z)-.313);
          transformed.z+=groundPose.x*crown*(-reach*front+trail*k*k*sail*.79);
          transformed.z+=drape*sail*(.053*run+.021*wave*walk-.051);
        }
      }else if(type>1.5 && type<2.5){
        // Long hair, direction preserved while looking over the shoulder.
        float a=wt*1.75-k*8.+position.x*5.0;
        transformed.x+=k*(.048*sin(a)+.033*cos(a*.6)+.135*roll+.083*(1.-f));
        transformed.y+=k*(.036*sin(a*1.3)-(.59+.045*heroHover)*(1.-v)*(1.-f)*k-.105*f);
        transformed.z+=k*(.14*v+.06*f-.61*k*(1.-v)*(1.-f));
        float cycle=groundPose.w-k*.92;
        float swing=groundPose.x*groundPose.y*k*k;
        transformed.x+=swing*(.048+.019*groundPose.z)*sin(cycle);
        transformed.y+=swing*.022*cos(2.*cycle);
        transformed.z+=swing*(.031*cos(2.*cycle-.34)+.043*groundPose.z);
      }else if(type>2.5 && type<3.5){
        float a=wt*1.68-k*10.+position.x*4.;
        transformed.x+=k*(.064*cos(a)-.12*roll);
        transformed.y+=k*(.18*v*(1.-f)+.057*sin(a)-.20*f);
        transformed.z+=k*(.48*v*(1.-f)+.064*cos(a*1.3)-.57*f-.49*k*(1.-v)*(1.-f));
        transformed.y+=groundPose.x*k*k*(.102+.088*groundPose.y+.168*groundPose.z);
        transformed.z-=groundPose.x*k*k*.18*(1.-groundPose.z);
      }else if(type>3.5 && type<4.5){
        float a=wt*1.35-k*4.2+position.x*4.;
        transformed.z+=k*k*(.018*cos(a)+.083*v*(1.-f));
        transformed.x+=k*k*.024*sin(a);
      }else if(type>4.5 && type<5.5){
        transformed.x+=k*k*(.072*cos(wt*1.3-k*8.)+.17*roll);
        transformed.y+=k*(.036*sin(wt*1.6-k*6.)-.26*(1.-v));
      }else if(type>6.5){
        // The nape compresses when the head pivots up into the slipstream.
        float tilt=smoothstep(1.59,1.715,position.y)*f;
        if(heroData.w>12.5){
          float facing=cos(uv.x*6.2831853);
          tilt=smoothstep(1.595,1.734,position.y)*f;
          transformed.y-=tilt*(.031-.013*facing);
          transformed.z-=tilt*(.022-.007*facing);
          transformed.x*=1.-.151*tilt;
        }else{
          transformed.y-=tilt*.058;
          transformed.z-=tilt*.031;
        }
      }else if(type>5.5){
        float u=clamp((abs(position.x)-.0148)/.0361,0.,1.);
        float closed=.10297+.00442*u-.00274*sin(3.14159265*u);
        transformed.y=mix(transformed.y,closed,heroBlink*(heroData.w>6.5?.85:1.));
      }
      if(type<.5 && heroData.w>8.5 && heroData.w<9.5){
        float temple=smoothstep(.035,.078,abs(position.x));
        float edge=1.-smoothstep(.103,.193,position.y);
        float freeTip=smoothstep(.52,1.,k)*edge;
        float wind=(sin(.84*wt+7.*k+141.*position.x)+.54*cos(.71*wt+61.*position.z));
        transformed.x+=freeTip*(.0032*wind+sign(position.x)*.007*temple*v);
        transformed.y+=freeTip*(.00196*wind+(.013+.012*temple)*v);
        transformed.z+=freeTip*(.002*wind+.026*temple*v-.008*(1.-temple)*v);
      }
      if(heroData.x>9. && heroData.x<19. && position.y<-.558 && type<.5){
        float mudra=heroHover*smoothstep(.572,.64,-position.y);
        float angle=.286*mudra;
        vec2 palm=vec2(-.588,.019);
        transformed.yz=palm+mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*(transformed.yz-palm);
        transformed.x+=.26*mudra*max(-position.y-.575,0.);
      }
      if(bend>.0){
        vec2 joint=vec2(-.29,.038);
        transformed.yz=joint+elbow*(transformed.yz-joint);
        if(type>3.5 && type<4.5 && heroData.x<19.){
          transformed.y-=smoothstep(.039,.273,position.z)*k*.133*heroHover;
          transformed.z+=smoothstep(.016,.256,position.z)*k*.047*heroHover;
        }
      }
      lightSpace=(figVP*modelMatrix*vec4(transformed,1.)).xyz*.5+.5;
    `)
    shader.fragmentShader=`
      varying vec3 lightSpace;
      uniform highp sampler2DShadow figMap;
      uniform float figShadow,figNight;
      uniform vec2 formChange;
      uniform vec3 figLight;
      uniform vec4 heroMotion;
      varying vec4 hInfo;
      varying vec3 hLocal;
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      if(hInfo.w>.5 && hInfo.w<1.5) {
        vec2 st=hInfo.xy;
        float blade=sin(st.x*12.566+sin(st.y*12.566)*1.08);
        float fern=.65+.11*cos(st.x*6.283)+.07*blade;
        float stripe=abs(st.y-fern);
        float aa=clamp(fwidth(stripe),.001,.15);
        float thread=(1.-smoothstep(.003,.009+aa,stripe))*.012/(.012+aa);
        float leaf=abs(blade*.28 + sin(st.y*34.+st.x*6.283)*.18 +
                      cos(st.x*12.566+st.y*5.35)*.35);
        thread+=smoothstep(.68,.96,st.y)*(1.-smoothstep(.03,.14+aa,leaf))*.032/(.032+aa);
        diffuseColor.rgb*=mix(.40,1.,smoothstep(.0,.29,st.y));
        diffuseColor.rgb+=vec3(.49,.55,.60)*thread;
      }else if(hInfo.w>1.5 && hInfo.w<2.5){
        float saw=abs(fract(hInfo.x*24.)-.5);
        float edge=abs(saw+hInfo.y*6.-5.48);
        float aa=fwidth(edge);
        diffuseColor.rgb+=vec3(.55,.65,.72)*(1.-smoothstep(.018,.06+aa,edge))*.08/(.08+aa);
        // Silk damask embedded in the sleeve UVs, following the same folds
        // and elbow as the sewn border. Resolve the fine stitches only up close.
        vec2 p=vec2((fract(hInfo.x*2.)-.5)/.368,(hInfo.y-.19)/.135);
        float r=length(p);
        float pix=clamp(length(fwidth(p)),.004,.37);
        float disk=(1.-smoothstep(.917-pix,.969+pix,r))*smoothstep(.044,.069,abs(hLocal.x));
        if(disk>.001){
          float a=atan(p.y,p.x);
          float bloom=.5+.5*cos(7.*a+.96*sin(3.*r-.36));
          float inside=.27+.42*pow(bloom,.64);
          float twin=.37+.42*pow(1.-bloom,.79);
          float blade=abs(r-inside);
          float needle=abs(r-twin);
          float fleck=.61+.39*cos(a*14.+6.*r);
          float cord=abs(r-.806-.033*cos(14.*a));
          float edge=min(min(blade,needle),min(cord,abs(r-.162)));
          float satin=.5+.5*cos(r*235.+a*16.);
          float stitch=satin*(1.-smoothstep(.004,.036,pix));
          float leaf=1.-smoothstep(.018,.213+pix,blade);
          float lit=(1.-smoothstep(.0,.031+pix,edge))*.033/(.033+pix);
          float hem=(1.-smoothstep(.0,.022+pix,abs(r-.864)))*.022/(.022+pix);
          vec3 silk=diffuseColor.rgb*(.603+.105*fleck+.14*leaf+.115*stitch);
          silk+=vec3(.23,.319,.396)*lit*(.936+.25*stitch);
          silk+=vec3(.537,.382,.191)*(hem+.58*lit*leaf);
          diffuseColor.rgb=mix(diffuseColor.rgb,silk,disk);
        }
      }else if(hInfo.w>2.5 && hInfo.w<3.5){
        diffuseColor.rgb+=mix(vec3(.13,.76,1.),vec3(.13,1.04,.56),formChange.y)*(.62+.28*sin(hInfo.y*50.+cos(hInfo.x*45.)));
      }else if(hInfo.w>3.5 && hInfo.w<4.5){
        float neck=smoothstep(.084,.19,length(hLocal-vec3(0.,1.58,0.)));
        float belt=smoothstep(1.135,1.26,hLocal.y);
        float arm=1.-smoothstep(.11,.198,abs(hLocal.x))*(1.-smoothstep(1.41,1.55,hLocal.y));
        diffuseColor.rgb*=vec3(.35,.40,.52)+vec3(.65,.60,.48)*neck*belt*arm;
      }else if(hInfo.w>4.5 && hInfo.w<5.5){
        float nose=exp(-pow(abs(hInfo.x)/5.,2.)-pow(abs(hInfo.y-79.)/15.,2.));
        diffuseColor.rgb+=vec3(.075,.049,.03)*nose;
      }else if(hInfo.w>5.5 && hInfo.w<6.5){
        // Subtle binocular fixations. Both irises share a world-space shift.
        float phase=heroMotion.x*.25;
        float lateral=.071*tanh(6.*sin(phase*.69+.33*sin(phase*1.73)))+.019*sin(phase*1.39);
        vec2 pt=hInfo.xy-vec2(lateral*sign(hLocal.x),.045*sin(phase*1.3)-.047)
                         *(1.-.76*heroMotion.z);
        float r=length(pt),phi=atan(pt.y,pt.x);
        float ring=sin(phi*41.+sin(r*8.)*.85)+.55*cos(phi*27.+cos(r*4.6));
        float sun=clamp(-pt.y-.11,.0,1.);
        vec3 iris=mix(vec3(.022,.013,.019),vec3(.22,.083,.039),sun);
        iris+=vec3(.03,.018,.007)*ring*sun;
        iris+=vec3(.028,.012,.005)*exp(-43.*(r-.61)*(r-.61));
        iris*=.185+.815*smoothstep(.365,.484,r)*(1.-smoothstep(.77,.99,r));
        float lid=1.-smoothstep(.106,.77,pt.y-.14*pt.x);
        vec3 sclera=mix(vec3(.535,.508,.521),vec3(.224,.126,.116),smoothstep(1.25,2.54,r));
        diffuseColor.rgb=mix(iris,sclera,smoothstep(.97,1.06,r))*(.26+.74*lid);
      }else if(hInfo.w>7.5 && hInfo.w<8.5){
        vec2 p=hInfo.xy;
        float hair=.55+.45*sin(194.*p.x-p.y*10.+sin(37.*p.x+2.*p.y));
        float feather=smoothstep(.0,.114,p.x+.007*hair)*smoothstep(.0,.29,.99-p.y+.113*hair);
        float density=(.76+.24*hair)*(.23+.77*feather)*(1.-.41*smoothstep(.44,.96,p.y));
        diffuseColor.rgb=mix(vec3(.406,.195,.144),vec3(.024,.014,.015),smoothstep(.016,.789,density));
      }
      if(hInfo.w>.5 && (hInfo.w<2.5 || (hInfo.w>3.5 && hInfo.w<4.5))){
        vec2 threadUV=vec2(hLocal.x+hLocal.z,hLocal.y);
        vec2 period=fwidth(threadUV);
        float yarn=sin(dot(threadUV,vec2(1061.,470.)))*sin(dot(threadUV,vec2(349.,-1162.)));
        float woven=.076*yarn*(1.-smoothstep(.0006,.003,max(period.x,period.y)));
        diffuseColor.rgb*=1.+woven;
      }
    `).replace('#include <specularmap_fragment>',`
      float specularStrength=hInfo.z;
    `).replace('#include <opaque_fragment>',`
      float rim=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
      if(hInfo.w>4.5 && hInfo.w<5.5){
        // Diffuse wrap at the cheek and the bridge avoids a hard terminator.
        outgoingLight=mix(outgoingLight,diffuseColor.rgb*vec3(.971,.854,.823),.211);
        outgoingLight+=.059*rim*vec3(1.,.65,.55);
        float chin=smoothstep(.063,.108,hLocal.y);
        vec3 key=normalize(mat3(viewMatrix)*figLight);
        float sheen=pow(max(0.,dot(normal,normalize(key+normalize(vViewPosition)))),28.);
        outgoingLight+=vec3(.051,.043,.04)*sheen;
        outgoingLight*=mix(vec3(.927,.894,.875),vec3(1.),chin);
        vec2 x=vec2(abs(hInfo.x),hInfo.y);
        float h=length((x-vec2(32.,105.))/vec2(23.,8.8));
        outgoingLight*=mix(vec3(.57,.383,.41),vec3(1.),smoothstep(.32,1.48,h));
        float cheek=length((x-vec2(42.,85.))/vec2(23.,12.));
        outgoingLight+=vec3(.011,-.009,-.003)*exp(-cheek*cheek);
        float wing=length((x-vec2(10.,67.))/vec2(8.,3.5));
        outgoingLight*=1.-.22*exp(-wing*wing);
        float nose=length((x-vec2(.1,75.))/vec2(3.9,5.5));
        outgoingLight+=vec3(.076,.041,.027)*exp(-nose*nose);
        vec2 alar=(x-vec2(8.93,64.63+.29*(x.x-9.)))/vec2(4.1,1.31);
        outgoingLight*=1.-.483*exp(-dot(alar,alar));
        vec2 line=(x-vec2(15.75,67.8-.14*x.x))/vec2(1.8,3.4);
        outgoingLight*=1.-.204*exp(-dot(line,line));
        float e=(x.y-104.28-.131*(x.x-30.));
        vec2 lid=(vec2(x.x-33.,e-1.1))/vec2(21.,7.61);
        vec3 sienna=vec3(.33,.235,.274);
        outgoingLight*=mix(vec3(1.),sienna,.82*exp(-dot(lid,lid)));
        // Soft reflected light along the plane of the cheek and jaw.
        vec2 plane=(x-vec2(47.,75.+.33*(x.x-44.)))/vec2(21.,24.);
        outgoingLight+=vec3(.041,.022,.019)*exp(-dot(plane,plane))*rim;
        float hairline=154.+6.*sin(.12*hInfo.x)-.27*x.x;
        outgoingLight*=1.-.59*smoothstep(hairline-13.,hairline+22.,x.y);
        vec2 sculpt=(x-vec2(33.,95.+.15*(x.x-33.)))/vec2(19.,2.1);
        outgoingLight+=vec3(.036,.024,.02)*exp(-dot(sculpt,sculpt));
      }else if(hInfo.w>5.5 && hInfo.w<6.5){
        vec2 pt=vec2(hInfo.x*sign(hLocal.x),hInfo.y);
        float light=1.-smoothstep(.035,.124,length(pt-vec2(-.281,.24)));
        light+=.51*(1.-smoothstep(.022,.088,length(pt-vec2(-.061,.33))));
        light+=.28*(1.-smoothstep(.021,.094,length(pt-vec2(.344,-.337))));
        float reflected=exp(-.5*pow(abs((pt.y-.226+.09*pt.x*pt.x)*12.),2.));
        outgoingLight+=vec3(.031,.045,.063)*reflected;
        outgoingLight+=vec3(1.52,1.55,1.88)*light;
      }else if(hInfo.w>14.5){
        outgoingLight+=diffuseColor.rgb*.057;
      }else if(hInfo.w>13.5){
        vec3 key=normalize(mat3(viewMatrix)*figLight);
        vec3 eye=normalize(vViewPosition);
        float fresnel=pow(1.-abs(dot(eye,normal)),1.65);
        float k=dot(normal,key);
        float spec=max(.0,dot(normal,normalize(key+eye)));
        vec3 gemstone=mix(vec3(.003,.108,.139),vec3(.051,.678,.631),smoothstep(-.54,.75,k));
        float stripe=sin(hInfo.y*17.+cos(hInfo.x*17.5)+.62*sin(hInfo.y*38.));
        gemstone*=.907+.081*stripe;
        gemstone+=vec3(.066,.398,.417)*fresnel+vec3(.104,.297,.313)*pow(max(.0,-k),3.);
        gemstone+=vec3(.827,.991,1.3)*(1.529*pow(spec,99.)+.22*pow(spec,13.));
        outgoingLight=mix(outgoingLight,gemstone,.88);
      }else if(hInfo.w>12.5){
        outgoingLight=mix(outgoingLight,diffuseColor.rgb*vec3(.937,.821,.783),.219);
      }else if(hInfo.w>10.5){
        vec2 p=hInfo.xy;
        if(hInfo.w<11.5){
          float weave=sin(6.28*p.x+sin(197.*p.y))*sin(126.*p.y);
          float edge=abs(p.x-.49-.24*sin(76.*p.y));
          float detail=1.-smoothstep(.012,.058+fwidth(p.x),edge);
          outgoingLight*=.85+.12*weave;
          outgoingLight+=vec3(.084,.169,.168)*detail;
        }else{
          float a=abs(p.x-.5)*2.;
          float line=abs(fract(a*6.+p.y*.63)-.5);
          float aa=fwidth(a)*5.;
          float silk=(1.-smoothstep(.009,.055+aa,line))*.085/(.085+aa);
          outgoingLight+=vec3(.14,.147,.146)*silk*smoothstep(.36,.82,p.y);
        }
      }else if(hInfo.w>9.5){
        outgoingLight=mix(outgoingLight,diffuseColor.rgb*vec3(.96,.825,.8),.48);
        float ripple=.95+.052*sin(hInfo.x*206.+sin(hInfo.x*126.+hInfo.y*6.))+.019*cos(hInfo.x*321.);
        outgoingLight*=mix(1.,ripple,1.-smoothstep(.002,.012,fwidth(hInfo.x)));
      }else if(hInfo.w>8.5){
        // Tangent-aligned fibres. Suppress unresolved threads at gameplay distance.
        float y=hInfo.y,x=hInfo.x+.12*sin(y*10.+hInfo.x*.85);
        float aa=fwidth(x);
        float fiber=sin(x*16.+sin(x*4.3+y*6.))*.26+sin(x*35.+y*4.)*.23;
        float volume=.97+.21*sin(x*4.7+y*4.)+.19*sin(x*2.12-y*3.);
        volume+=fiber*(1.-smoothstep(.02,.17,aa));
        float v=abs(dot(normal,normalize(vViewPosition)));
        float silky=1.04*exp(-pow(abs(y-.388-.036*sin(x*.74))*14.,2.))+.55*exp(-pow(abs(y-.654-.029*sin(x*.57))*17.,2.));
        vec3 key=normalize(mat3(viewMatrix)*figLight);
        float nDotL=dot(key,normal);
        float gloss=pow(max(.0,dot(normal,normalize(key+normalize(vViewPosition)))),6.);
        outgoingLight=outgoingLight*volume*.78+vec3(.049,.04,.039)*silky*volume*
          (.139+.41*v+.88*gloss+.316*nDotL)+vec3(.018,.027,.04)*rim;
        outgoingLight+=vec3(.013,.01,.011)*gloss*volume;
      }else if(hInfo.w<4.5){
        outgoingLight+=vec3(.36,.75,1.)*rim*(.06+.19*hInfo.z);
      }
      if(hInfo.w<.5 && hInfo.z>=.44 && diffuseColor.r>diffuseColor.b*1.51){
        vec3 halfV=normalize(normalize(mat3(viewMatrix)*figLight)+normalize(vViewPosition));
        float glint=max(.0,dot(normal,halfV));
        float facing=dot(normal,mat3(viewMatrix)*vec3(0.,1.,0.));
        float reflected=.44+.54*smoothstep(-.22,.81,facing)+.33*exp(-.5*pow(abs((facing+.347)*5.6),2.));
        outgoingLight*=vec3(.99,.913,.791)*reflected;
        outgoingLight+=vec3(1.2,.974,.636)*(pow(glint,76.)+.24*pow(glint,9.)+.083*rim);
      }
      if(figShadow>.005){
        vec3 q=lightSpace;
        vec3 dir=normalize(mat3(viewMatrix)*figLight);
        float cosA=max(.0,dot(normal,dir));
        vec2 d=1./vec2(textureSize(figMap,0));
        q.z-=.000245+d.x*min(2.96,.386+.946*sqrt(max(.0,1.-cosA*cosA))/max(.174,cosA));
        float coverage=texture(figMap,q+vec3(d*vec2(.33,.86),0.));
        coverage+=texture(figMap,q+vec3(d*vec2(-.86,.33),0.));
        coverage+=texture(figMap,q+vec3(d*vec2(-.33,-.86),0.));
        coverage+=texture(figMap,q+vec3(d*vec2(.86,-.33),0.));
        float shadowed=figShadow*(1.-coverage*.25);
        float facial=step(4.5,hInfo.w)*(1.-step(10.5,hInfo.w));
        float lightLoss=mix(.125,.082,facial)+cosA*mix(.458,.428,facial);
        outgoingLight*=1.-shadowed*lightLoss*vec3(1.,.928,.772);
      }
      outgoingLight*=mix(vec3(1.),vec3(.589,.691,.931),figNight);
      if(hInfo.w>14.5||abs(hInfo.w-3.)<.5){
        vec3 jadeLight=mix(vec3(.075,.873,1.84),vec3(.126,1.51,.754),formChange.y);
        float normZ=abs(hLocal.z)*.51;
        float edge=1.097-1.19*smoothstep(.075,.798,formChange.x);
        float contour=normZ+.036*sin(hLocal.z*19.+hLocal.x*42.+heroMotion.x*2.);
        if(contour>edge)discard;
        float dash=exp(-15.*abs(contour-edge))*smoothstep(.0,.26,formChange.x);
        float beam=exp(-159.*abs(hLocal.x));
        outgoingLight+=jadeLight*(dash*3.25+beam*(.58+.18*sin(9.*hLocal.z-3.*heroMotion.x)));
      }
      #include <opaque_fragment>
    `)
  }
  return mat
}

const ink=0x11182b,hair=0x181626,gold=0xf1d695,bronze=0xa67a43
const jade=0x45d7db,ice=0xe6f9ff,skin=0xeab292
const sides=[-1,1]
function dress(body,mat,palette) {
  const {surface,shape,line,oval,finish}=batch(body,mat)
  const {light,blue,deep,edge,base}=palette
  const chest=[
    [.97,.14,.102],[1.075,.15,.11],[1.15,.139,.103],[1.20,.149,.106],
    [1.28,.17,.117],[1.39,.205,.128,-.004],[1.46,.222,.116],
    [1.50,.229,.103],[1.54,.207,.087],[1.571,.12,.071],[1.585,.063,.057]
  ]
  const jacket=(a,y,r=0)=>{
    const [w,d,z]=profile(chest,y)
    const folds=(.0045*cos(12*a+5*y)+.0035*sin(20*a-4*y)+.0035*sin(y*68+a*6)*bell((y-1.18)/.09))*(1-.86*ease((y-1.488)/.079))
    return [(w+r+folds)*sin(a),y,z-(d+r+folds)*cos(a)]
  }
  surface(56,32,(s,t)=>{
    let a=TAU*s,y=.974+t*.61
    const col=blend(blue,light,ease(t*.86))
    return [...jacket(a,y),col.multiplyScalar(.89+.1*sin(17*a+5*t))]
  },true,0,.142,4)
  // Crossed lapels, inner garment and piping.
  const spread=y=>.046+ease((y-1.125)/.43)*.68
  surface(32,42,(s,t)=>{
    const y=1.129+.45*t
    return [...jacket((2*s-1)*spread(y),y,.008),ink,0,s,t]
  },false,0,.11,12)
  for(const sign of sides){
    const panel=(s,t)=>{
      const y=1.116+.455*t
      return jacket(sign*(spread(y)+s*.256-.033),y,(.013+.007*sin(PI*s))*(1-.95*ease((y-1.519)/.049)))
    }
    surface(8,32,(s,t)=>[...panel(s,t),blend(deep,blue,t),0,s,t],false,0,.16,11)
    for(const k of [0,.12,.94])line(Array.from({length:13},(_,i)=>panel(k,i/12)),k===0?.0038:.0017,k===0?gold:edge,32,5)
    for(let i=0;i<6;i++){
      const y=1.295+i*.032,a=spread(y),w=.75
      line([jacket(sign*.08,y,.012),jacket(sign*a*.48,y+.01,.012),jacket(sign*a*w,y+.035,.012),jacket(sign*a*.57,y+.04,.012)],.0019,i===5?gold:bronze,10,5)
    }
    // Curved seams crossing the shoulder blades.
    for(let i=0;i<3;i++){
      const a=PI+sign*(.28+i*.085)
      line([jacket(a,1.55,.009),jacket(a+sign*.32,1.49,.009),jacket(a+sign*.32,1.425,.009),jacket(PI+sign*.16,1.308+i*.037,.009),jacket(PI,1.28+i*.038,.009)],.0026,i===0?edge:light,24,5)
    }
    // Wing embroidery converges on the central jade.
    for(let j=0;j<6;j++){
      const p=(x,y)=>jacket(PI+sign*x,y,.012)
      const a=1.319+.021*j
      line([p(.019,a),p(.15,a+.03),p(.21+.04*j,a+.058),p(.28+.078*j,a+.063),p(.33+.087*j,a+.074)],k=>.0041*sin(PI*k),j%3?edge:gold,14,4,.53)
    }
    line([jacket(PI,1.187,.012),jacket(PI+sign*.1,1.25,.012),jacket(PI+sign*.121,1.335,.012),jacket(PI,1.394,.012)],.0024,gold,18,4,.63)
  }
  oval(0,1.384,.128,.021,.033,.009,gold)
  oval(0,1.384,.134,.015,.027,.012,deep)
  oval(0,1.384,.141,.009,.022,.009,jade)
  // Tailor the collar seam to the jacket instead of cutting through the
  // chest folds. A short return hides the lining from a steep view above.
  const band=(s,t)=>{
    const a=TAU*s,front=max(0,cos(a)),y0=1.57-.022*pow(front,3.)
    const y=mix(y0,1.59,t)
    const lip=.0139+.004*bell((front-.79)/.18)
    const [x,,z]=jacket(a,y0,lip)
    const weight=t*(1.27-.27*t)
    return [mix(x,.083*sin(a),weight),y,mix(z,-.078*cos(a),weight)]
  }
  surface(112,10,(s,t)=>[...band(s,t),ink],true,0,.134)
  surface(112,2,(s,t)=>{
    const [x,y,z]=band(s,0)
    const m=1.-t*.31
    return [x*m,y-.005*t,z*m,0x0b1020]
  },true,0,.082)
  surface(112,2,(s,t)=>{
    const [x,y,z]=band(s,.042+t*.058)
    return [x*1.01,y,z*1.01,bronze]
  },true,0,.62)
  shape([[1.59,.083,.078],[1.617,.079,.075],[1.622,.071,.068]],ink,60)
  for(const y of [1.586,1.598,1.614])shape([[y,.084,.078],[y+.003,.084,.078]],y===1.614?gold:bronze,44,.55)
  for(const sign of sides){
    for(let j=0;j<7;j++){
      const e=sign*(j+1)*.175
      const row=(a,y,d)=>[sin(a)*(.085+d),y,-cos(a)*(.079+d)]
      line([row(e-.08,1.59,0),row(e,1.597,.0004),row(e+.08,1.599,0),row(e,1.606,0),row(e-.08,1.607,0)],.00083,bronze,12,4,.47)
    }
    const border=(u,v)=>jacket(sign*(spread(v)+u*.256-.033),v,.016+.007*sin(PI*u))
    for(let i=0;i<6;i++){
      const y=1.353+.029*i
      line([border(.25,y),border(.39,y+.011),border(.77,y+.014),border(.82,y+.024),border(.58,y+.029),border(.49,y+.022),border(.66,y+.022)],k=>.00145*sin(k*PI),ice,19,5,.46)
    }
  }
  const jewel=[[0,1.59,-.085],[.018,1.578,-.091],[.024,1.559,-.098],[0,1.526,-.109],[-.024,1.559,-.098],[-.018,1.578,-.091],[0,1.59,-.085]]
  line(jewel,.0029,gold,37,8,.75)
  oval(0,1.559,-.098,.014,.021,.01,bronze,31,17,.76)
  oval(0,1.559,-.106,.010,.016,.007,jade,31,17,.86)
  // Neck tendons rise from the collar behind each ear. Warm reflected
  // light meets progressively cooler occlusion under the jaw.
  surface(64,21,(s,t)=>{
    const a=s*TAU,y=1.568+.166*t
    const tendon=bell((cos(a)-.59+.5*t)/.214)*sin(PI*t)
    const larynx=bell((cos(a)-1)/.055)*bell((t-.465)/.143)
    const w=.053+.011*bell((t-.07)/.21)+.0054*tendon+.009*ease((t-.65)/.31)
    const d=.052+.007*bell(t/.122)+.004*tendon+.005*larynx
    const dark=.21+.58*ease((.69*cos(a)+.89)*.89*t)+.11*bell((t-.256)/.062)
    const col=blend(0xeac2ab,0x7b392e,dark).multiplyScalar(.91+.067*tendon+.043*larynx)
    return [w*sin(a),y,.006*t-d*cos(a),col]
  },true,7,.072,13)
  // A fitted dark silk collar above the cross-over robe, with fine gold cord.
  const collar=(s,t)=>{
    const a=s*TAU, width=.066+.012*(1-t)**2
    return [width*sin(a),1.601+t*(.036-.012*cos(a)),-.001-(width-.004)*cos(a)]
  }
  surface(80,6,(s,t)=>[...collar(s,t),blend(0x1b1d34,0x090e1a,t)],true,7,.094)
  surface(80,1,(s,t)=>{
    const [x,y,z]=collar(s,.889+.067*t)
    return [x*1.012,y,z*1.014,0xb28c61]
  },true,7,.49)
  surface(80,6,(s,t)=>{
    const [x,y,z]=collar(s,1)
    return [x*(1.-.43*t),y-.022*t*t,z*(1.-.43*t),0x090e18]
  },true,7,.054)
  // Pleated inner robe, slit outer coat and brocade selvage.
  function coat(s,t,outer){
    const a=s*TAU
    const k=outer?.044:.018
    const pleat=(.007+k*t)*(.79*cos(11*a+.52*sin(7*t))+.31*sin(18*a-3*t))
    const hem=outer?.267+.21*pow(abs(sin(a*1.5)),2)+.099*cos(a):.19+.026*cos(a*6)
    const w=.146+.128*t+.013*sin(t*PI)+pleat+(outer?.018:0)
    const d=.104+.213*t+pleat+(outer?.02:0)
    const y=mix(1.095,hem,t)
    return [sin(a+.085*sin(t*3))*w,y,-cos(a+.085*sin(t*3))*d]
  }
  surface(78,29,(s,t)=>{
    let color=blend(base,ink,t).multiplyScalar(.91+.13*sin(s*TAU*11+t*1.5))
    if(t>.947)color=blend(deep,ink,.37)
    return [...coat(s,t,false),color,t,s*13,t]
  },true,1,.22,1)
  for(const sign of sides){
    function outer(s,t){
      return coat(.5+sign*mix(.012*t*t,.482-.13*t*t,s),t,true)
    }
    surface(55,35,(s,t)=>{
      const m=outer(s,t)
      let c=blend(blue,light,t*.79+.12*sin(23*s+3*t))
      if(s>.947 || s<.035 || t>.945)c=blend(deep,blue,.26)
      return [...m,c,t,s*6,t]
    },false,1,.24,1)
    for(const s of [0,.035,.942,.993]){
      surface(1,46,(u,t)=>{
        const [x,y,z]=outer(s+u*.007,t)
        return [x*1.028,y,z*1.028,s===.035||s===.942?gold:edge,t]
      },false,1,.51)
    }
    for(const t of [.929,.952,.987]){
      surface(60,1,(s,u)=>{
        const [x,y,z]=outer(s,t+u*.013)
        return [x*1.024,y-.004,z*1.024,t===.952?gold:edge,t+u*.013]
      },false,1,.51)
    }
    // Paired ribbons anchor to the belt.
    for(let n=0;n<2;n++){
      surface(10,42,(s,t)=>{
        const a=t*6+sign*1.2+n*.76, width=(n?.015:.038)*(.94+.14*sin(9*t))
        const h=t*(n?.75:.99), edgeDist=min(s,1-s)
        const x=sign*(.113+.24*t+.089*t*cos(a))+width*(s*2-1)*cos(a*.68)
        const y=1.129-h+.04*t*t*(1-s)+.07*t*sin(a)
        const z=.099+.86*t+.06*t*sin(a)+width*(s*2-1)*sin(a*.68)
        const col=n?blend(ice,jade,.61):blend(deep,blue,t)
        return [x,y,z,edgeDist<.1?(n?ice:gold):col,t]
      },false,3,.49)
    }
  }
  // Broad sash, inlaid buckle, jade knot and chain.
  shape([[1.041,.192,.163],[1.074,.186,.152],[1.13,.169,.138],[1.165,.161,.13]],ink,50)
  for(let i=0;i<9;i++){
    const y=1.038+.015*i,w=.196-i*.004,d=.167-i*.004
    shape([[y,w,d],[y+(i%4===0?.007:.003),w,d]],i%4===0?gold:deep,48,.52)
  }
  for(const sign of sides){
    for(const front of sides) {
      line([[0,1.06,front*.16],[.076*sign,1.093,front*.14],[.135*sign,1.132,front*.09]],.0045,bronze,12,6)
      oval(sign*.083,1.104,front*.133,.014,.025,.011,gold)
      oval(sign*.083,1.104,front*.138,.009,.018,.01,jade)
    }
    oval(0,1.102,sign*.152,.054,.059,.02,bronze)
    oval(0,1.102,sign*.161,.047,.055,.02,gold)
    oval(0,1.102,sign*.175,.035,.043,.014,deep)
    oval(0,1.102,sign*.18,.015,.035,.018,jade)
  }
  finish()
}

function headModel(node,mat,other){
  const mesh=batch(node,mat)
  const {surface,shape,line,oval,finish}=mesh
  sculpt(mesh,other)
  coiffure(mesh,other)
  // Hair ornament, carved gold filigree and pin.
  oval(0,.218,.087,.055,.055,.055,hair,38,21,.09)
  if(other)oval(0,.254,.073,.047,.055,.05,hair,40,24,.09)
  shape([[.205,.051,.051,.088],[.216,.055,.053,.088],[.241,.048,.048,.088],[.248,.051,.05,.088]],bronze,28,.72)
  for(const y of [.208,.221,.238,.248])shape([[y,.056,.055,.088],[y+.003,.057,.055,.088]],gold,44,.68)
  line([[-.127,.233,.083],[0,.233,.085],[.096,.233,.087]],t=>.0046*(1.25-t),gold,12,8,.9)
  for(const sign of sides){
    line([[0,.221,.126],[sign*.051,.246,.109],[sign*.056,.265,.081],[sign*.064,.281,.093]],t=>.007*(1-t),gold,15,7)
    for(let j=-2;j<=2;j++){
      const k=j*.43
      const pos=(a,y,d)=>[sign*(.056+d)*cos(a),y,.088+(.055+d)*sin(a)]
      line([pos(k-.187,.215,.0),pos(k-.093,.226,.002),pos(k+.046,.228,.001),
        pos(k+.152,.237,.0),pos(k+.125,.243,.0),pos(k,.244,.0),pos(k-.031,.239,.0)],
        t=>.00158*(.78+.22*sin(PI*t)),gold,19,6,.617)
    }
    oval(.056*sign,.232,.086,.009,.013,.011,jade,22,14,.61)
  }
  oval(-.108,.233,.083,.012,.009,.009,jade,22,14,.63)
  oval(-.12,.233,.083,.003,.006,.006,gold,18,12,.76)
  oval(-.096,.233,.083,.0025,.0076,.0076,gold,17,12,.76)
  finish()
}

function sleeve(parent,sign,mat,palette) {
  const node=group(parent,sign*.189,1.471,.007)
  const {shape,line,oval,surface,finish}=batch(node,mat,sign>0?10:20)
  const {blue,light,deep,edge}=palette
  // Each sleeve widens into an irregular, wind-filled bell around the wrist.
  const cloth=(s,t)=>{
    const a=TAU*s
    const ripples=sin(7*a+3*t)*sin(PI*t)*.009+.021*t*t*cos(a*6+sin(5*t))
    const cap=ease(t*5)**.26
    const w=(.076+.012*sin(t*PI)+.027*t*t+ripples)*cap
    const d=(.092+.012*sin(t*PI)+.065*t*t+ripples)*cap
    const y=.079-t*(.601-.071*cos(a)+.022*sin(4*a)*t)
    const z=.092*t*t+.034*sin(PI*t)-d*cos(a)
    return [w*sin(a)+sign*.029*sin(t*PI),y,z]
  }
  surface(64,48,(s,t)=>{
    const v=blend(light,blue,.12+t*.7).multiplyScalar((.89+.115*cos(7*TAU*s+3*t))*(1-.56*max(0,-sin(s*TAU)*sign)*bell((t-.3)/.3)))
    return [...cloth(s,t),t>.927?deep:v,t,s,t]
  },true,4,.169,2)
  surface(42,8,(s,t)=>{
    const [x,y,z]=cloth(s,1)
    return [x*(1-t*.83),y+.074*t,mix(z,.035,.8*t),ink,1]
  },true,4,.13)
  for(const t of [.886,.926,.952,.978]){
    surface(42,1,(s,k)=>{
      const p=t+k*.014,[x,y,z]=cloth(s,p)
      return [x*1.025,y,(z-.095)*1.03+.095,t===.952?gold:edge,p]
    },true,4,.45)
  }
  // Two fine raised cords enclose the woven flower on the shoulder.
  for(const [r,size,color] of [[1,.00214,gold],[.938,.00142,edge],[.901,.00073,bronze]]){
    surface(96,7,(s,t)=>{
      const a=TAU*s,b=TAU*t
      const rr=r+size/.078*cos(b)
      const u=.25*sign+.184*rr*sin(a),v=.19+.135*rr*cos(a)
      const [x,y,z]=cloth(u,v)
      const lift=.00112+size*sin(b)
      return [x+lift*sign,y,z,color,v]
    },true,4,.62)
  }
  const variants=[[-.593,.034,.04,.024],[-.546,.047,.055,.032],[-.449,.052,.057,.048],[-.365,.048,.046,.049],[-.271,.032,.034,.044]]
  shape(variants,deep)
  for(const y of [-.589,-.569,-.556,-.465]){
    const [w,d,z]=profile(variants,y)
    shape([[y,w+.003,d+.003,z],[y+.007,w+.005,d+.005,z]],y===-.569?edge:gold,20,.52)
  }
  // Metacarpals taper into the wrist and into four separate knuckles.
  const palm=0xeab397,knuckle=0xd8957a,cuticle=0xc78270
  const bones=[[-.681,.007,.025,.006,-.003*sign,0xc88870],[-.67,.012,.034,.006,0,0xd89c82],
    [-.655,.017,.038,.009],[-.638,.02,.04,.013],[-.615,.022,.038,.017],[-.592,.021,.033,.021],
    [-.569,.024,.033,.026,0,0xab7060]]
  surface(41,24,(s,t)=>{
    const y=mix(-.681,-.569,t),[w,d,z,x]=profile(bones,y)
    const a=TAU*s,h=z-d*cos(a)
    const tendons=cos((h+.016-.009*t)*389.)*bell((t-.31)/.36)*max(0,sign*sin(a))
    const pad=bell((t-.23)/.076)*(.85+.19*cos((h+.013)*396.))
    const c=blend(knuckle,skin,ease((t+.05)*2.91)-pad*.45).multiplyScalar(.96+.043*tendons+.031*sin(a))
    return [x+w*sin(a)+(.00078*tendons+.0019*pad)*sign,y,h,c]
  },true,0,.072)
  for(let i=0;i<4;i++){
    const l=[.073,.079,.072,.054][i],z=.016*i-.016
    const curled=sign>0&&i>1
    const end=curled?[-.031,-.645,z-.009]:[-.012*sign,-.673-l,z-.011+.001*i]
    const tips=curled?[[-.002,-.671,z],[-.015,-.689,z-.002],[-.034,-.684,z-.005],[-.04,-.666,z-.008]]:
     [[.001*sign,-.67,z-.002],[-.001*sign,-.674-l*.43,z-.005],[-.007*sign,-.674-l*.79,z-.009]]
    const joint=t=>.64*bell((t-.18)/.063)+.54*bell((t-.547)/.067)+.48*bell((t-.797)/.073)
    const tip=curled?[-.028,-.639,z-.0095]:[end[0]-.0004*sign,end[1]-.0066,end[2]-.00017]
    const round=t=>sqrt(max(.00006,1-clamp((t-.926)/.074)**2))
    line([[0,-.647,z],...tips,end,tip],t=>(i===3?.00827:.00907)*(1-.303*t+.11*joint(t))*round(t),
      (t,s)=>tint(blend(skin,knuckle,joint(t)*.65+.24*t),.94+.084*t+.036*cos(s*6.28)),39,12,.094)
    if(!curled){
      surface(10,9,(s,t)=>{
        const w=(s-.5)*2,h=(t-.5)*2
        const col=blend(0xe5af9e,t<.22?0xfcdac9:cuticle,clamp(.86*(1-ease(t*5))+.59*ease((t-.84)*6)+.28*w*w))
        return [end[0]+sign*(.00719+.0014*h-.00165*w*w),end[1]+.0038+h*.0058*(1-.27*w*w),end[2]+.00487*w,col]
      },false,0,.31)
    }
  }
  line([[-.012*sign,-.614,0],[-.021*sign,-.64,-.023],[-.026*sign,-.662,-.033],[-.03*sign,-.681,-.035]],
    t=>.015-.007*t+.0007*cos(14*t),t=>blend(skin,knuckle,t*.55),15,10,.093)
  oval(-.03*sign,-.681,-.035,.008,.008,.008,palm)
  finish()
  return node
}

function leg(parent,sign,mat){
  const thigh=group(parent,.074*sign,.989,0)
  const b=batch(thigh,mat)
  b.shape([[-.509,.057,.056],[-.458,.072,.081],[-.362,.071,.085],[-.14,.085,.104],[0,.084,.098]],ink)
  b.finish()
  const knee=group(thigh,0,-.445,0),shin=group(knee,0,.445,0)
  const boot=batch(shin,mat)
  boot.shape([[-.883,.04,.054],[-.757,.045,.056],[-.625,.058,.067],[-.553,.062,.079],[-.465,.07,.076],[-.41,.064,.061]],ink)
  boot.shape([[-.902,.053,.067],[-.839,.047,.056],[-.696,.064,.079],[-.567,.067,.083]],0x1b2237,21,.19)
  for(const y of [-.578,-.603,-.814]){
    const k=y<-.72?.053:.068
    boot.shape([[y,k,k+.017],[y+.009,k+.003,k+.019]],bronze)
  }
  boot.finish()
  const foot=group(shin,0,-.886,0)
  const side=sign<0?'L':'R'
  thigh.name='thigh.'+side;knee.name='knee.'+side;foot.name='ankle.'+side
  const f=batch(foot,mat)
  f.shape([[-.071,.043,.121,-.051],[-.06,.053,.127,-.058],[-.039,.054,.128,-.058],[-.022,.052,.119,-.056],[-.01,.048,.094,-.029],[.016,.048,.067,-.005],[.07,.049,.058]],0x181a29)
  f.shape([[-.077,.05,.121,-.054],[-.071,.054,.124,-.054],[-.06,.054,.131,-.056]],0x101529)
  f.shape([[-.06,.055,.131,-.055],[-.055,.055,.132,-.056]],bronze)
  f.line([[-.048,.036,.003],[0,.011,-.071],[.048,.036,.003]],.0042,gold)
  f.finish()
  return {thigh,knee,foot,sign}
}

function flyingJian(root,mat){
  const g=group(root)
  const mint=!!mat.userData.companion
  const stone=mint?0x53f9ab:jade,glint=mint?0xddffee:ice
  const {surface,line,oval,finish}=batch(g,mat)
  // Faceted blade with a luminous central channel.
  const width=t=>.117*(1-.19*t)*min(1,4.5*t+.005)
  for(const sign of sides){
    for(const face of sides){
      const hull=(s,t)=>{
        const w=width(t)
        return [sign*w*s,face*w*(.247-.238*s),-1.827+2.63*t]
      }
      for(const [a,b,c0,c1] of [
        [0,.102,mint?0xcaffdf:0xcaffff,stone],[.102,.213,mint?0x0b5235:0x0b3452,mint?0x368061:0x356380],[.213,.27,gold,bronze],
        [.27,.811,mint?0x78edb7:0x87d9ec,mint?0xd8ffec:0xf8faff],[.811,.92,mint?0x34af76:0x4498b2,mint?0x83eabb:0x83cce9],[.92,1,mint?0xb5ffdb:0xc9faff,glint]
      ]){
        surface(1,21,(s,t)=>[...hull(mix(a,b,s),t),s?c1:c0],false,0,.82,a===0?3:0)
      }
      for(let j=0;j<4;j++){
        const t=.93-j*.063
        line([hull(.19,t-.102),hull(.59,t),hull(.27,t-.019),hull(.22,t+.009)],.003,gold,10,5)
      }
      // Swept guard.
      for(let j=0;j<3;j++){
        const x=.248-j*.048,z=.554-j*.072
        const curve=[[0,.02*face,.838],[sign*.104,.029*face,.774],[sign*x,.034*face,.724],[sign*(x+.044),face*.048,z]]
        line(curve,t=>.029*(1-t*t),j===1?0x409caa:gold,15,7,.75)
      }
    }
    oval(sign*.127,.017,.768,.035,.03,.072,bronze)
    oval(sign*.127,.044,.768,.021,.015,.045,stone)
  }
  line([[0,0,.68],[0,0,1.249]],.038,ink,4,12,.46)
  for(let i=0;i<11;i++){
    const z=.763+i*.046
    line([[0,0,z],[0,0,z+.012]],i%5===0?.048:.041,i%5===0?gold:bronze,2,12,.8)
  }
  oval(0,0,.743,.089,.066,.135,bronze)
  oval(0,.046,.747,.054,.036,.099,gold)
  oval(0,.067,.737,.041,.028,.07,stone)
  oval(0,0,1.254,.071,.049,.077,gold)
  oval(0,.041,1.252,.036,.022,.045,stone)
  for(let k=0;k<8;k++){
    const a=.023*sin(2.4*k),z=1.79+.14*cos(4*k)
    line([[0,0,1.3],[a,-.04,1.424],[a*2,-.076,1.53],[a*4,-.114,z]],t=>.007*(1-.86*t),k%3?stone:glint,12,5,.32,5)
  }
  const data=finish().geometry.getAttribute('heroData')
  for(let i=0;i<data.count;i++)if(data.getW(i)!==3)data.setW(i,15)
  return g
}

export function createHero(companion=false){
  const root=new THREE.Group()
  root.name=companion?'同游':'御剑'
  const pose=group(root,0,1,0),body=group(pose,0,-1,0)
  const head=group(body,0,1.642,0)
  const motion={value:new THREE.Vector4()},blink={value:0},hover={value:0}
  const change={value:new THREE.Vector2(0,+companion)}
  const walking={value:new THREE.Vector4()},drape={value:Array.from({length:4},()=>new THREE.Vector3())}
  const mat=silkMaterial(motion,blink,hover,figureShadow(root),change,walking,drape)
  mat.userData.companion=companion
  const palette=companion
    ? {light:0xffffff,blue:0xbcc6d5,deep:0x394e70,edge:0xf4faff,base:0x48536f}
    : {light:0x87ddfa,blue:0x2385b1,deep:0x124a72,edge:0xd6f6ff,base:0x153957}
  dress(body,mat,palette)
  headModel(head,mat,companion)
  const arms=sides.map(s=>sleeve(body,s,mat,palette))
  const legs=sides.map(s=>leg(body,s,mat))
  const sword=flyingJian(root,mat)
  const grounded=stridePose(root,pose,head,arms,legs,walking,drape)
  function update(t,dt,flight=0,speed=0,bank=0,dive=flight,gait){
    const mode=clamp(flight),f=clamp(dive),h=hover.value=clamp(mode-f),v=clamp(speed),r=max(-1,min(1,bank)),time=t+(companion?7:0)
    const weight=gait?.weight||0
    change.value.x=mode+(1-mode)*ease(weight*1.24)
    hover.value*=1-weight
    pose.position.x=pose.rotation.y=0
    const rise=sin(PI*mode),lift=sin(PI*h),hands=ease((h-.054)/.946),kneeLift=ease((h-.168)/.832)
    motion.value.set(time*(4+1.2*companion),f,mix(v,.071*(gait?.walk||0)+.206*(gait?.run||0),weight),r)
    blink.value=dt===0?0:ease((sin(time*1.47+.32*cos(time*.83))-.992)*125)
    const breath=sin(1.87*time)
    const pitch=mix(-.105*v,-1.49,f)+h*(.036+.011*breath)
    pose.rotation.x=pitch
    pose.position.z=-(1-mode)*.105*v
    pose.position.y=mix(1,1.03,f)+h*.011*breath+.171*rise+.073*lift
    pose.rotation.z=.048*rise-.059*lift
    head.rotation.x=-pitch*.903-.041+.021*sin(1.81*time)-.16*f*max(-.42,min(.53,root.rotation.x))
    head.rotation.y=.16*r+.085*sin(.7*time)*(1-v)
    head.rotation.x+=h*.045
    head.rotation.y-=h*(.434+.068*sin(time*.71))
    head.rotation.z=-h*.039
    head.position.y=1.642+.012*f
    head.position.z=-.074*f
    for(let i=0;i<2;i++){
      const arm=arms[i],{thigh,knee,foot,sign}=legs[i]
      const gesture=sign>0
      thigh.rotation.y=foot.rotation.z=0
      arm.rotation.z=sign*(mix(.273,.148,f)+.045*sin(2*time+sign)+.08*abs(r))+.048*r
      arm.rotation.x=mix(-.15-.14*v+sign*.22,-.102,f)+.039*cos(1.3*time+sign)
      arm.rotation.y=sign>0?.28*(1-f):0
      arm.rotation.x=mix(arm.rotation.x,(gesture?.273:-.779)+.033*breath,hands)-rise*(gesture?.156:.042)
      arm.rotation.y=mix(arm.rotation.y,gesture?.443:-.43,hands)
      arm.rotation.z=mix(arm.rotation.z,(gesture?.281:-.309)+.042*cos(time*1.58),hands)+sign*(.236*lift+.138*rise)
      thigh.rotation.x=mix(sign*.193,sign*.038,f)+kneeLift*(gesture?.418:.127)+h*.025*breath+rise*(gesture?.237:.072)
      thigh.rotation.z=h*sign*.048
      knee.rotation.x=kneeLift*(gesture?-.899:-.155)-rise*(gesture?.463:.172)-.11*lift
      thigh.position.y=.977-.019*sign*v*(1-f)
      thigh.position.x=sign*mix(.043,.068,f)
      thigh.position.z=0
      foot.rotation.x=-thigh.rotation.x-pitch*(1-f)-1.109*f
      foot.rotation.x=mix(foot.rotation.x,(gesture?-.576:-.442)-.042*breath,h)
      foot.rotation.y=-sign*(.132+.12*h)
    }
    grounded(gait,time,dt)
    const vanish=ease((change.value.x-.11)/.67)
    sword.scale.set(1-.76*vanish,1-.57*vanish,1-.35*vanish)
    sword.rotation.z=-.17*rise
    sword.position.y=-.077*rise
    sword.visible=change.value.x<.8
  }
  update(0,0)
  function portraitCenter(out){
    return head.localToWorld(out.set(0,.044,-.029))
  }
  function faceAngle(){
    const q=head.getWorldQuaternion(new THREE.Quaternion())
    const p=V(0,0,-1).applyQuaternion(q)
    return Math.atan2(p.x,-p.z)
  }
  return {root,update,portraitCenter,faceAngle}
}
