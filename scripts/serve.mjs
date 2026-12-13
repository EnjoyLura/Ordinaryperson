import http from 'node:http'
import {readFile} from 'node:fs/promises'
import path from 'node:path'
const base=path.resolve('dist')
const types={html:'text/html; charset=utf-8',js:'text/javascript',txt:'text/plain; charset=utf-8',css:'text/css',jpg:'image/jpeg',png:'image/png',webp:'image/webp',avif:'image/avif',woff2:'font/woff2',mp3:'audio/mpeg',ogg:'audio/ogg'}
http.createServer(async(req,res)=>{
 try{
 const page=decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/^\/jianyou\//,'/').replace(/\/$/,'/index.html')
 const file=path.resolve(base,'.'+page)
 if(!file.startsWith(base+path.sep))throw Error('Outside site')
 const content=await readFile(file)
 res.writeHead(200,{'Cache-Control':'no-cache','Content-Type':types[file.split('.').pop()]||'application/octet-stream'})
 res.end(content)
 }catch{res.writeHead(404);res.end('Not found')}
}).listen(Number(process.argv[2]||4189),'127.0.0.1',()=>console.log('Serving Jianyou on loopback'))
