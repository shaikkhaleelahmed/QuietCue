"""Optional Edge test. In-memory synthetic canvas only. No display or webcam API called."""
from pathlib import Path
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
APP = HERE.parent / 'public'
ORIGIN = 'http://127.0.0.1:4173'
PAGE = ORIGIN + '/?record=1'
CSP = ("default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
       "media-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'")

def test():
    app = (APP / 'index.html').read_text(encoding='utf-8')
    client = '<script type="module" src="/capture/recorder.js"></script>'
    if 'capture/recorder.js' not in app:
        app = app.replace('</body>', client + '</body>')
    files = {
        '/': ('text/html', app),
        '/capture/recorder.js': ('text/javascript', (HERE / 'recorder.js').read_text(encoding='utf-8')),
        '/presage-client.js': ('text/javascript', "export async function getPresageMode(){return 'synthetic'}"),
        '/presage/mode': ('application/json', '{"source":"synthetic"}')
    }
    for name in ['studio.css', 'studio.js', 'pace.js']:
        files['/' + name] = ('text/css' if name.endswith('.css') else 'text/javascript',
                            (APP / name).read_text(encoding='utf-8'))

    def local_only(route):
        from urllib.parse import urlsplit
        url = route.request.url
        path = urlsplit(url).path
        if not url.startswith(ORIGIN + '/') or path not in files:
            return route.abort()
        mime, body = files[path]
        route.fulfill(content_type=mime + '; charset=utf-8', body=body, headers={
            'Content-Security-Policy': CSP,
            'Permissions-Policy':'camera=(), microphone=(), geolocation=()'})

    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge', headless=True,
            args=['--disable-background-networking','--disable-sync','--no-first-run'])
        context = browser.new_context(accept_downloads=True, viewport={'width':1440,'height':900})
        context.route('**/*',local_only)
        context.add_init_script(script="""
        window.nativeSupport = {
          picker: typeof navigator.mediaDevices?.getDisplayMedia === 'function',
          handle: typeof navigator.mediaDevices?.setCaptureHandleConfig === 'function',
          trackHandle: typeof MediaStreamTrack.prototype.getCaptureHandle === 'function',
          recorder: typeof MediaRecorder === 'function'
        };
        // Replace the complete mediaDevices surface. No native picker or hardware.
        let config;
        window.sim = 'own';
        window.requests = 0;
        Object.defineProperty(navigator, 'mediaDevices', {value:{
          setCaptureHandleConfig(c) {config=c;},
          async getDisplayMedia(opts) {
            window.requests++;
            if (opts.audio !== false) throw Error('Unexpected audio');
            if (window.sim === 'cancel') throw new DOMException('cancel','NotAllowedError');
            const canvas = document.createElement('canvas');
            canvas.width=640; canvas.height=360;
            const g=canvas.getContext('2d');
            const stream=canvas.captureStream(20);
            const track=stream.getVideoTracks()[0];
            window.lastTrack=track;
            track.getCaptureHandle=()=>({origin:location.origin,handle:window.sim==='other'?'wrong':config.handle});
            track.getSettings=()=>({displaySurface:window.sim==='screen'?'monitor':'browser'});
            let i=0;
            function draw(){
              if (track.readyState !== 'live') return;
              g.fillStyle='#14221a'; g.fillRect(0,0,640,360);
              g.fillStyle='#c8f47e'; g.fillRect(20,70,80+((i++)%420),40);
              g.font='32px sans-serif'; g.fillText('Synthetic frame '+i,20,220);
              requestAnimationFrame(draw);
            }
            draw();
            return stream;
          }
        }});
        """)
        page = context.new_page()
        page.set_default_timeout(6000)
        errors = []
        page.on('pageerror',lambda ex:errors.append(str(ex)))
        page.goto(ORIGIN + '/')
        assert page.locator('#qc-rec').count() == 0
        page.goto(PAGE)
        page.locator('#qc-rec').wait_for()
        print("Edge", browser.version, page.evaluate("nativeSupport"))
        print("PASS opt-in URL and inactive default")
        for choice in ('cancel','screen','other'):
            page.evaluate('(choice)=>window.sim=choice',choice)
            page.locator('#qc-rec').click()
            assert page.locator('#qc-start').is_disabled()
            page.check('#qc-ok')
            page.click('#qc-start')
            page.locator('#qc-error').wait_for(state='visible')
            assert not page.locator('#qc-save').get_attribute('href')
            if choice != 'cancel': assert page.evaluate("lastTrack.readyState") == 'ended'
            page.click('#qc-cancel')
            print("PASS blocked choice",choice)
        page.evaluate("window.sim='own'")
        page.click('#qc-rec')
        page.check('#qc-ok')
        page.click('#qc-start')
        page.locator('#qc-rec[data-active=true]').wait_for()
        assert page.evaluate("requests") == 4
        page.click('#focusMode')
        assert page.locator('.stagehead #qc-rec').is_visible()
        page.click('#focusMode')
        page.wait_for_timeout(1400)
        page.click('#qc-rec')
        page.locator('#qc-save').wait_for()
        assert page.evaluate("lastTrack.readyState") == 'ended'
        page.wait_for_function("document.querySelector('#qc-player').readyState>=2")
        print("PASS in-memory playback",page.locator('#qc-size').inner_text())
        with page.expect_download() as d:
            page.click('#qc-save')
        download = d.value
        assert download.suggested_filename.endswith(('.mp4','.webm'))
        assert download.path().stat().st_size > 100
        print("PASS local download",download.suggested_filename,download.path().stat().st_size,'bytes')
        download.delete()
        page.click('#qc-close')
        assert page.locator('#qc-rec').inner_text() == 'Review clip'
        page.click('#qc-rec')
        page.click('#qc-clear')
        assert not page.locator('#qc-save').get_attribute('href')
        assert not page.locator('#qc-player').get_attribute('src')
        assert not errors, errors
        print("PASS review, discard, no page errors")
        context.close()
        browser.close()

if __name__ == '__main__':
    test()
