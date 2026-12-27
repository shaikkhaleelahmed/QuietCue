/**
 * Optional, user-initiated QuietCue tab recording. No network, camera,
 * microphone or SDK access. The tab is verified before recording starts.
 */
export const LIMIT_MS = 180000;

export function elapsedLabel(ms) {
  const s = Math.floor(Math.max(0, ms) / 1000);
  return String(Math.floor(s / 60)).padStart(2,'0') + ':' + String(s % 60).padStart(2,'0');
}

export function isQuietCueTab(track, handle, origin) {
  try {
    const identity = track.getCaptureHandle();
    return track.readyState === 'live' &&
      track.getSettings().displaySurface === 'browser' &&
      Boolean(handle) && identity?.handle === handle && identity.origin === origin;
  } catch { return false; }
}

export function chooseFormat(Recorder) {
  return ['video/mp4;codecs=avc1.42001f', 'video/mp4', 'video/webm;codecs=vp8', 'video/webm']
    .find(type => Recorder.isTypeSupported(type));
}

export async function recordTab({
  devices, Recorder, origin, handle, consent, visible, onStarted, onDone,
  onError, maxMs = LIMIT_MS, clock = () => performance.now()
}) {
  if (consent !== true || !visible()) return onError('Confirm that this tab is safe to record.');
  if (!devices?.getDisplayMedia || !devices?.setCaptureHandleConfig ||
      !Recorder?.isTypeSupported || !handle || !origin) {
    return onError('This browser cannot verify one tab. Try the latest desktop Edge or Chrome.');
  }
  let stream, track, recorder, timeout, observer, startedAt, reason;
  let ending = false;
  let failed = false;
  const chunks = [];
  const release = () => {
    clearTimeout(timeout);
    clearInterval(observer);
    for (const item of stream?.getTracks() || []) item.stop();
    try { devices.setCaptureHandleConfig({}); } catch {}
  };
  const fail = message => {
    if (failed) return;
    failed = true;
    ending = true;
    release();
    chunks.length = 0;
    onError(message);
  };
  const verify = () => isQuietCueTab(track, handle, origin);
  function stop(why = 'Recording stopped.') {
    if (ending) return;
    ending = true;
    reason = why;
    try {
      if (recorder.state !== 'inactive') recorder.stop();
      release();
    } catch {
      fail('The recording could not be finalized. No clip was saved.');
    }
  }
  try {
    const format = chooseFormat(Recorder);
    if (!format) return fail('No compatible recording format was found in this browser.');
    // Keep the chooser in the original click stack for transient user activation.
    devices.setCaptureHandleConfig({exposeOrigin:true,handle,permittedOrigins:[origin]});
    stream = await devices.getDisplayMedia({
      audio:false,
      video:{displaySurface:'browser',frameRate:{ideal:30,max:30}},
      selfBrowserSurface:'include',preferCurrentTab:true,
      monitorTypeSurfaces:'exclude',surfaceSwitching:'exclude',systemAudio:'exclude'
    });
    track = stream.getVideoTracks()[0];
    if (!visible() || stream.getTracks().length !== 1 || !verify()) {
      return fail('Choose “This tab” for QuietCue. Other tabs, windows, screens and audio are rejected.');
    }
    recorder = new Recorder(stream,{mimeType:format,videoBitsPerSecond:5000000});
    track.addEventListener('ended', () => stop('Browser sharing ended.'), {once:true});
    track.addEventListener('capturehandlechange', () => {
      if (!ending && !verify()) fail('Tab identity changed. The clip was discarded.');
    });
    recorder.addEventListener('dataavailable', event => {
      if (!failed && event.data?.size) chunks.push(event.data);
    });
    recorder.addEventListener('error', () => fail('Video encoding failed. No clip was saved.'));
    recorder.addEventListener('stop', () => {
      ending = true;
      release();
      if (failed) return;
      if (!chunks.length) return fail('No frames were recorded. Try a longer take.');
      const type = chunks[0].type || recorder.mimeType || format;
      const blob = new Blob(chunks,{type});
      chunks.length = 0;
      onDone({blob, duration:Math.max(0,clock()-startedAt),
        extension:type.startsWith('video/mp4') ? 'mp4' : 'webm',
        reason:reason || 'Browser sharing ended.'});
    }, {once:true});
    startedAt = clock();
    recorder.start(1000);
    timeout = setTimeout(() => stop('Three-minute limit reached.'),maxMs);
    observer = setInterval(() => {
      if (ending) return;
      if (!visible()) stop('Recording stopped because the tab was hidden.');
      else if (track.readyState === 'ended') stop('Browser sharing ended.');
      else if (!verify()) fail('Tab identity changed. The clip was discarded.');
    },250);
    onStarted({stop,startedAt});
  } catch (error) {
    fail(error?.name === 'NotAllowedError' || error?.name === 'AbortError'
      ? 'Sharing was cancelled or blocked. Nothing was saved.'
      : 'Unable to capture this tab. Try desktop Edge or Chrome with screen sharing allowed.');
  }
}

