/* QuietCue. A speech-activity gate, never a speech recognition system. */
(function(root){
  class Gate{
    constructor(){this.reset()}
    reset(){
      this.open=false;this.sample=null;this.since=0;this.last=-Infinity;this.phase="waiting"
    }
    push(flag,t){
      if(t<this.last || !Number.isFinite(t))return
      if(t-this.last>700){this.reset()}
      if(typeof flag!=="boolean"){this.reset();this.last=t;return}
      if(flag!==this.sample)this.since=t
      this.sample=flag;this.last=t
      if(flag && t-this.since>=160)this.open=true
      if(!flag && t-this.since>=260)this.open=false
    }
    ready(t){
      if(t-this.last>700){this.reset();return false}
      this.phase=this.sample===null?"waiting":this.open?"talking":"holding"
      return this.open
    }
  }
  class Take{
    constructor(){this.restart()}
    restart(){this.cursor=0;this.baseline=0;this.elapsed=0;this.compensated=0;this.played=0}
    step(dt,wpm,on){
      if(!Number.isFinite(dt) || dt<=0)return
      this.elapsed+=dt
      const words=Math.min(dt,160)*wpm/60000
      this.baseline+=words
      if(on){this.cursor+=words;this.played+=words}
      else this.compensated+=words
    }
  }
  function split(text){
    const out=[]
    for(const line of text.split(/\r?\n/)){
      let keep=[]
      for(const w of line.trim().split(/\s+/).filter(Boolean)){
        if(keep.length===9 || keep.length && keep.join(' ').length+w.length>51){out.push(keep);keep=[]}
        keep.push(w)
      }
      if(keep.length)out.push(keep)
    }
    return out
  }
  function sample(ms){
    const s=(ms/1000)%24
    return (s<3.2)||(s>6.55&&s<11.1)||(s>12.8&&s<19.3)||s>22.3
  }
  const api={Gate,Take,split,sample}
  if(typeof module!=="undefined")module.exports=api
  else root.Quiet=api
})(typeof window==="undefined"?null:window)
