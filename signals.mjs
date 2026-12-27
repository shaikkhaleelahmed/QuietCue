/** QuietCue asks SmartSpectra for two binary signals only. The bridge never
 * subscribes to video, microphone, landmarks, accumulated metrics or Insights.
 * Synthetic and real streams use the same reducer and message schema. */
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const hints = {
  1: 'No face in view. Return to the camera to continue.',
  2: 'More than one face detected. Camera stopped. Restart alone.',
  3: 'Center your face in the frame.',
  4: 'Reposition so your face fills the center of the frame.',
  5: 'Try more light in front of you.',
  6: 'Reduce glare on your face.',
  7: 'Reposition in front of the camera.',
  10: 'Camera adjusting. Hold still for a moment.',
  11: 'Low frame rate. Close other camera apps.',
  12: 'Hold the camera steady.',
  13: 'Move a little farther from the camera.',
  14: 'Move a little nearer the camera.',
  15: 'Move a little lower in the frame.',
  16: 'Move a little higher in the frame.',
  17: 'Look toward the camera.'
};
const errors = {
  2: 'SmartSpectra authentication failed. Check your developer key.',
  3: 'SmartSpectra rejected the configuration.',
  4: 'No SmartSpectra credits available. Switch to manual mode.',
  5: 'Check your network connection for SmartSpectra authentication.',
  6: 'SmartSpectra service unavailable. Try again later.',
  7: 'Camera unavailable. Check desktop app permissions and close other camera apps.',
  13: 'This key does not authorize the requested face signals.',
  14: 'Frame rate too low. Try a different camera setup.'
};

const freshMs = 600;
const fields = ['blinking', 'talking'];
const isFinitePositive = value => Number.isSafeInteger(value) && value > 0;

export function makeReducer(source, send, now = () => performance.now()) {
  let previous = '';
  let blocked = false;
  let closed = false;
  const started = now();
  const values = new Map();
  const latest = new Map();
  let previousTime = -1;
  const status = (state, message) => {
    if (closed || state + message === previous) return;
    previous = state + message;
    send({source, state, message});
  };
  const clear = () => {
    values.clear();
    send({source, tMs:Math.max(0, Math.round(now()-started)), blinking:null, talking:null});
  };
  function publish() {
    const t = now();
    const valid = field => {
      const entry = values.get(field);
      return entry && t - entry.seen <= freshMs ? entry.value : null;
    };
    const blinking = valid('blinking');
    const talking = valid('talking');
    if (talking !== null) {
      status('ready', source === 'synthetic' ? 'Simulated signals. Camera off.' : 'Live speaking signal available.');
    } else {
      status('paused', 'Waiting for a stable speaking signal.');
    }
    const tMs = Math.max(previousTime, Math.round(t-started));
    previousTime = tMs;
    send({source, tMs, blinking, talking});
  }
  return {
    status,
    validation(code) {
      if (closed) return;
      blocked = code !== 0;
      if (blocked) {
        if (values.size) clear();
        status('paused', hints[code] || 'Camera signal interrupted.');
      } else if (!values.size) {
        status('waiting','Waiting for stable face signals.');
      }
    },
    metrics(face, timestampUs) {
      if (closed || blocked || !face) return;
      // A batch can contain both edges of a blink. Merge in timestamp order
      // rather than collapsing the entire event to its last boolean.
      const batches = new Map();
      for (const field of fields) {
        const samples = face[field];
        if (!Array.isArray(samples)) continue;
        for (const sample of samples) {
          if (!sample) continue;
          const timestamp = Number(sample.timestamp);
          const stamp = isFinitePositive(timestamp) ? timestamp : Number(timestampUs);
          if (!isFinitePositive(stamp) || stamp <= (latest.get(field) ?? -1)) continue;
          const batch = batches.get(stamp) || {};
          batch[field] = sample.stable === true && typeof sample.detected === 'boolean'
            ? sample.detected : null;
          batches.set(stamp, batch);
        }
      }
      for (const stamp of Array.from(batches.keys()).sort((a,b) => a-b)) {
        for (const [field, value] of Object.entries(batches.get(stamp))) {
          latest.set(field, stamp);
          values.set(field, {value, seen:now()});
        }
        publish();
      }
    },
    expire() {
      if (closed || blocked) return;
      let changed = false;
      for (const [field, entry] of values) {
        if (now() - entry.seen > freshMs) { values.delete(field); changed = true; }
      }
      if (changed) publish();
    },
    close() {
      closed = true;
      values.clear();
      latest.clear();
    }
  };
}