function mount() {
  const privacy = document.getElementById('access');
  if (!privacy || document.getElementById('qc-rec')) return;
  const css = document.createElement('style');
  css.textContent = [
    '#qc-rec {white-space:nowrap; font-variant-numeric:tabular-nums;}',
    '#qc-rec::before {content:"";display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:7px;background:#ac3825}',
    '#qc-rec[data-active=true] {background:#8d2d21;border-color:#8d2d21;color:white}',
    '#qc-rec[data-active=true]::before {background:white;border-radius:1px}',
    '#qc-film {max-width:min(94vw,630px);padding:26px;max-height:94vh;overflow:auto}',
    '#qc-film h2 {margin:8px 0 12px;letter-spacing:-.03em}',
    '#qc-film .actions {display:flex;flex-wrap:wrap;align-items:center;gap:9px;margin-top:16px}',
    '#qc-film [hidden]{display:none!important}',
    '#qc-film video{display:block;max-height:45vh;width:100%;background:#15221e;border-radius:9px}',
    '#qc-film .save{display:inline-block;text-decoration:none;background:#15221e;color:white;border-radius:9px;padding:11px 16px;font-weight:600;font-size:14px}',
    '#qc-film [role=alert]{color:#872e1c;font-weight:600}',
    '#qc-film label{display:flex;gap:10px;margin-top:16px;align-items:flex-start}',
    '#qc-film input{width:20px;height:20px;accent-color:#116652;flex:none}',
    '@media(max-width:660px){header:has(#qc-rec){height:auto;flex-wrap:wrap;min-height:64px;padding-block:10px}.stagehead:has(#qc-rec){flex-wrap:wrap}}'
  ].join('\n');
  document.head.append(css);
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'qc-rec';
  button.textContent = 'Record tab';
  privacy.after(button);
  const moveControl = () => {
    const focus = document.getElementById('focusMode');
    if (document.body.classList.contains('focused') && focus) focus.before(button);
    else privacy.after(button);
  };
  new MutationObserver(moveControl).observe(document.body,{attributes:true,attributeFilter:['class']});
  const dialog = document.createElement('dialog');
  dialog.id = 'qc-film';
  dialog.setAttribute('aria-labelledby','qc-rec-title');
  dialog.innerHTML = [
    '<div class="tag">QUIETCUE &nbsp; / &nbsp; LOCAL VIDEO</div>',
    '<h2 id="qc-rec-title">Record this tab</h2>',
    '<section id="qc-setup">',
    '<p>Choose <strong>This tab</strong> in the browser prompt. Recording starts after you share and ends when you press Stop, leave the tab, or reach three minutes.</p>',
    '<p>The clip includes visible text, cue activity and status. Use the sample script and keep sensitive content out of view. No sound, camera feed or automatic upload. Camera consent is separate.</p>',
    '<label><input type="checkbox" id="qc-ok">I am 18 or older and consent to recording the visible contents of this tab.</label>',
    '<p role="alert" id="qc-error" hidden></p>',
    '<div class="actions"><button type="button" class="green" id="qc-start" disabled>Choose this tab</button>',
    '<button type="button" id="qc-cancel">Cancel</button></div>',
    '</section>',
    '<section id="qc-review" hidden>',
    '<p id="qc-size"></p><video id="qc-player" controls playsinline muted></video>',
    '<p>Review the clip for private information. Download to keep a copy. Reloading or closing this tab clears the in-memory clip.</p>',
    '<p id="qc-camera" role="alert" hidden>The camera may still be active. Return to the studio to stop it.</p>',
    '<div class="actions"><a class="save" id="qc-save">Download</a>',
    '<button type="button" id="qc-close">Return to studio</button>',
    '<button type="button" id="qc-clear">Discard clip</button></div>',
    '</section>'
  ].join('');
  document.body.append(dialog);
  const el = id => dialog.querySelector('#qc-' + id);
  let recording = null, timer, clipURL = '', leaving = false, pending = false;
  function open(review) {
    el('setup').hidden = review;
    el('review').hidden = !review;
    el('rec-title').textContent = review ? 'Review your clip' : 'Record this tab';
    el('camera').hidden = document.body.dataset.live !== 'true';
    if (document.querySelector('dialog[open]') !== dialog &&
        !document.querySelector('dialog[open]')) dialog.showModal();
  }
  function reset() {
    recording = null;
    pending = false;
    clearInterval(timer);
    button.disabled = false;
    button.dataset.active = 'false';
    button.textContent = clipURL ? 'Review clip' : 'Record tab';
  }
  function removeClip() {
    el('player').pause();
    el('player').removeAttribute('src');
    el('player').load();
    el('save').removeAttribute('href');
    if (clipURL) URL.revokeObjectURL(clipURL);
    clipURL = '';
    reset();
  }
  function finish(reason) {
    if (!recording) return;
    button.disabled = true;
    button.textContent = 'Finishing';
    recording.stop(reason);
  }
  button.addEventListener('click', () => {
    if (recording) return finish();
    if (pending) return;
    el('ok').checked = false;
    el('start').disabled = true;
    el('error').hidden = true;
    open(Boolean(clipURL));
  });
  el('ok').onchange = () => { el('start').disabled = !el('ok').checked; };
  el('cancel').onclick = el('close').onclick = () => dialog.close();
  dialog.onclose = () => el('player').pause();
  el('clear').onclick = () => { removeClip(); dialog.close(); };
  el('start').onclick = () => {
    if (!el('ok').checked || pending || recording || clipURL) return;
    pending = true;
    dialog.close();
    button.disabled = true;
    button.textContent = 'Choosing tab';
    void recordTab({
      devices:navigator.mediaDevices, Recorder:globalThis.MediaRecorder, origin:location.origin,
      consent:el('ok').checked, handle:globalThis.crypto?.randomUUID?.(), visible:() => !document.hidden && !leaving,
      onStarted(session) {
        pending = false;
        recording = session;
        button.disabled = false;
        button.dataset.active = 'true';
        const render = () => { button.textContent = 'Stop ' + elapsedLabel(performance.now() - session.startedAt); };
        timer = setInterval(render,250);
        render();
      },
      onError(message) {
        reset();
        if (leaving) return;
        el('error').textContent = message;
        el('error').hidden = false;
        el('ok').checked = false;
        el('start').disabled = true;
        open(false);
      },
      onDone({blob,duration,extension,reason}) {
        if (leaving) return;
        clipURL = URL.createObjectURL(blob);
        reset();
        el('player').src = clipURL;
        el('save').href = clipURL;
        el('save').download = 'QuietCue-' + new Date().toISOString().slice(0,19).replace(/:/g,'-') + '.' + extension;
        el('save').textContent = 'Download ' + extension.toUpperCase();
        el('size').textContent = reason + ' ' + elapsedLabel(duration) +
          ' · ' + (blob.size / 1000000).toFixed(2) + ' MB · Silent';
        open(true);
      }
    });
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) finish('Recording stopped because the tab was hidden.');
  });
  window.addEventListener('pagehide', () => {
    leaving = true;
    finish('Page closed.');
    removeClip();
  });
  window.addEventListener('pageshow', () => { leaving = false; });
}

if (typeof window !== 'undefined' && location.protocol === 'http:' &&
    ['127.0.0.1','localhost'].includes(location.hostname) &&
    new URLSearchParams(location.search).get('record') === '1') mount();
