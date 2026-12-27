import test from 'node:test';
import assert from 'node:assert/strict';
import {recordTab, chooseFormat, elapsedLabel} from './recorder.js';

const origin = 'http://127.0.0.1:4173';
async function fixture(overrides={}){
  const result = {calls:0,steps:[],errors:[],clips:[],configs:[],constructs:0};
  const track = Object.assign(new EventTarget(), {
    readyState:'live',
    getSettings:()=>({displaySurface:'browser'}),
    getCaptureHandle:()=>({origin,handle:'only-this-tab'}),
    stop(){ this.readyState='ended'; }
  }, overrides.track);
  const stream = {getTracks:()=>overrides.extra?[track,overrides.extra]:[track],getVideoTracks:()=>[track]};
  class Recorder extends EventTarget {
    static isTypeSupported(type){ return type==='video/webm'; }
    constructor(s,options){
      super(); result.constructs++; assert.equal(s,stream);
      this.mimeType = options.mimeType; this.state='inactive';
      result.recorder=this;
    }
    start(){this.state='recording';}
    stop(){
      this.state='inactive';
      if(!overrides.empty)this.dispatchEvent(Object.assign(new Event('dataavailable'),
        {data:new Blob(['synthetic'],{type:this.mimeType})}));
      this.dispatchEvent(new Event('stop'));
    }
  }
  const devices = {
    setCaptureHandleConfig(config){result.configs.push(config);},
    getDisplayMedia(options){
      result.calls++;
      result.options=options;
      if(overrides.cancel)throw new DOMException('cancelled','NotAllowedError');
      return Promise.resolve(stream);
    }
  };
  result.track=track;
  await recordTab({devices,Recorder,origin,handle:'only-this-tab',consent:true,
    visible:()=>true,onStarted:s=>result.session=s,onDone:c=>result.clips.push(c),
    onError:message=>result.errors.push(message),...overrides.params});
  return result;
}

test('Requires affirmative consent and foreground tab',async()=>{
  for (const params of [{consent:false},{consent:1},{visible:()=>false}]) {
    const r=await fixture({params});
    assert.equal(r.calls,0);
    assert.equal(r.constructs,0);
    assert.equal(r.errors.length,1);
  }
});

test('Wrong tab, entire screen, wrong origin and unverifiable media cannot start a recorder',async()=>{
  for (const track of [
    {getCaptureHandle:()=>({origin,handle:'different-tab'})},
    {getCaptureHandle:()=>({origin:'https://example.invalid',handle:'only-this-tab'})},
    {getSettings:()=>({displaySurface:'window'})},
    {getSettings:()=>({displaySurface:'monitor'})},
    {getCaptureHandle:undefined}, {getCaptureHandle:()=>null}
  ]) {
    const r=await fixture({track});
    assert.equal(r.constructs,0);
    assert.equal(r.track.readyState,'ended');
    assert.equal(r.errors.length,1);
    assert.equal(r.clips.length,0);
  }
});

test('An unexpected extra track stops all capture immediately',async()=>{
  let extraStopped=false;
  const r=await fixture({extra:{stop(){extraStopped=true;}}});
  assert.equal(r.constructs,0);
  assert.equal(r.track.readyState,'ended');
  assert.ok(extraStopped);
});

test('Cancelled picker clears its handle and never starts encoding',async()=>{
  const r=await fixture({cancel:true});
  assert.equal(r.constructs,0);
  assert.deepEqual(r.configs.at(-1),{});
  assert.match(r.errors[0],/cancelled/);
});

test('Successful take uses one silent track and finishes exactly once',async()=>{
  const r=await fixture();
  assert.deepEqual(r.configs[0],{exposeOrigin:true,handle:'only-this-tab',permittedOrigins:[origin]});
  assert.equal(r.options.audio,false);
  assert.equal(r.options.surfaceSwitching,'exclude');
  assert.equal(r.options.selfBrowserSurface,'include');
  assert.equal(r.options.monitorTypeSurfaces,'exclude');
  r.session.stop();r.session.stop();
  assert.equal(r.track.readyState,'ended');
  assert.equal(r.errors.length,0);
  assert.equal(r.clips.length,1);
  assert.equal(r.clips[0].extension,'webm');
  assert.equal(await r.clips[0].blob.text(),'synthetic');
});

test('Identity change discards the clip and stops the track',async()=>{
  const r=await fixture();
  r.track.getCaptureHandle=()=>null;
  r.track.dispatchEvent(new Event('capturehandlechange'));
  r.recorder.dispatchEvent(new Event('stop'));
  assert.equal(r.track.readyState,'ended');
  assert.equal(r.errors.length,1);
  assert.equal(r.clips.length,0);
});

test('MediaRecorder errors and empty captures never produce a download',async()=>{
  const r=await fixture();
  r.recorder.dispatchEvent(new Event('error'));
  assert.equal(r.errors.length,1);
  assert.equal(r.track.readyState,'ended');
  assert.equal(r.clips.length,0);
  const empty=await fixture({empty:true});
  empty.session.stop();
  assert.equal(empty.errors.length,1);
  assert.equal(empty.clips.length,0);
});

test('Browser share termination and timeout both finalize a take',async()=>{
  const a=await fixture();
  a.track.dispatchEvent(new Event('ended'));
  assert.equal(a.clips.length,1);
  const b=await fixture({params:{maxMs:5}});
  await new Promise(r=>setTimeout(r,30));
  assert.equal(b.clips.length,1);
  assert.equal(b.track.readyState,'ended');
});

test('Supported MP4 preferred, WebM supported as fallback, elapsed time minute transition',()=>{
  assert.match(chooseFormat({isTypeSupported:()=>true}),/^video\/mp4/);
  assert.equal(chooseFormat({isTypeSupported:()=>false}),undefined);
  assert.equal(elapsedLabel(59999),'00:59');
  assert.equal(elapsedLabel(180000),'03:00');
});
