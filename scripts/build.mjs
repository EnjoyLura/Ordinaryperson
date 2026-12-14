import {readFileSync,writeFileSync,mkdirSync,unlinkSync,readdirSync,lstatSync} from 'node:fs'
import {build} from 'esbuild'
import assert from 'node:assert/strict'
import {assets,allowed,check,sha} from './release-check.mjs'
const read=p=>readFileSync(p,'utf8')
const js=(await build({entryPoints:['src/main.js'],minify:true,bundle:true,write:false,target:'es2022',legalComments:'none'})).outputFiles[0].text
const html=read('src/index.html'),css=read('src/styles.css'),notice=read('CREDITS.txt')
mkdirSync('dist',{recursive:true});mkdirSync('outputs',{recursive:true})
assert(!lstatSync('dist').isSymbolicLink())
for(const name of readdirSync('dist')){assert(allowed(name));unlinkSync('dist/'+name)}
const write=(name,bytes)=>writeFileSync('dist/'+name,bytes)
const file=(name,b)=>{
 const key=sha(b).slice(0,14)+'-'+name
 write(key,b)
 return './'+key
}
const urls={},inline={},types={webp:'image/webp',mp3:'audio/mpeg',bin:'application/octet-stream',woff2:'font/woff2'}
for(const n of assets){
 const data=readFileSync('assets/'+n);urls[n]=file(n,data)
 inline[n]='data:'+types[n.split('.').pop()]+';base64,'+data.toString('base64')
}
const src=file('game.js',js)
// Let the browser request the largest map files while the game module is
// downloading. Keep these link hints out of the self-contained HTML.
const hints=[
 '<link rel="preload" as="script" href="'+src+'">',
 '<link rel="preload" as="fetch" crossorigin="anonymous" href="'+urls['relief.bin']+'">',
 ...['canopy.webp','sun.webp','basin.webp','biomes.webp'].map(name=>
   '<link rel="preload" as="image" href="'+urls[name]+'">')
].join('\n')
const version=sha(JSON.stringify(urls)+html+css+src+notice+hints).slice(0,14)
function packageHTML(urls,game){
 const style=css.replace(/@([a-z]+\.woff2)/g,(_,key)=>urls[key])
 const info={version,assets:Object.fromEntries(Object.entries(urls).filter(([k])=>!k.endsWith('.woff2')))}
 return html.replace('<!--PRELOAD-->',()=>urls===inline?'':hints).replace('/*STYLE*/',()=>style).replace('/*META*/',()=>'window.JIANYOU='+JSON.stringify(info)).replace('<!--GAME-->',()=>game)
}
write('index.html',packageHTML(urls,'<script src="'+src+'"></script>'))
write('.nojekyll','')
write('CREDITS.txt',notice)
write('SHA256SUMS',readdirSync('dist').sort().map(n=>sha(readFileSync('dist/'+n))+'  '+n+'\n').join(''))
const offline=packageHTML(inline,'<script>'+js.replaceAll(/<\/script/gi,'<\\/script')+'</script>\n<!--'+notice.replaceAll('-->','-- >')+'-->')
writeFileSync('outputs/Jianyou.html',offline)
const pkg=check()
for(const n of assets){
 const i=inline[n];assert(offline.includes(i))
 assert.equal(sha(Buffer.from(i.slice(i.indexOf(',')+1),'base64')),sha(readFileSync('assets/'+n)))
}
console.log('Verified Web and single-file build',pkg.version,pkg.size,'bytes')
