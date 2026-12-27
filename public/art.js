// Fixed 1600 × 900 rehearsal stage. Only text, counters and derived flags.
export function draw(c,s) {
  const ink='#112a24', paper='#f4f6ec', pale='#a9c1b2', lime='#d2fb63',
    teal='#0f7155', grey='#52695f', mint='#d8e7d8', amber='#ffcd71', dark='#29493e'
  const sans='"Segoe UI",Arial,sans-serif',mono='Consolas,"Courier New",monospace'
  const box=(x,y,w,h,color,r=0)=>{
    if(w<=0||h<=0)return
    c.fillStyle=color
    c.beginPath()
    c.roundRect(x,y,w,h,Math.min(r,w/2,h/2))
    c.fill()
  }
  const dot=(x,y,r,color)=>{
    c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()
  }
  const font=(size,weight=500,face=sans)=>{c.font=weight+' '+size+'px '+face}
  const width=t=>c.measureText(t).width
  function text(value,x,y,size,color,max,weight=500,right=false,face=sans){
    const t=String(value)
    font(size,weight,face)
    const w=width(t)
    if(w>max)font(size*max/w,weight,face)
    c.fillStyle=color;c.textAlign=right?'right':'left';c.fillText(t,x,y)
  }
  const tag=(value,x,y,color,max,end=false)=>text(value,x,y,23,color,max,600,end,mono)
  const flag=b=>b===true?'YES':b===false?'NO':'—'
  const num=n=>String(n).padStart(2,'0')
  const total=Math.max(1,s.total||38),pace=Math.max(0,s.pace||0),constant=Math.max(0,s.constant||0)
  const lines=s.lines||[],index=Math.max(0,Math.min(lines.length-1,s.cue||0))
  const words=lines[index]||[],fresh=typeof s.talking==='boolean'
  const complete=pace>=total, active=fresh&&s.moving&&s.started&&!complete
  const colour=!fresh?amber:active||complete?lime:paper
  const hold=Math.max(0,s.holdMs||0)
  c.save()
  c.globalAlpha=1;c.textBaseline='alphabetic';c.textAlign='left'
  box(0,0,1600,900,paper)
  dot(76,63,30,ink)
  box(90,77,24,10,ink,5)
  box(66,51,6,24,lime,3);box(80,51,6,24,lime,3)
  text('QuietCue',127,79,46,ink,253,700)
  tag(s.sim?'SIMULATED   /   CAMERA OFF':'PRESAGE SMARTSPECTRA',1550,72,teal,590,true)

  // Reading surface
  box(42,122,982,734,ink,42)
  dot(99,183,8,colour)
  tag(s.sim?'PRACTICE':fresh?'LIVE':'WAITING',123,191,colour,330)
  tag('CUE  '+num(index+1)+' / '+num(lines.length),974,191,pale,310,true)
  box(92,224,882,4,dark,2)
  box(92,222,882*Math.min(1,pace/total),8,lime,4)
  const heading=!fresh?(s.sim?'Preparing practice':'Face the camera'):!s.started?'Start reading':
    complete?'Reading complete':active?'Moving with you':'Holding your place'
  text(heading,92,304,43,colour,878,650)

  // Balance the two lines by rendered width, keeping every word intact.
  let size=78,bestBreak=words.length
  font(size,700)
  if(words.length>1 && width(words.join(' '))>852){
    let best=Infinity
    for(let n=1;n<words.length;n++){
      const cost=Math.max(width(words.slice(0,n).join(' ')),width(words.slice(n).join(' ')))
      if(cost<best){best=cost;bestBreak=n}
    }
  }
  const rows=[words.slice(0,bestBreak)]
  if(bestBreak<words.length)rows.push(words.slice(bestBreak))
  const widest=Math.max(1,...rows.map(row=>width(row.join(' '))))
  size*=Math.min(1,852/widest)
  font(size,700)
  const space=width(' ')
  let pos=0,baseline=462+size*.34-(rows.length-1)*size*.68
  c.textAlign='left'
  for(const row of rows){
    let x=94
    for(const word of row){
      const w=width(word),highlight=!complete&&pos===s.word
      if(highlight)box(x-8,baseline-size*.83,w+16,size*1.10,lime,14)
      c.fillStyle=highlight?ink:complete||pos<s.word?pale:paper
      c.fillText(word,x,baseline)
      x+=w+space;pos++
    }
    baseline+=size*1.36
  }
  const prompt=!fresh?(s.note||'Waiting for a stable speaking signal.'):
    complete?'Take complete. Stop and review your recording.':
    index===1?'After this sentence, pause for 3 seconds.':
    hold>=500?'Continue whenever you’re ready.':
    index===lines.length-1?'Last line. Stop when you finish.':
    'Next   /   '+(lines[index+1]||[]).join(' ')
  text(prompt,93,631,30,index===1&&fresh?amber:pale,876,500)
  box(92,670,882,2,dark)
  const history=(s.history||[]).slice(-64),start=64-history.length
  for(let i=0;i<64;i++){
    const v=history[i-start],h=v===true?46:v===false?12:6
    box(94+i*13.88,728-h/2,8,h,v===true?lime:v===false?pale:v===null?amber:dark,4)
  }
  tag('TALKING  '+flag(s.talking),93,802,paper,390)
  tag('BLINK  '+flag(fresh?s.blinking:null),974,802,paper,370,true)

  // Both bars always share one scale, including when the timer passes the last cue.
  box(1048,122,510,734,'#ffffff',42)
  text('Script position',1090,199,39,ink,417,700)
  tag('135 WPM   /   '+total+' WORDS',1091,246,grey,425)
  box(1090,278,426,2,mint)
  function bar(y,label,count,color){
    text(label,1090,y,30,ink,310,600)
    text(count,1516,y,44,color,103,700,true)
    box(1090,y+24,426,23,mint,12)
    box(1090,y+24,426*count/Math.max(total,pace,constant),23,color,12)
  }
  bar(353,'Steady timer',constant,grey)
  bar(501,'QuietCue',pace,teal)
  box(1068,603,470,233,teal,30)
  text('Words held back',1101,661,33,'white',400,650)
  text(Math.max(0,constant-pace),1100,782,106,lime,180,700)
  const paused=fresh&&s.started&&!s.moving&&!complete&&hold>=500
  text(paused?'Holding for':!fresh?'Waiting for':'Same script',1505,733,24,mint,207,500,true)
  text(paused?(hold/1000).toFixed(1)+' s':!fresh?'a signal':'Same speed',1505,778,paused?36:25,paper,209,650,true)
  c.restore()
}
