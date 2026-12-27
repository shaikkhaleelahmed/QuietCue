'use strict'
const $=id=>document.getElementById(id), set=(id,text)=>{if($(id).textContent!==text)$(id).textContent=text}
const demoText="Some words need a little more time.\nEspecially the ones we say for the first time.\nA pause can be a very useful thing.\nIt lets the audience catch up.\nIt gives you space to change your mind.\nTake a moment here.\nWhen you are ready, begin again.\nThe right pace is the one you choose."
let text=demoText,lines,offsets,total,idx=0,now=-1,version=0,mode='demo',connect=null,backend='offline',running=false,finished=false,phase='',lastTime=0,ts=0,statusText='',blink=null
const gate=new Quiet.Gate(),take=new Quiet.Take()
let liveReady=false
const segments=Array.from({length:42},(_,i)=>{let d=document.createElement('i');$('signal').append(d);return d})
function chart(high){
  segments.push(segments.shift());$('signal').append(segments.at(-1))
  segments.at(-1).style.height=(high?(16+24*Math.abs(Math.sin(take.elapsed*.007))):4)+'px'
}
function resetSignal(){segments.forEach(x=>x.style.height='4px');gate.reset();blink=null;liveReady=false}
const two=x=>String(x).padStart(2,'0')
function words(){
  lines=Quiet.split(text);total=0;offsets=lines.map(l=>{const v=total;total+=l.length;return v})
  set('words',total+' WORDS');idx=-1;now=-1
}
function showCue(){
  let at=Math.min(Math.floor(take.cursor),total-1)
  let index=offsets.findLastIndex(v=>v<=at)
  if(index!==idx){
    idx=index
    set('lineNum',two(idx+1)+' / '+two(lines.length))
    set('previous',idx?lines[idx-1].join(' '):'')
    set('next',lines[idx+1]?.join(' ')||'')
    let el=$('current')
    el.replaceChildren()
    for(const w of lines[idx]){
      let span=document.createElement('span');span.textContent=w
      if(el.childNodes.length)el.append(' ')
      el.append(span)
    }
    now=-1
  }
  if(now!==at||finished){
    now=at
    ;[...$('current').children].forEach((e,i)=>e.className=finished||i+offsets[idx]<at?'read':i+offsets[idx]===at?'now':'')
  }
  $('done').style.width=Math.min(100,take.cursor/total*100)+'%'
  const standard=Math.floor(take.baseline),real=Math.floor(take.played)
  set('baseline',standard);set('paced',real);set('delta',standard-real)
  let full=Math.max(1,Math.ceil(total),standard)
  for(const [id,v] of [['timerbar',standard],['pacebar',real]]){$(id).max=full;$(id).value=v}
  set('clock',two(Math.floor(take.elapsed/60000))+':'+two(Math.floor(take.elapsed/1000)%60))
  $('back').disabled=idx===0&&take.cursor<1
  $('forward').disabled=idx===lines.length-1
}
function state(title,detail){
  if(title!==phase){phase=title;set('mode',title)}
  set('hint',detail)
}
function buttons(){
  const waiting=mode==='live'&&!liveReady
  $('run').disabled=waiting&&!running
  set('run',finished?'Rehearse again':running?'Pause':waiting?'Waiting':take.elapsed?'Resume':mode==='demo'?'Start demo':'Start')
  set('live',mode==='live'?'Stop camera':'Connect camera')
  set('source',waiting?'PRESAGE · WAITING':mode==='live'?'PRESAGE · LIVE':mode==='demo'?'GUIDED DEMO':'MANUAL PACE')
  document.body.dataset.live=String(mode==='live')
  $('emergency').hidden=mode!=='live'
  set('privacy',mode==='live'?'Camera session · No mic':'Camera off · No mic')
  if(mode==='live')showFlags()
  else set('notice',mode==='demo'?'Simulated input · no camera or microphone needed':'Constant speed · camera is off')
  $('demoMode').setAttribute('aria-pressed',String(mode==='demo'))
  $('manualMode').setAttribute('aria-pressed',String(mode==='manual'))
}
function showFlags(){
  const flag=value=>typeof value==='boolean'?(value?'yes':'no'):'—'
  set('notice','SmartSpectra · talking '+flag(gate.sample)+' · blink '+flag(blink)+' · No microphone')
}
function refreshLive(t){
  // A valid false means silence. Unknown or expired input must freeze BOTH clocks.
  gate.ready(t)
  const fresh=typeof gate.sample==='boolean'
  if(!fresh){blink=null;lastTime=0}
  if(liveReady!==fresh){
    liveReady=fresh;lastTime=0;buttons()
    if(fresh&&!running)state('Live signal ready',take.elapsed?'Press Resume when ready.':'Press Start, then read at your own pace.')
  }
  if(!fresh)state('Waiting for signal',statusText||'Look towards the camera in even light. Both counters wait for a stable signal.')
}
function reset(){
  take.restart();running=false;finished=false;idx=-1;now=-1;lastTime=0;resetSignal()
  if(mode==='live')refreshLive(performance.now())
  else state('Ready to rehearse',mode==='demo'?'Play a sample pause. Watch how the current word stays in place, then picks up again.':'Start a steady pace. Use Space to hold or resume.')
  buttons();showCue()
}
function disconnect(){
  ++version
  if(connect){const c=connect;connect=null;c.stop();c.destroy?.()}
  resetSignal();statusText=''
}
function choose(s){disconnect();mode=s;reset()}
function endLive(msg){
  if(mode!=='live')return
  disconnect();running=false;mode='manual';buttons()
  state('Camera stopped',msg);set('notice',msg)
}
function toggle(){
  if(mode==='live'&&!running){refreshLive(performance.now());if(!liveReady)return}
  if(finished)reset()
  running=!running;lastTime=0
  if(!running)state('On pause','Your place is saved. Resume when ready.')
  buttons()
}
function step(t){
  if(mode==='live')refreshLive(t)
  if(running&&(mode!=='live'||liveReady)){
    let dt=lastTime?t-lastTime:0;lastTime=t
    if(mode==='demo')gate.push(Quiet.sample(take.elapsed),t)
    const active=mode==='manual'||(mode==='live'?gate.open:gate.ready(t))
    take.step(dt,Number($('speed').value),active)
    if(t-ts>92){chart(active);ts=t}
    if(mode==='manual')state('Steady pace','Manual mode keeps scrolling. Space pauses immediately.')
    else if(gate.phase==='waiting')state('Holding your place',statusText||'Waiting for a fresh face signal. No movement until speech is visible.')
    else if(active)state('Moving with you',mode==='demo'?'Simulated speech is on. Both pace bars advance.':'Visible speech activity. The highlighted word follows your selected speed.')
    else state('Holding your place',mode==='demo'?'The demo speaker paused. Only the constant-speed bar keeps moving.':'No visible speech. Your place is held until you start again.')
    if(take.cursor>=total){
      running=false;finished=true
      if(mode==='live')endLive('Camera released at end of take.')
      state('Take complete','The constant-speed prompt moved '+(Math.floor(take.baseline)-Math.floor(take.played))+' extra words during holds. Replay or edit your script.')
      buttons()
    }
    showCue()
  }
  requestAnimationFrame(step)
}
function jump(diff){
  let target=Math.min(lines.length-1,Math.max(0,idx+diff))
  take.cursor=offsets[target];finished=false;now=-1;buttons();showCue()
}
function focus(){document.body.classList.toggle('focused');set('focusMode',document.body.classList.contains('focused')?'Exit focus':'Focus')}
$('run').onclick=toggle;$('reset').onclick=reset
$('back').onclick=()=>jump(-1);$('forward').onclick=()=>jump(1)
$('focusMode').onclick=focus
$('mirror').onclick=()=>$('mirror').setAttribute('aria-pressed',String($('mirrorarea').classList.toggle('reverse')))
$('size').onclick=()=>$('size').setAttribute('aria-pressed',String(document.body.classList.toggle('large')))
$('manualMode').onclick=()=>choose('manual');$('demoMode').onclick=()=>choose('demo')
$('speed').oninput=()=>set('showSpeed',$('speed').value+' wpm')
for(const e of document.querySelectorAll('[data-dismiss]'))e.onclick=()=>e.closest('dialog').close()
$('edit').onclick=()=>{
 if(mode==='live')endLive('Camera released before editing.')
 if(running)toggle()
 $('script').value=text;$('nameInput').value=$('headline').textContent
 $('editor').showModal()
}
$('scriptForm').onsubmit=e=>{
 e.preventDefault()
 let src=$('script').value.trim(),title=$('nameInput').value.trim()
 if(!src||!title){$(src?'nameInput':'script').focus();return}
 text=src;set('headline',title);$('editor').close();words();reset()
}
document.addEventListener('keydown',e=>{
 if(e.metaKey||e.ctrlKey||e.altKey||document.querySelector('dialog[open]'))return
 if(e.key==='Escape'&&document.body.classList.contains('focused')){focus();return}
 if(e.target.tagName==='INPUT'||e.target.tagName==='TEXTAREA')return
 if(e.code==='Space'&&e.target.tagName==='BUTTON'&&e.target.matches(':focus-visible'))return
 const fn={Space:toggle,ArrowLeft:()=>jump(-1),ArrowRight:()=>jump(1),KeyF:focus}[e.code]
 if(fn){e.preventDefault();if(!e.repeat)fn()}
})
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){if(mode==='live')endLive('Camera released because the tab was hidden.');if(running)toggle()}
})
let api=null
function note(){
 const ready=backend==='presage'
 set('cameraNote',ready?'Live integration available. Speak in steady light. Silent mouth movement can also advance the script.':'Camera unavailable in this preview. Start the local Presage host with a developer key to enable live mode. Demo and manual modes work offline.')
 $('consent').disabled=!ready
 $('startLive').disabled=!ready||!$('consent').checked
}
function permission(){
 if(mode==='live')endLive('Camera stopped to review privacy.')
 if(running)toggle()
 $('consent').checked=false;note();$('permission').showModal()
}
$('consent').onchange=note
$('emergency').onclick=()=>endLive('Camera stopped. Your position is saved.')
$('access').onclick=permission
$('live').onclick=()=>mode==='live'?endLive('Camera stopped. Continue manually or reconnect.'):permission()
$('startLive').onclick=async()=>{
 if(!api||backend!=='presage'||!$('consent').checked)return
 $('permission').close();choose('live');let my=version
 const c=api.createPresage({
  onSignal:s=>{
   if(my!==version||s.source!=='presage')return
   const t=performance.now()
   if(t-gate.last>700)lastTime=0
   gate.push(s.talking,t);blink=s.blinking
   refreshLive(t);showFlags()
  },
  onStatus:s=>{
   if(my!==version)return
   if(s.state==='error'||s.state==='stopped'){endLive(s.message);return}
   statusText=s.state==='ready'?'':s.message
   if(s.state!=='ready'){gate.reset();refreshLive(performance.now());showFlags()}
  }})
 connect=c
 try{await c.start({consent:true})}catch(e){if(my===version)endLive('Camera could not start. Check the local host and permissions.')}
}
words();reset();requestAnimationFrame(step)
if(location.protocol==='http:'&&['127.0.0.1','localhost'].includes(location.hostname)){
 if(new URLSearchParams(location.search).get('record')==='1')import('/capture/recorder.js').catch(()=>set('notice','This browser cannot load the optional recorder.'))
 import('/presage-client.js').then(async m=>{api=m;backend=await api.getPresageMode();$('terms').href='/presage-terms.html';note()}).catch(()=>{backend='offline';note()})
}
