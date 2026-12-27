/**
 * Verify native library loading and an actual protobuf round trip.
 * No SDK instance, camera enumeration, API key lookup or session.
 */
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {makeReducer} from './signals.mjs';

const require = createRequire(import.meta.url);
const sdk = require('@smartspectra/node-sdk');
const {Metrics} = require('@smartspectra/node-sdk/messages');
assert.equal(typeof sdk.SmartSpectraSDK, 'function');
for (const fn of ['on','useCamera','start','stopAsync','destroy']) {
  assert.equal(typeof sdk.SmartSpectraSDK.prototype[fn], 'function');
}
assert.equal(sdk.MetricType.BLINKING, 12);
assert.equal(sdk.MetricType.TALKING, 13);
assert.equal(sdk.ValidationCode.kMultipleFacesFound, 2);
assert.equal(sdk.SmartSpectraLogLevel.kNone, 4);
assert.equal(sdk.CameraSelection.default.kind, 'default');
const sample = {
  face:{
    talking:[{timestamp:5000000, stable:true, detected:true}],
    blinking:[
      {timestamp:5000000, stable:true, detected:false},
      {timestamp:5050000, stable:true, detected:true},
      {timestamp:5140000, stable:true, detected:false}
    ]
  }
};
assert.equal(Metrics.verify(sample), null);
const payload = Metrics.encode(Metrics.create(sample)).finish();
const decoded = sdk.decodeMetrics(Buffer.from(payload));
const events = [];
const reducer = makeReducer('synthetic', e => events.push(e));
reducer.metrics(decoded.face, 5140000);
reducer.close();
const received = events.filter(event => 'talking' in event);
assert.deepEqual(received.map(e => e.blinking), [false,true,false]);
assert.ok(received.every(e => e.talking === true));
console.log('PASS · Native binding imported; real SmartSpectra decoder read all three synthetic samples. No camera or session.');
