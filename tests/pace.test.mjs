import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const context={window:{}}
vm.runInNewContext(fs.readFileSync(new URL('../public/pace.js',import.meta.url),'utf8'),context)
const {Gate,Take,split,sample}=context.window.Quiet
test('A single mouth movement cannot start the script',()=>{
 const g=new Gate()
 g.push(true,0);g.push(false,100);assert.equal(g.ready(120),false)
 g.push(true,190);g.push(true,360);assert.equal(g.ready(360),true)
 g.push(false,395);g.push(true,540);assert.equal(g.ready(545),true)
 g.push(false,600);g.push(false,880);assert.equal(g.ready(880),false)
})
test('Occlusion and stale data hold the cue',()=>{
 for(const t of [null,undefined,NaN,1]){
   const g=new Gate();g.push(true,0);g.push(true,200)
   assert.equal(g.ready(201),true);g.push(t,210);assert.equal(g.ready(220),false)
   g.push(true,400);g.push(true,600);assert.equal(g.ready(1310),false)
 }
})
test('A delayed packet cannot advance the script',()=>{
 const g=new Gate();g.push(false,700);g.push(true,10);assert.equal(g.ready(720),false)
})
test('Cue words are preserved, including non-English scripts',()=>{
 for(const raw of ['foo. Kaixo, mundua!','मेरा नाम है।','مرحبا بالعالم','<img src=x>','東京 '+('word '.repeat(80))]){
   const ls=split(raw);assert.equal(ls.flat().join(' '),raw.trim());assert(ls.every(x=>x.length<=9))
 }
})
test('Simulated holds preserve counts over 490 pace and sampling combinations',()=>{
 let runs=0
 for(let wpm=65;wpm<=235;wpm+=5)for(let dt=18;dt<=70;dt+=4){
   let g=new Gate(), take=new Take()
   for(let t=0;t<24000;t+=dt){
     g.push(sample(t),t);const on=g.ready(t),before=take.cursor
     take.step(dt,wpm,on)
     if(!on)assert.equal(take.cursor,before)
     assert(take.cursor<=take.baseline+1e-6)
   }
   assert(Math.abs(take.baseline-take.played-take.compensated)<1e-6)
   assert(take.compensated>5)
   runs++
 }
 assert.equal(runs,490)
})
test('A background tab cannot advance by a full minute in one frame',()=>{
 const t=new Take();t.step(60000,135,true);assert(t.cursor<1)
})
