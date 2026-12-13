import {readFileSync,readdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
export const assets=['aerial_grass_rockdiff.webp','aerial_grass_rocknor_gl.webp','basin.webp','biomes.webp','canopy.webp','flight.mp3','flora.webp','leafy_grassdiff.webp','leafy_grassnor_gl.webp','letter.woff2','relief.bin','rock_face_04diff.webp','rock_face_04nor_gl.webp','serif.woff2','sprigs.webp','sun.webp']
export const sha=b=>createHash('sha256').update(b).digest('hex')
export function allowed(n){
  if(['.nojekyll','index.html','SHA256SUMS','CREDITS.txt'].includes(n))return true
  return /^[a-f0-9]{14}-/.test(n)&&(n.slice(15)==='game.js'||assets.includes(n.slice(15)))
}
export function check(){
 const names=readdirSync('dist').sort(),html=readFileSync('dist/index.html','utf8')
 const version=html.match(/window.JIANYOU=\{"version":"([0-9a-f]{14})"/)?.[1]
 assert(version&&names.length===assets.length+5&&names.every(allowed),'Incorrect runtime files')
 const digests=new Map()
 let size=0,checks=''
 for(const name of names){
   const bytes=readFileSync('dist/'+name)
   const hash=sha(bytes)
   digests.set(name,hash)
   if(name!=='SHA256SUMS')checks+=hash+'  '+name+'\n'
   size+=bytes.length
   if(name[14]==='-'){
     assert.equal(hash.slice(0,14),name.slice(0,14))
     assert(html.includes('./'+name))
     if(name.slice(15)!=='game.js')assert.equal(hash,sha(readFileSync('assets/'+name.slice(15))))
   }
 }
 assert.equal(checks,readFileSync('dist/SHA256SUMS','utf8'))
 assert(!/(src|href)="\/(?!\/)|<base |localhost|file:\/\/|sourceMappingURL|gh[pousr]_[A-Za-z0-9]{25}/.test(html))
 return {names,digests,size,version}
}
