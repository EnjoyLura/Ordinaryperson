import {test} from 'node:test'
import assert from 'node:assert/strict'
import {presets,frameSize,timecode,recordGame,finiteTimeline} from '../src/recording.js'

test('Recording fits both portrait and landscape frames inside the chosen cap',()=>{
 assert.deepEqual(frameSize(3840,2160,presets[0]),[1920,1080])
 assert.deepEqual(frameSize(3840,2160,presets[1]),[3840,2160])
 assert.deepEqual(frameSize(1440,3200,presets[1]),[1440,3200])
 assert.deepEqual(frameSize(1440,3200,presets[2]),[864,1920])
 for(const p of presets){
   for(const [w,h]of [[881,495],[630,876],[1680,1050],[3813,1850],[2160,4060]]){
     const [x,y]=frameSize(w,h,p)
     assert.equal((x|y)&1,0)
     assert(x<=w&&y<=h)
     assert(Math.max(x,y)<=p.long&&Math.min(x,y)<=p.short)
     assert(Math.abs(x/y-w/h)<.006)
   }
 }
 assert.equal(timecode(65090),'01:05')
 assert.equal(timecode(7500123),'02:05:00')
})

function fixture(t,accept){
 const stats={released:0,stopped:0,draws:[],attempts:[],completed:[]}
 const video={stop(){stats.stopped++}}
 const stream={getVideoTracks:()=>[video],addTrack(a){assert.equal(a,'game')}}
 const source={width:1920,height:1080}
 const sound={capture:()=>({track:'game',release(){stats.released++}})}
 const ctx={drawImage(c,...args){assert.equal(c,source);stats.draws.push(args)},fillRect(){}}
 const doc={createElement(){return {getContext:()=>ctx,captureStream:()=>stream}}}
 class Recorder{
   static isTypeSupported(){return true}
   constructor(input,options){
     assert.equal(input,stream)
     this.mimeType=options.mimeType||'video/webm'
     stats.attempts.push(this.mimeType)
     if(!accept(this.mimeType))throw Error('Unsupported')
     stats.encoder=this
   }
   start(){this.state='recording'}
   stop(){this.state='inactive';this.onstop()}
   pause(){this.state='paused'}
   resume(){this.state='recording'}
 }
 globalThis.document=doc
 globalThis.MediaRecorder=Recorder
 t.after(()=>{delete globalThis.document;delete globalThis.MediaRecorder})
 stats.start=()=>recordGame(source,sound,presets[0],(...result)=>stats.completed.push(result))
 stats.loseCanvas=()=>{ctx.drawImage=()=>{throw Error('Lost')}}
 stats.resize=()=>{source.width=1080;source.height=1920}
 return stats
}
test('Fallback, pause, rotation and stop preserve game sound, original canvas and output size',async t=>{
 const s=fixture(t,mime=>mime.startsWith('video/webm'))
 const r=s.start()
 assert.equal(s.attempts.length,4)
 assert.equal(r.audio,true)
 assert.equal(s.draws.length,1)
 const now=performance.now()+100
 r.frame(now,false)
 r.frame(now+1,false)
 assert.equal(s.draws.length,2)
 r.frame(now+30,true)
 assert.equal(s.encoder.state,'paused')
 assert.equal(r.elapsed(now+30),r.elapsed(now+2400))
 s.resize()
 r.frame(now+2540,false)
 assert.equal(s.encoder.state,'recording')
 assert.deepEqual(s.draws.at(-1),[656,0,608,1080])
 s.encoder.ondataavailable({data:new Blob(['part 1'])})
 s.encoder.ondataavailable({data:new Blob(['part 2'])})
 r.stop();r.stop()
 assert.equal(s.completed.length,1)
 assert.equal(s.completed[0][0].type,'video/webm')
 assert.equal(await s.completed[0][0].text(),'part 1part 2')
 assert.equal(s.completed[0][1],false)
 assert.equal(s.released,1);assert.equal(s.stopped,1)
})
test('Asynchronous hardware rejection retries a codec and partial clips survive an interruption',t=>{
 const s=fixture(t,()=>true)
 const r=s.start()
 s.encoder.onerror()
 s.encoder.stop()
 assert.equal(s.completed.length,0)
 assert.equal(s.attempts.length,2)
 s.encoder.ondataavailable({data:new Blob(['data'])})
 s.encoder.onerror()
 s.encoder.stop()
 assert.equal(s.completed[0][0].type,'video/mp4')
 assert.equal(s.completed[0][1],true)
 assert.equal(s.released,1);assert.equal(s.stopped,1)
 r.stop()
 assert.equal(s.stopped,1)
})
test('Encoder failure and empty recordings release the video track and game audio tap',t=>{
 const s=fixture(t,()=>false)
 assert.throws(()=>s.start())
 assert.equal(s.released,1);assert.equal(s.stopped,1)
 const playable=fixture(t,()=>true)
 playable.start().stop()
 assert.equal(playable.completed[0][0],null)
 assert.equal(playable.released,1);assert.equal(playable.stopped,1)
})

test('A lost canvas ends the recording without ending the game loop',t=>{
 const s=fixture(t,()=>true)
 const r=s.start()
 s.encoder.ondataavailable({data:new Blob(['partial'])})
 s.loseCanvas()
 r.frame(performance.now()+240,false)
 assert.equal(s.completed[0][1],true)
 assert.equal(s.completed[0][0].size,7)
 assert.equal(s.released,1);assert.equal(s.stopped,1)
})

test('Only streaming WebM without a duration gets an initial seekable timeline',async()=>{
 const data=Buffer.from('1a45dfa3801853806701ffffffffffffff1549a966992ad7b1830f42404d80864368726f6d655741864368726f6d651654ae6bfdaebcd7','hex')
 const file=new Blob([data],{type:'video/webm'})
 const stamped=await finiteTimeline(file,3801.25)
 const bytes=Buffer.from(await stamped.arrayBuffer())
 assert.equal(bytes.length,data.length+11)
 assert.equal(bytes.readDoubleBE(bytes.indexOf(Buffer.from('448988','hex'))+3),3801.25)
 assert(bytes.subarray(-8).equals(data.subarray(-8)))
 assert.equal(await finiteTimeline(stamped,2000),stamped)
 const unknown=new Blob([data.slice(0,30)],{type:'video/webm'})
 assert.equal(await finiteTimeline(unknown,2000),unknown)
 const movie=new Blob([data],{type:'video/mp4'})
 assert.equal(await finiteTimeline(movie,2000),movie)
})
