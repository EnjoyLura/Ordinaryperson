import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,PerspectiveCamera} from 'three'
import {createFlight} from '../src/flight.js'
import {direct,place,shots,exposure} from '../scripts/soar-plan.js'

function play(shot,tall){
 const actor=()=>({root:new Group(),update(){}})
 const camera=new PerspectiveCamera(53,tall?9/16:16/9,.12,24000)
 const f=createFlight({ground:()=>0,forest:()=>0},actor(),actor(),camera)
 const initial=place(shot,f),keys=new Set(),joy={}
 const start=-Math.round(shot.warm*60),views=[]
 let onsets=0
 for(let i=start;i<shot.frames;i++){
   const lens=direct(shot,i/60*shot.rate,initial,f,keys,joy,tall)
   const launches=f.launches
   f.step(i===start?0:shot.rate/60,keys,joy)
   if(i<0)continue
   views.push(lens)
   onsets+=f.launches-launches
   assert(Object.values(lens).every(Number.isFinite),shot.name)
   assert(Math.abs(lens.orbit)<Math.PI/3&&lens.distance>3&&lens.fov<80,shot.name)
   assert.equal(f.gait.phase,'air',shot.name)
   assert.equal(f.gait.weight,0,shot.name)
   assert.equal(f.flight,Number(!!shot.light),shot.name)
   assert(f.speed>9,shot.name)
   if(shot.index>0)assert(f.burst>.53,shot.name+' repeated a shockwave')
 }
 return {views,f,onsets}
}

test('Both 4K framings have 3600 airborne frames, one opening dash, one form per take',()=>{
 let total=0
 for(const shot of shots){
   assert.equal(shot.start*60,total)
   assert.equal(shot.frames%45,0)
   const wide=play(shot,false),tall=play(shot,true)
   assert(tall.views[0].fov>wide.views[0].fov)
   assert(wide.f.p.distanceTo(tall.f.p)<1e-6)
   assert.equal(wide.onsets,shot.index===0?1:0)
   assert.equal(tall.onsets,wide.onsets)
   if(shot.name==='霁色')assert(wide.f.weather.bow>.4)
   total+=shot.frames
 }
 assert.equal(total,3600)
})

test('The ending stays in motion and fades during a continuous two-rider pullback',()=>{
 const end=shots.at(-1)
 assert(end.frames>=8*60)
 for(const tall of [false,true]){
   const {views,f}=play(end,tall)
   assert(f.escort.active&&f.speed>22&&f.flight===0)
   assert(views.at(-1).distance>2*views[0].distance)
   assert.equal(exposure(end,end.frames-120),1)
   assert.equal(exposure(end,end.frames-1),0)
   for(let i=end.frames-120;i<end.frames;i++){
     assert(views[i].distance>=views[i-1].distance)
     assert(exposure(end,i)<=exposure(end,i-1))
   }
 }
})