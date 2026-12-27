import {getPresageMode,createPresage} from '/presage-client.js'
import {draw} from './art.js'
import {chooseFormat} from '/capture/recorder.js'
const $=id=>document.getElementById(id)
const canvas=document.querySelector('canvas'), c=canvas.getContext('2d',{alpha:false})
const lines=Quiet.split("Some words need a little more time.\nEspecially the ones we say for the first time.\nA pause can be a very useful thing.\nIt lets the audience catch up.\nIt gives you space to change your mind.")
const offsets=lines.map((_,i)=>lines.slice(0,i).reduce((v,l)=>v+l.length,0))
const total=offsets.at(-1)+lines.at(-1).length
let session,clip,url,source,sim
const show=which=>{for(const k of ['setup','stage','review'])$(k).hidden=k!==which}
function reset(msg=''){
 show('setup');$('why').textContent=msg
 $('save').checked=$('agree').checked=false
 $('start').disabled=!sim;$('start').textContent=sim?'Try sample · camera off':'Start camera'
 $('stop').textContent=sim?'Stop sample':'Stop camera'
 $('notice').hidden=sim
}
$('agree').onchange=()=>{$('start').disabled=!$('agree').checked}
$('retry').onclick=()=>{document.querySelector('video').pause();URL.revokeObjectURL(url);reset()}
$('stop').onclick=()=>session?.stop('Stopped.')
document.addEventListener('visibilitychange',()=>{if(document.hidden)session?.stop('The tab was hidden.')})
window.addEventListener('pagehide',()=>session?.stop('Page closed.'))
document.addEventListener('keydown',e=>{if(e.key==='Escape')session?.stop('Stopped.')})
$('start').onclick=async()=>{
 if(!source||session||document.hidden||(!sim&&!$('agree').checked))return
 const gate=new Quiet.Gate(),take=new Quiet.Take(),start=performance.now()
 const s={sim,lines,total,started:false,moving:false,talking:null,blinking:null,history:[],note:sim?'Camera off':'Looking for your face',cue:0,word:0,pace:0,constant:0,holdMs:0}
 let last=0,track=0,rec,stream,error=false,active=true,first=true,blink=null,client
 const chunks=[],capture=sim||$('save').checked
 let holdTimer=0,paintId=0,stopTimer=0,finishing=false,closed=false
 const current={stop}
 session=current
 function disconnect(){
   if(!active)return
   // Ignore late events, including any status fired synchronously by destroy().
   active=false
   client?.destroy()
 }
 function cancelHold(){
   clearTimeout(holdTimer);holdTimer=0
   cancelAnimationFrame(paintId);paintId=0
 }
 function cleanup(){
   if(closed)return
   closed=true
   disconnect()
   cancelHold()
   clearTimeout(stopTimer)
   stream?.getTracks().forEach(t=>t.stop())
   if(session===current)session=null
 }
 function finishVideo(reason){
   if(closed||finishing)return
   finishing=true
   cancelHold()
   if(rec&&rec.state!=='inactive'){
     $('state').textContent='Finishing video…'
     // Keep the canvas track alive through the last dataavailable and stop events.
     stopTimer=setTimeout(()=>{
       if(closed)return
       cleanup();reset('The recorder could not finalise the clip.')
     },5000)
     try{rec.stop();return}catch{error=true}
   }
   cleanup();reset(error?'Video capture stopped.':reason)
 }
 function stop(reason,holdLastFrame=false){
   if(closed||finishing)return
   disconnect()
   // User stop, Escape, page hide and errors also interrupt a pending hold.
   if(!holdLastFrame||document.hidden||error||rec?.state!=='recording')return finishVideo(reason)
   $('state').textContent=sim?'Finishing sample…':'Camera stopped · Finishing video…'
   const videoTrack=stream.getVideoTracks()[0]
   // captureStream samples at paint time. Repaint the measured frame without
   // ticking the gate, counters or history, even if requestFrame is unavailable.
   const still={...s,history:s.history.slice()}
   function paint(){
     if(closed||finishing)return
     draw(c,still)
     try{videoTrack?.requestFrame?.()}catch{}
     paintId=requestAnimationFrame(paint)
   }
   holdTimer=setTimeout(()=>finishVideo(reason),1000)
   paint()
 }
 if(capture){
   try{
     const format=MediaRecorder.isTypeSupported('video/webm;codecs=vp8')?'video/webm;codecs=vp8':chooseFormat(MediaRecorder)
     stream=canvas.captureStream(30)
     rec=new MediaRecorder(stream,{mimeType:format,videoBitsPerSecond:5200000})
     rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
     rec.onerror=()=>{error=true;stop('Video capture stopped.')}
     rec.onstop=()=>{
       if(closed)return
       cleanup()
       if(error||!chunks.length)return reset('The recorder did not produce a clip.')
       const blob=new Blob(chunks,{type:rec.mimeType})
       url=URL.createObjectURL(blob)
       document.querySelector('video').src=url
       $('download').href=url
       $('download').download=(sim?'QuietCue-practice-':'QuietCue-live-')+Date.now()+(blob.type.startsWith('video/mp4')?'.mp4':'.webm')
       $('summary').textContent=(sim?'Sample':'Camera stopped')+' · '+s.pace+' vs '+s.constant+' words · '+(blob.size/1e6).toFixed(1)+' MB'
       show('review')
     }
   }catch{return stop('This browser could not prepare a silent recording.')}
 }
 show('stage')
 $('state').textContent=sim?'Practice · camera off':'Starting SmartSpectra…'
 function frame(t){
   if(!active)return
   if(t-start>90000)return stop('The 90 second session ended.')
   const movement=gate.ready(t)
   s.talking=gate.sample
   s.blinking=gate.phase==='waiting'?null:blink
   s.moving=movement
   if(s.talking!==null&&first){
     first=false
     if(rec)try{rec.start(1000)}catch{return stop('Could not start the recorder.')}
   }
   if(movement)s.started=true
   if(s.started&&s.talking!==null){
     const dt=last?Math.max(0,t-last):0
     take.step(dt,135,movement)
     s.holdMs=movement?0:s.holdMs+Math.min(160,dt)
     last=t
   }else{last=0;s.holdMs=0}
   if(t-track>=100){track=t;s.history.push(s.talking);if(s.history.length>64)s.history.shift()}
   s.pace=Math.min(total,Math.floor(take.played));s.constant=Math.floor(take.baseline)
   s.cue=offsets.findLastIndex(x=>x<=s.pace)
   s.word=Math.min(lines[s.cue].length-1,s.pace-offsets[s.cue])
   draw(c,s)
   const status=s.talking===null?s.note:(!s.started?'Start reading':(s.moving?'Reading':'Holding your place')+'  ·  '+s.pace+' / '+s.constant)+(capture?'  ·  Recording':'')
   if($('state').textContent!==status)$('state').textContent=status
   if(take.played>=total)return stop('Take complete. Camera stopped.',true)
   if(s.holdMs>5500&&s.pace>=total-5)return stop('Final pause. Camera stopped.',true)
   requestAnimationFrame(frame)
 }
 client=createPresage({
   onSignal:e=>{if(active&&e.source===source){gate.push(e.talking,performance.now());blink=e.blinking}},
   onStatus:e=>{
     if(!active)return
     if(e.state==='error'||e.state==='stopped')return stop(e.message)
     if(e.state!=='ready'){gate.reset();s.note=e.message}
   }
 })
 requestAnimationFrame(frame)
 try{await client.start({consent:true})}catch{stop('Check the local camera connection.')}
}
try{source=await getPresageMode();sim=source==='synthetic';reset()}catch{$('why').textContent='The local studio is offline.'}
