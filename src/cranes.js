import * as T from 'three'

const {sin,cos,abs,PI,max,min}=Math
const TAU=PI*2
const V=(...a)=>new T.Vector3(...a)
const black=0x202331,gray=0x495267,white=0xfffdf1,shadow=0xc5cfda

// Body axis -Z. The wing's leading edge carries the load, the trailing
// feathers flex on a delayed stroke, and the wrist folds on the recovery.
function craneGeometry(){
  const points=[],colors=[],indices=[],wing=[]
  function grid(m,n,fn,wrap=false){
    const start=points.length/3,row=wrap?m:m+1
    for(let j=0;j<=n;j++)for(let i=0;i<row;i++){
      const [x,y,z,col,w=0]=fn(i/m,j/n,i,j)
      const c=new T.Color(col)
      points.push(x,y,z)
      colors.push(c.r,c.g,c.b)
      wing.push(w)
      if(j<n&&i<m){
        const a=start+j*row+i,b=start+j*row+(i+1)%row
        indices.push(a,b,a+row,b,b+row,a+row)
      }
    }
  }
  function sections(rows,x=0,n=9){
    grid(n,rows.length-1,(u,v,i,j)=>{
      const [z,y,w,h,c,offset=0]=rows[j]
      return [x+offset+w*sin(TAU*u),y+h*cos(TAU*u),z,c]
    },true)
  }
  function oval(x,y,z,w,h,d,c,n=8){
    grid(n,5,(u,v)=>{
      const a=PI*(v-.5)
      return [x+w*sin(u*TAU)*cos(a),y+h*cos(u*TAU)*cos(a),z+d*sin(a),c]
    },true)
  }
  sections([
    [-.344,.01,.015,.021,black],[-.246,.008,.075,.086,shadow],
    [-.12,0,.108,.124,white],[.01,0,.127,.124,white],
    [.191,.009,.088,.075,white],[.322,.016,.042,.034,shadow],
    [.43,.014,.014,.013,black]
  ],0,12)
  sections([
    [-.913,.096,.004,.004,black],[-.835,.102,.043,.049,black],
    [-.742,.088,.028,.031,black],[-.621,.089,.029,.03,black],
    [-.491,.059,.031,.034,black],[-.344,.014,.036,.044,black],
    [-.243,.012,.047,.049,white]
  ])
  sections([
    [-1.038,.092,.001,.002,0x3b3938],[-.922,.101,.012,.016,0xd9b173],
    [-.861,.103,.021,.022,0xcc9e62]
  ],0,6)
  oval(0,.115,-.836,.044,.043,.073,white)
  oval(0,.148,-.845,.032,.015,.044,0xc12416)
  for(const sign of [-1,1]){
    oval(sign*.041,.117,-.859,.009,.012,.013,black,6)
    sections([
      [.156,-.02,.024,.025,gray],[.323,-.038,.014,.013,black],
      [.551,-.047,.009,.009,black],[.597,-.044,.014,.014,gray],
      [.648,-.051,.009,.009,black],[.941,-.063,.007,.008,black],
      [1.031,-.068,.001,.001,gray,.022*sign]
    ],sign*.034,5)
    grid(7,12,(u,v)=>{
      const a=sin(v*PI)
      const w=.065+.979*v
      const z=-.18-.072*sin(v*PI)+.149*v*v+u*(.312+.178*a-.148*v)
      const y=.058+.041*a+.062*sin(PI*u)-.036*u-.089*v*v
      return [sign*w,y,z,u>.91?shadow:white,.93]
    })
    // Layered primaries, secondaries and tail coverts.
    for(let j=0;j<19;j++){
      const s=j/18,p=max(0,(s-.56)/.44)
      const start=.111+.88*s,dx=.006+.33*p
      const width=.046+.022*s+.015*p
      const length=.272+.14*sin(PI*s)-.151*p*p
      const sweep=-.025+.038*cos(PI*s)
      grid(3,6,(u,v)=>{
        const x=start+dx*v+(u-.5)*width*1.58*(1-v**4)
        const z=sweep+v*length-(u-.5)*dx*.23
        const y=.059+.075*sin(PI*s)-.084*s*s-.049*v+.028*sin(PI*v)-.015*u+.009*sin(4*j)*v
        return [x*sign,y,z,v<.25?shadow:(j%3?black:0x303344),1+.34*v]
      })
    }
    for(let i=0;i<4;i++){
      grid(2,4,(u,v)=>{
        const x=.016+i*.024+.051*v+(u-.5)*.054*(1-v**4)
        return [x*sign,.075-.042*v+.024*sin(PI*v),.15+v*(.335-.033*i),v<.34?white:black]
      })
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geo.setAttribute('plume',new T.Float32BufferAttribute(wing,1))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

function flockMaterial(clock){
  const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
  mat.onBeforeCompile=shader=>{
    shader.uniforms.stamp=clock
    shader.vertexShader=`
      attribute float plume;
      attribute vec3 stroke;
      uniform float stamp;
      mat2 hinge(float a){
        float c=cos(a),s=sin(a);
        return mat2(c,s,-s,c);
      }
    `+shader.vertexShader.replace('#include <beginnormal_vertex>',`
      #include <beginnormal_vertex>
      float phase=stroke.x-(plume-1.)*.97;
      float spread=stroke.y, side=sign(position.x);
      float flap=.095+spread*.57*sin(phase);
      float fold=-.095+spread*(.59*sin(phase-.89)-.20);
      float outer=smoothstep(.32,.79,abs(position.x));
      if(plume>.1) objectNormal.xy=hinge(side*(flap+outer*fold))*objectNormal.xy;
    `).replace('#include <begin_vertex>',`
      vec3 transformed=position;
      if(plume>.1){
        vec2 p=vec2(abs(position.x)-.07, position.y-.055);
        vec2 joint=vec2(.48,.038);
        p=mix(p,joint+hinge(fold)*(p-joint),outer);
        p=hinge(flap)*p;
        transformed.xy=vec2((p.x+.07)*side, p.y+.055);
        transformed.z+=outer*(.059*spread*cos(phase-.74)+.008*sin(stamp*3.+stroke.z));
      }
    `)
  }
  return mat
}

// Orbit centres and radii are chosen to leave a clear flight path down the river.
// [x, y, z, rx, rz, initial angle, signed metres/second, flock size]
const routes=[
  [112,172,2487,86,59,1.46,13,8],
  [42,135,2285,129,131,2.01,-12,5],
  [241,83,2023,70,162,2.66,11,6],
  [-202,68,1308,150,115,1.18,14,7],
  [-540,129,1050,153,138,2.66,-13,5],
  [-18,20,310,246,178,1.17,15,9],
  [39,82,135,280,310,2.36,-13,7],
  [-2090,56,-1530,235,180,3.48,14,7],
  [2370,41,1840,248,354,4.72,-12,6],
  [-75,74,-745,89,120,1.76,12,5],
  [1487,1587,-2642,121,64,1.38,14,8],
  [1408,1581,-2510,162,88,2.21,-13,5]
]

export function createCranes(scene,world){
  const cap=routes.reduce((n,r)=>n+r[7],0)
  const geo=craneGeometry(),clock={value:0}
  const stroke=new T.InstancedBufferAttribute(new Float32Array(cap*3),3)
  stroke.setUsage(T.DynamicDrawUsage)
  geo.setAttribute('stroke',stroke)
  const flock=new T.InstancedMesh(geo,flockMaterial(clock),cap)
  flock.name='云中鹤'
  flock.instanceMatrix.setUsage(T.DynamicDrawUsage)
  flock.frustumCulled=false
  flock.count=0
  scene.add(flock)
  const bird=new T.Object3D()
  const target=V()
  function update(t,dt,camera){
    let n=0
    clock.value=t
    for(let i=0;i<routes.length;i++){
      const [cx,cy,cz,rx,rz,a0,speed,count]=routes[i]
      const a=a0+t*speed/((rx+rz)*.5)
      const x=cx+rx*cos(a), z=cz+rz*sin(a)
      if(target.set(x,cy,z).distanceToSquared(camera.position)>530**2)continue
      const yaw=Math.atan2(speed*rx*sin(a),-speed*rz*cos(a))
      for(let j=0;j<count;j++){
        const k=j+i*8,rank=Math.ceil(j/2)
        const side=(j%2?1:-1)*rank*(4.65+.67*cos(k*13))+.76*sin(t*.93+k)
        const trail=rank*(4.74+.95*sin(1.25*k))+.38*sin(t*.64+k)
        const px=x+cos(yaw)*side+sin(yaw)*trail
        const pz=z-sin(yaw)*side+cos(yaw)*trail
        const phase=t*(8.88+.62*cos(k*3.1))+k*2.16
        const power=.06+.94*T.MathUtils.smoothstep(sin(t*.84+k*.94),-.65,.09)
        const py=max(cy,world.ground(px,pz)+29)+2.4*sin(t*.5+k*.93)+.058*power*cos(phase)
        bird.position.set(px,py,pz)
        bird.rotation.set(.034*cos(t*.5+k*.93),yaw+.035*sin(t*.94+k*.91),-.008*speed+.054*sin(t*.71+k),'YXZ')
        bird.scale.setScalar(1.028+.089*cos(k*5.7))
        bird.updateMatrix()
        flock.setMatrixAt(n,bird.matrix)
        stroke.setXYZ(n,phase,power,k)
        n++
      }
    }
    flock.count=n
    if(n){
      flock.instanceMatrix.needsUpdate=true
      stroke.needsUpdate=true
    }
  }
  return {update}
}
