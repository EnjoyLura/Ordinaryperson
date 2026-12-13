import { N as n } from './world.js'
import { FORMS, MODELS } from './arbor.js'
import { Vector3, DataTexture, MirroredRepeatWrapping, LinearFilter, RedFormat } from 'three'

// The terrain and the meadow both receive a canopy shadow. Build it a tile at a
// time in the same coordinate space as the relief. A tile is rasterized once,
// including when scrolling into a mirrored copy at the outer edge of the valley.
const stores = new WeakMap()
export function canopy(world) {
  if(stores.has(world)) return stores.get(world)
  const ground=world.heights
  const pixels = new Uint8Array(n*n)
  const texture = new DataTexture(pixels,n,n,RedFormat)
  texture.wrapS=texture.wrapT=MirroredRepeatWrapping
  texture.minFilter=texture.magFilter=LinearFilter
  texture.needsUpdate=true
  const covered=new Set()
  let dirty=false
  function paint(i,j,trees){
    const key=i+':'+j
    if(covered.has(key))return
    covered.add(key)
    for(let p=0;p<trees.length;p+=8) {
      const shrub=trees[p+6]>=MODELS
      const kind=trees[p+6]/FORMS|0
      const height=trees[p+3]*.25
      const cx=trees[p]*.25+n*.5, cz=trees[p+2]*.25+n*.5
      const y=trees[p+1],scale=1/height
      const fir=kind===1,spire=kind===4
      const radius=shrub?.5:fir?.263:spire?.235:kind===3?.339:.434
      const middle=shrub?.164:fir?.495:spire?.649:kind===3?.72:.76
      const len=shrub?.485:fir?.592:spire?.544:kind===3?.491:.612
      // A canopy casts a second, softer pool of light occlusion at its
      // base. Use the receiver elevation, so the shadow stays on its slope.
      const soft=.092*scale+.031
      const width=1/(radius+soft),length=1/(len+soft)
      const opacity=(shrub?116:161+91*trees[p+5])*Math.min(1,height*.72)
      const near=Math.ceil(height*.49),far=Math.ceil(height*(shrub?.74:1.28))
      const x0=Math.max(0,Math.floor(cx)-near), x1=Math.min(n-1,Math.ceil(cx)+far)
      const y0=Math.max(0,Math.floor(cz)-near), y1=Math.min(n-1,Math.ceil(cz)+far)
      for(let z=y0;z<=y1;z++) {
        const dz=(z-cz)*scale
        const row=n*z
        for(let x=x0;x<=x1;x++){
          const dx=(x-cx)*scale
          const cross=.707107*(dx-dz)*width
          if(Math.abs(cross)>1.17)continue
          const rise=(ground[row+x]-y)*.25*scale
          const along=(.707107*(dx+dz)+1.11423*rise-middle)*length
          const across=1-(fir?.31:spire?.11:.044)*Math.min(.94,Math.max(-1,along))
          const ell=1-along*along-cross*cross/(across*across)
          const foot=1-(dx*dx+dz*dz)*6.4
          const cover=Math.max(ell,foot*.537)
          if(cover<=0)continue
          const shade=opacity*cover*(2-cover)
          if(pixels[row+x]<shade)pixels[row+x]=shade
        }
      }
    }
    if(trees.length)dirty=true
  }
  function upload(){ if(dirty){texture.needsUpdate=true;dirty=false} }
  const store={texture,paint,upload,rider:new Vector3(0,-100,0)}
  stores.set(world,store)
  return store
}
