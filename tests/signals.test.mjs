import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeReducer, openCamera} from '../signals.mjs';

const sample = (detected, timestamp, stable=true) => ({detected,timestamp,stable});
function harness() {
  let clock = 123;
  const output = [];
  const reducer = makeReducer('synthetic', event => output.push(event), () => clock);
  return {reducer,output, advance:ms => { clock += ms; reducer.expire(); },
    flags:() => output.filter(e => 'talking' in e),
    states:() => output.filter(e => 'state' in e).map(e => e.state)};
}

test('Batch preserves blink edges and only forwards two scalar flags with relative time', () => {
  const h = harness();
  h.reducer.metrics({
    talking:[sample(true,5000)],
    blinking:[sample(false,5060),sample(true,5040),sample(false,5000)],
    landmarks:[{private:'ignore'}]
  });
  assert.deepEqual(h.flags().map(e => [e.blinking, e.talking]), [[false,true],[true,true],[false,true]]);
  assert.deepEqual(Object.keys(h.flags()[0]).sort(), ['blinking','source','tMs','talking']);
  assert.deepEqual(h.states(),['ready']);
  assert.equal(h.flags()[0].tMs,0);
});

test('Missing, stale or unstable values are not classified as silence', () => {
  const h = harness();
  h.reducer.metrics({blinking:[sample(true,101)]});
  assert.equal(h.flags().at(-1).talking, null);
  h.reducer.metrics({talking:[sample(true,110)]});
  h.reducer.metrics({talking:[sample(false,124,false)]});
  assert.equal(h.flags().at(-1).talking,null);
  h.reducer.metrics({talking:[sample(false,126)]});
  assert.equal(h.flags().at(-1).talking,false);
  h.advance(601);
  assert.deepEqual(h.flags().at(-1),{source:'synthetic',tMs:601,blinking:null,talking:null});
  assert.equal(h.states().at(-1),'paused');
});

test('Cached samples do not revive a stale session and older callbacks are ignored', () => {
  const h = harness();
  h.reducer.metrics({talking:[sample(true,601)]});
  h.advance(700);
  h.reducer.metrics({talking:[sample(true,601),sample(true,502)]});
  assert.equal(h.flags().length,2);
  assert.equal(h.flags().at(-1).talking,null);
  h.reducer.metrics({talking:[sample(false,undefined)]},666);
  assert.equal(h.flags().at(-1).talking,false);
});

test('Validation failure clears cached face state and blocks input until recovery', () => {
  const h = harness();
  h.reducer.metrics({talking:[sample(true,111)],blinking:[sample(false,111)]});
  h.reducer.validation(1);
  h.reducer.metrics({talking:[sample(true,112)]});
  assert.equal(h.flags().length,2);
  assert.equal(h.flags().at(-1).talking,null);
  h.reducer.validation(0);
  h.reducer.metrics({talking:[sample(true,113)]});
  assert.equal(h.flags().at(-1).blinking,null);
  assert.deepEqual(h.states(),['ready','paused','waiting','ready']);
  h.reducer.close();
  h.reducer.metrics({talking:[sample(true,114)]});
  assert.equal(h.flags().length,3);
});

function fakeSDK(startError) {
  const events = new Map();
  const calls = [];
  class Fixture {
    constructor(options) { calls.push(['options', options]); }
    on(name, cb) { events.set(name,cb); }
    useCamera(camera) { calls.push(['camera',camera]); }
    start() { calls.push(['start']); if (startError) throw startError; }
    async stopAsync() { calls.push(['stop']); }
    async destroy() { calls.push(['destroy']); }
  }
  const sdk = {
    SmartSpectraSDK:Fixture, CameraSelection:{default:{kind:'default'}},
    MetricType:{BLINKING:12,TALKING:13},SmartSpectraLogLevel:{kNone:4},
    ValidationCode:{kMultipleFacesFound:2}, ProcessingStatus:{kRunning:3,kError:5,kIdle:1},
    decodeMetrics:event=>event
  };
  const out = [];
  let finishCount = 0;
  const release = openCamera(e => out.push(e), () => finishCount++,{
    loadSDK:() => sdk, getKey:() => 'synthetic-test-fixture'
  });
  return {events,calls,out,release,finishCount:() => finishCount};
}

test('Adapter opts out of telemetry and exposes no camera images or accumulated samples', async t => {
  const h = fakeSDK();
  t.after(h.release);
  assert.deepEqual(h.calls[0][1], {
    apiKey:'synthetic-test-fixture', requestedMetrics:[12,13],
    enableTelemetry:false,enableAccumulatedOutput:false,logLevel:4
  });
  assert.deepEqual(h.calls.slice(1),[['camera',{kind:'default'}],['start']]);
  assert.deepEqual([...h.events.keys()].sort(),['error','metrics','processingStatus','validationStatus']);
  h.events.get('metrics')({face:{talking:[sample(true, 1200)]}},1200);
  assert.equal(h.out.at(-1).talking,true);
  await Promise.all([h.release(),h.release()]);
  assert.deepEqual(h.calls.slice(3),[['stop'],['destroy']]);
});

test('Second face requests immediate teardown and ignores late callbacks', async t => {
  const h = fakeSDK();
  t.after(h.release);
  h.events.get('validationStatus')(2, 123, 'fixture-private');
  h.events.get('metrics')({face:{talking:[sample(true, 124)]}},124);
  await Promise.resolve();
  assert.equal(h.finishCount(),1);
  assert.equal(h.out.at(-1).state,'error');
  assert.doesNotMatch(JSON.stringify(h.out),/fixture|private|talking/);
});

test('Native errors are sanitized and one failure creates only one release request', async t => {
  const h = fakeSDK();
  t.after(h.release);
  h.events.get('error')(4,'do-not-send-this');
  h.events.get('error')(7,'do-not-send-this');
  await Promise.resolve();
  assert.equal(h.finishCount(),1);
  assert.match(h.out.at(-1).message,/credits/);
  assert.doesNotMatch(JSON.stringify(h.out),/do-not-send-this|synthetic-test-fixture/);
});

test('Synchronous startup errors use known numeric codes and hide native details', async t => {
  for (const [code, expected] of [[2,/authentication failed/], [7,/Camera unavailable/], [99,/startup failed/]]) {
    const h = fakeSDK(Object.assign(new Error('private-native-detail'), {code}));
    t.after(h.release);
    await Promise.resolve();
    assert.equal(h.finishCount(),1);
    assert.equal(h.out.at(-1).state,'error');
    assert.match(h.out.at(-1).message,expected);
    assert.doesNotMatch(JSON.stringify(h.out),/private-native-detail|synthetic-test-fixture/);
  }
});

test('Missing key never imports native binding', async () => {
  let imported = false;
  const out = [];
  const release = openCamera(e=>out.push(e),()=>{},{
    loadSDK() { imported = true; }, getKey:()=>undefined
  });
  await release();
  assert.equal(imported,false);
  assert.match(out.at(-1).message,/PRESAGE_API_KEY/);
});
