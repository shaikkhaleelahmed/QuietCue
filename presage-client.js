/** Same-origin QuietCue browser connector. No browser camera permission,
 * microphone or API key. An explicit adult consent is required on each start. */
export async function getPresageMode() {
  const response = await fetch('/presage/mode', {cache:'no-store', credentials:'omit'});
  if (!response.ok) throw new Error('Run QuietCue with its local Node host.');
  const {source} = await response.json();
  if (!['presage','synthetic'].includes(source)) throw new Error('Unknown signal source.');
  return source;
}

export function createPresage({onSignal = () => {}, onStatus = () => {}} = {}) {
  let session = null;
  let source = 'presage';
  const notify = (state, message) => onStatus({source, state, message});
  function stop(announce = true) {
    const current = session;
    session = null;
    if (!current) return;
    current.abort();
    if (announce) notify('stopped','Session stopped.');
  }
  function visibility() { if (document.hidden) stop(); }
  function leave() { stop(); }
  document.addEventListener('visibilitychange', visibility);
  window.addEventListener('pagehide', leave);
  let disposed = false;

  async function pump(response, controller) {
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let remainder = '';
    try {
      while (session === controller) {
        const {value, done} = await reader.read();
        if (done) break;
        const chunks = (remainder + value).split('\n');
        remainder = chunks.pop();
        for (const chunk of chunks) {
          if (session !== controller) return;
          if (!chunk) continue;
          const event = JSON.parse(chunk);
          if (event.source !== source) throw new Error();
          if ('state' in event) {
            if (event.state === 'error' || event.state === 'stopped') stop(false);
            onStatus(event);
          } else if ('talking' in event && 'blinking' in event && Number.isFinite(event.tMs)) {
            onSignal(event);
          }
        }
      }
    } catch {
      // Fail closed. Browser, network and native exceptions can include paths.
    } finally {
      reader.releaseLock();
      if (session === controller) {
        stop(false);
        notify('error','Local signal connection ended. Restart when ready.');
      }
    }
  }

  return {
    async start({consent = false} = {}) {
      if (disposed || session) return false;
      if (consent !== true || document.hidden) {
        notify('error','Confirm adult consent and keep this window visible.');
        return false;
      }
      const controller = new AbortController();
      session = controller;
      try {
        source = await getPresageMode();
        if (session !== controller) return false;
        notify('starting', source === 'synthetic' ? 'Starting a simulated rehearsal.' : 'Connecting to local SmartSpectra.');
        const response = await fetch('/presage/session', {
          method:'POST', signal:controller.signal, credentials:'omit', cache:'no-store',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({consent:true, source})
        });
        if (session !== controller) return false;
        if (!response.ok || !response.body) {
          stop(false);
          notify('error', response.status === 409 ? 'A local session is active or closing. Try again shortly.' : 'The local host declined this session.');
          return false;
        }
        void pump(response, controller);
        return true;
      } catch {
        if (session === controller) {
          stop(false);
          notify('error','Start the local QuietCue host and open its address.');
        }
        return false;
      }
    },
    stop() { stop(); },
    destroy() {
      disposed = true;
      stop();
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', leave);
    }
  };
}
