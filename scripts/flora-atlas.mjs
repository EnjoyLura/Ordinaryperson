/** Bake two grass and flower views for low and high passes. Requires a local Chrome or Edge. */
import { chromium } from 'playwright-core'
import sharp from 'sharp'
const browser = await chromium.launch({ channel: process.env.FLORA_BROWSER || 'chrome', headless: true })
const page = await browser.newPage()
try {
  const data = await page.evaluate(()=>{
    const c = document.createElement('canvas')
    c.width = 2048
    c.height = 1024
    const g = c.getContext('2d',{willReadFrequently:true}), tau=Math.PI*2
    let seed = 234523
    const r = ()=> (seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296
    const col = (x,y,z)=>'rgb('+Math.round(x)+','+Math.round(y)+','+Math.round(z)+')'
    function oval(x,y,w,h,a,color) {
      g.fillStyle=color; g.beginPath()
      g.ellipse(x,y,w,h,a,0,tau); g.fill()
    }
    function line(x,y,u,v,w,color) {
      g.lineWidth=w; g.strokeStyle=color
      g.beginPath(); g.moveTo(x,y); g.lineTo(u,v); g.stroke()
    }
    // The second row is seen from ground level.
    // Grass tufts with bowed blades and two types of seed head.
    g.translate(0,512)
    for(let i=0;i<254;i++){
      const x=100+r()*312, y=458+r()*42
      const h=55+342*r()**2, dx=(r()-.5)*170+(x-256)*.12
      const w=1.7+r()*7, light=.5+r()*.5
      const fill=g.createLinearGradient(x,y,x+dx,y-h)
      fill.addColorStop(0,col(26*light,54*light,25*light))
      fill.addColorStop(.58,col(121*light,167*light,51*light))
      fill.addColorStop(1,col(216*light,221*light,91*light))
      g.fillStyle=fill
      g.beginPath(); g.moveTo(x,y)
      g.quadraticCurveTo(x+dx*.17,y-h*.64,x+dx,y-h)
      g.quadraticCurveTo(x+dx*.17+w,y-h*.54,x+w,y)
      g.fill()
      if(h>320 && r()<.45) {
        for(let j=0;j<16;j++)
          oval(x+dx+(r()-.5)*10,y-h-38*r(),1.7,5,.8*(r()-.5),'#daca7b')
      }
    }
    function blossom(x,y,size) {
      let rot=r()*tau, tilt=.32+r()*.7
      const a=r()*.8-.4
      g.save();g.translate(x,y);g.rotate(a);g.scale(1,tilt)
      for(let i=0;i<9;i++) {
        const t=rot+tau*i/9
        const f=(.8+r()*.3)*size
        const px=Math.cos(t)*f*.55,py=Math.sin(t)*f*.55
        const light=205+r()*40-22*Math.sin(t)
        oval(px,py,f*.54,f*.26,t,col(light,light-12,light+4))
        oval(px*.5,py*.5,f*.34,f*.195,t,col(light*.75,light*.54,light*.75))
      }
      oval(0,0,size*.23,size*.23,0,'#ed8f23')
      for(let i=0;i<16;i++) {
        let t=tau*r(),d=r()*size*.22
        oval(Math.cos(t)*d,Math.sin(t)*d,size*.048,size*.052,0,'#ffea7c')
      }
      g.restore()
    }
    for(let k=0;k<3;k++){
      g.translate(512,0)
      const n=k===2?106:k===0?12:38
      const blooms=[]
      for(let i=0;i<n;i++) {
        const x=68+380*r(),y=60+r()*(k===2?372:230)
        const u=x*.64+88,v=496
        if(k!==2) {
          line(x,y,u,v,2+r()*2,'#617832')
          for(let j=0;j<9;j++) {
            const t=.14+r()*.78, a=r()>.5?.8:2.34
            oval(x+t*(u-x)+Math.cos(a)*20,y+t*(v-y),12+r()*23,4+r()*5,-a,col(49+r()*55,107+r()*52,41))
          }
        }
        blooms.push([x,y,16+r()*27])
      }
      blooms.sort((a,b)=>a[1]-b[1])
      for(let [x,y,s] of blooms){
        if(k==1) {
          for(let j=0;j<48;j++) {
            const l=j/48, size=l*6+3, v=184+70*r()
            oval(x+(r()-.5)*size*2,y-40+l*123,size,size*.62,r()*tau,col(v*.92,v*.87,v))
          }
        } else {
          if(k==2) s*=.63
          blossom(x,y,s)
        }
      }
    }
    // The other side is a collection of plants seen from above. No
    // straight baseline remains visible when flying over the top of a plot.
    g.setTransform(1,0,0,1,0,0)
    for(let k=0;k<4;k++){
      g.save();g.translate(k*512,0)
      for(let i=0;i<(k?260:1080);i++){
        const a=tau*r(), d=177*Math.sqrt(r()),phi=tau*r()
        const x=256+d*Math.cos(a),y=260+d*Math.sin(a)
        const lum=.42+.56*r()
        const green=col(144*lum,193*lum,58*lum)
        if(k===0){
          const w=27*r()+15
          const dx=Math.cos(phi),dy=Math.sin(phi)
          const fill=g.createLinearGradient(x,y,x+dx*w,y+dy*w)
          fill.addColorStop(0,col(61*lum,110*lum,29*lum))
          fill.addColorStop(1,green)
          g.fillStyle=fill
          g.beginPath();g.moveTo(x,y)
          g.quadraticCurveTo(x+dx*w*.6-dy*7,y+dy*w*.6+dx*7,x+dx*w,y+dy*w)
          g.lineTo(x+dy*4,y-dx*4);g.fill()
        }else if(k<3){
          oval(x,y,8+23*r(),4+r()*5,phi,col(66*lum,157*lum,37*lum))
        }
      }
      if(k>0){
        const count=[0,22,43,193][k]
        for(let j=0;j<count;j++){
          const a=tau*r(),d=Math.sqrt(r())*187
          const x=k===3?34+444*r():256+d*Math.cos(a)
          const y=k===3?37+437*r():256+d*Math.sin(a)
          if(k===3){
            // Break the silhouette with a pair of irregular blooms and
            // interstitial flowers. Avoid discs visible from high altitude.
            const bed=.583+.18*Math.sin(x*.027+y*.01)+.14*Math.cos(y*.025-x*.011)
            const edge=Math.max(Math.abs(x-256),Math.abs(y-256))*.0045
            if(r()>.97+bed*.41-edge**3*.81)continue
          }
          if(k===2){
            for(let l=0;l<12;l++){
              const b=l*2.39,d=5+r()*16
              oval(x+Math.cos(b)*d,y+Math.sin(b)*d,8,6,b,col(202+40*r(),174+50*r(),246))
            }
          }else blossom(x,y,(15+25*r())*(k===3?.458:1.09))
        }
      }
      g.restore()
    }
    return c.toDataURL()
  })
  await sharp(Buffer.from(data.split(',')[1],'base64')).webp({quality:93,effort:6,alphaQuality:98}).toFile('assets/flora.webp')
} finally { await browser.close() }
