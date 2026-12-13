/** Build twig materials, then render the runtime tree geometry into normal /
 * coverage impostors for side, oblique and overhead views. No network access. */
import {chromium} from 'playwright-core'
import {buildSync} from 'esbuild'
import {writeFileSync,mkdirSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import sharp from 'sharp'

mkdirSync('work/forest',{recursive:true})
const js=buildSync({entryPoints:['scripts/trees-bake.js'],bundle:true,write:false}).outputFiles[0].text
writeFileSync('work/forest/bake.html','<script>'+js+'</script>')
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--allow-file-access-from-files','--enable-gpu']})
try{
 const page=await browser.newPage()
 const bad=[]
 page.on('console',m=>{if(m.type()==='error')bad.push(m.text());console.log(m.text().slice(0,1366))})
 await page.goto(pathToFileURL('work/forest/bake.html').href)
 const data=await page.evaluate(()=>{
   const c=document.createElement('canvas')
   // R is sunlit value, B distinguishes leaf or flower from woody tissue.
   c.width=4096;c.height=2048
   const g=c.getContext('2d')
   g.scale(2,2)
   let n=16371
   const r=()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296)
   const col=(v,green=true)=>'rgb('+Math.min(255,Math.round(255*v))+','+Math.round(154*v)+','+(green?247:4)+')'
   function stroke(x,y,u,v,w,c){
     g.beginPath();g.strokeStyle=c;g.lineWidth=w;g.moveTo(x,y);g.lineTo(u,v);g.stroke()
   }
   function leaf(x,y,a,length,width,val,flower){
     g.save();g.translate(x,y);g.rotate(a)
     const green=col(val)
     if(flower){
       g.fillStyle=green
       for(let j=0;j<5;j++){
          g.rotate(Math.PI*.4)
          g.beginPath();g.ellipse(length*.28,0,length*.289,width*.68,0,0,6.2832);g.fill()
       }
       g.fillStyle=col(.47*val);g.beginPath();g.arc(0,0,width*.326,0,Math.PI*2);g.fill()
     }else{
       g.beginPath();g.moveTo(0,0)
       g.bezierCurveTo(length*.23,-width*1.07,length*.74,-width*.77,length,-.14*width)
       g.bezierCurveTo(length*.76,width*.84,length*.19,width*.76,0,0)
       g.fillStyle=green;g.fill()
       g.beginPath();g.moveTo(0,0)
       g.bezierCurveTo(length*.23,-width*1.07,length*.74,-width*.77,length,-.14*width)
       g.fillStyle=col(val*1.17);g.fill()
       stroke(0,0,length*.78,0,.69,col(val*1.28))
     }
     g.restore()
   }
   for(let k=0;k<8;k++){
     const conifer=k>=2&&k<6,pine=k===4||k===5,peach=k>5
     g.save();g.translate(k%4*512,Math.floor(k/4)*512)
     g.beginPath();g.rect(4,4,504,504);g.clip()
     g.lineCap='round'
     const side=k%2?1:-1,tips=[]
     function twig(x,y,a,length,width,level){
        const u=x+Math.cos(a)*length,v=y+Math.sin(a)*length
        stroke(x,y,u,v,width,col(.54+level*.069,false))
        if(level===0){tips.push({x,y,a,len:length,f:.53+r()*.53});return}
        for(let i=0;i<(level===2?3:4);i++){
          const t=.12+.88*(i+1)/(level===2?3:4)
          const theta=a+(i===2?-.21:(i%2?1:-1)*(.478+.67*r()))
          twig(x+t*(u-x),y+t*(v-y),theta,length*(.46+.265*r()),width*.48,level-1)
        }
     }
     const forks=conifer?13:11
     const y0=461,x0=256
     let x=x0,y=y0
     for(let i=0;i<forks;i++){
        const u=i/(forks-1),dx=side*27*Math.sin(u*Math.PI)
        const jx=x0+dx+(r()-.5)*8,jy=y0-314*u
        stroke(x,y,jx,jy,8*(1-u*.8),col(.67,false))
        const spread=Math.sin((.088+u*.879)*Math.PI)
        const a=-1.57+(i%2===0?-1:1)*(conifer?1.25-.8*u:.9+.72*r()-.23*u)
        twig(jx,jy,a,(.47+.56*spread)*(67+41*r()),3.42,2)
        x=jx;y=jy
     }
     tips.sort((a,b)=>a.f-b.f)
     for(const {x,y,a,len,f} of tips){
        if(conifer){
          const blade=pine?33:19
          for(let j=0;j<(pine?7:5);j++){
            const theta=a+(r()-.5)*1.64
            const x0=x+len*Math.cos(a)*r(),y0=y+len*Math.sin(a)*r()
            const l=blade*(.62+r()*.71),dx=l*Math.cos(theta),dy=l*Math.sin(theta)
            stroke(x0,y0,x0+dx,y0+dy,2.61,col(.78*f))
            for(let m=0;m<14;m++){
              const b=theta+(m%2===0?1:-1)*(r()*.7+.32)
              const d=(.27+r()*.53)*l
              const ax=x0+dx*m/17,ay=y0+dy*m/17
              stroke(ax,ay,ax+Math.cos(b)*d,ay+Math.sin(b)*d,1.85+r()*.78,col(f*(.71+r()*.46)))
            }
          }
        }else{
          for(let j=0;j<7;j++){
            const u=.36+.64*r(),ang=a+(r()-.5)*3.65
            const ax=x+Math.cos(a)*len*u,ay=y+Math.sin(a)*len*u
            const length=(peach?13:14)+18*r()
            const val=f*(.72+.4*r())
            leaf(ax,ay,ang,length,length*(.15+.21*r()),val,peach&&r()<.84)
          }
        }
     }
     g.restore()
   }
   return c.toDataURL()
 })
 const png=Buffer.from(data.split(',')[1],'base64')
 await sharp(png).resize(2048).webp({quality:94,effort:5,alphaQuality:96}).toFile('assets/sprigs.webp')
 const views=await page.evaluate(()=>window.bake('../../assets/sprigs.webp'))
 if(bad.length)throw Error(bad[0])
 const combined=await Promise.all(views.rows.map(async(row,i)=>({input:await sharp(Buffer.from(row.split(',')[1],'base64')).resize(views.width,views.side).png().toBuffer(),left:0,top:i*views.side})))
 await sharp({create:{width:views.width,height:views.side*combined.length,channels:4,background:'#00000000'}})
    .composite(combined).webp({quality:96,effort:5,alphaQuality:99,smartSubsample:true}).toFile('assets/canopy.webp')
}finally{await browser.close()}