export function openCamera(send, finish, {
  loadSDK = () => require('@smartspectra/node-sdk'),
  getKey = () => process.env.PRESAGE_API_KEY,
  now
} = {}) {
  const reducer = makeReducer('presage', send, now);
  let sdk, timer, closing = false, running = false;
  const fail = message => {
    if (closing) return;
    closing = true;
    reducer.status('error', message);
    reducer.close();
    queueMicrotask(finish);
  };
  function start() {
    reducer.status('starting', 'Preparing SmartSpectra on this computer.');
    const apiKey = getKey()?.trim();
    if (!apiKey) return fail('Set PRESAGE_API_KEY on the local host, then restart it.');
    let binding;
    try {
      binding = loadSDK();
    } catch {
      return fail('Install @smartspectra/node-sdk 3.5.0 on a supported desktop.');
    }
    const {SmartSpectraSDK, MetricType, CameraSelection, SmartSpectraLogLevel, decodeMetrics} = binding;
    try {
      sdk = new SmartSpectraSDK({
        apiKey,
        requestedMetrics: [MetricType.BLINKING, MetricType.TALKING],
        enableTelemetry: false,
        enableAccumulatedOutput: false,
        logLevel: SmartSpectraLogLevel.kNone
      });
      sdk.on('error', code => fail(errors[code] || 'SmartSpectra could not process the camera stream.'));
      sdk.on('validationStatus', code => {
        if (code === binding.ValidationCode.kMultipleFacesFound) fail(hints[2]);
        else reducer.validation(code);
      });
      sdk.on('metrics', (buffer, timestampUs) => {
        if (closing) return;
        try {
          const metric = decodeMetrics(buffer);
          if (!metric || Buffer.isBuffer(metric)) throw new Error();
          reducer.metrics(metric.face, timestampUs);
        } catch {
          fail('Could not decode the SmartSpectra signal. Check the SDK version.');
        }
      });
      sdk.on('processingStatus', value => {
        if (closing) return;
        if (value === binding.ProcessingStatus.kRunning) running = true;
        if (value === binding.ProcessingStatus.kError) fail('SmartSpectra stopped unexpectedly.');
        if (running && value === binding.ProcessingStatus.kIdle) fail('The camera stream ended.');
      });
      sdk.useCamera(CameraSelection.default);
      reducer.status('waiting', 'Look toward the camera in even light.');
      sdk.start();
      timer = setInterval(() => reducer.expire(), 100);
    } catch (error) {
      const code = error?.code;
      const message = Number.isInteger(code) ? errors[code] : undefined;
      fail(message || 'Camera startup failed. Check the key, desktop camera permission and SDK installation.');
    }
  }
  start();
  let clean;
  return () => {
    closing = true;
    clearInterval(timer);
    reducer.close();
    return clean ??= (async () => {
      if (!sdk) return;
      try { await sdk.stopAsync(); }
      finally { await sdk.destroy(); }
    })();
  };
}

export function openSynthetic(send) {
  const reducer = makeReducer('synthetic', send);
  reducer.status('waiting', 'Synthetic rehearsal. No camera in use.');
  const start = performance.now();
  function tick() {
    const elapsed = performance.now() - start;
    const phase = elapsed % 12000;
    const timestamp = Math.floor(elapsed * 1000) + 1;
    const sample = detected => [{detected, stable:true, timestamp}];
    reducer.metrics({
      blinking: sample((phase >= 8200 && phase < 8350) || (phase >= 8620 && phase < 8770)),
      talking: sample((phase >= 500 && phase < 4200) || (phase >= 5500 && phase < 7900))
    }, timestamp);
  }
  const timer = setInterval(tick, 50);
  tick();
  return () => { clearInterval(timer); reducer.close(); };
}
